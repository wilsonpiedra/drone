
(() => {
	"use strict";

	// AUDIO STATE

	let audioContext = null;

	let oscillators = [];
	let voiceGains = [];
	let panners = [];

	let driftOscillators = [];
	let driftGains = [];

	let pairLfoOscillators = [];
	let pairLfoGains = [];

	let fmGains = [];

	let filter = null;
	let masterGain = null;
	let analyser = null;

	let reverb = null;
	let reverbWet = null;
	let dryGain = null;

	// GRANULAR STATE

	let grainBuffer = null;
	let grainWritePos = 0;
	let grainCaptureNode = null;
	let grainCaptureMute = null;
	let grainBusGain = null;
	let grainTimerId = null;
	let activeGrainSources = [];

	let cachedImpulse = null;
	let cachedImpulseSampleRate = null;

	let isPlaying = false;
	let isStarting = false;
	let isStopping = false;

	// SETTINGS

	const presets = {
		void: [55, 82.41, 110, 164.81],
		fifths: [55, 82.41, 123.47, 185],
		cluster: [55, 58.27, 65.41, 73.42],
		harmonic: [55, 110, 165, 220]
	};

	const voices = [
		{ pitch: 0, level: 75, waveform: "sine", fm: 0 },
		{ pitch: 0, level: 75, waveform: "sine", fm: 0 },
		{ pitch: 0, level: 75, waveform: "sine", fm: 0 },
		{ pitch: 0, level: 75, waveform: "sine", fm: 0 }
	];

	const pairSettings = [
		{ fm: 0, lfoDepth: 0, lfoRate: 0.25 },
		{ fm: 0, lfoDepth: 0, lfoRate: 0.42 }
	];

	let baseFrequencies = presets.void;

	const driftMultipliers = [0.83, 1.0, 1.17, 0.91];
	const spreadPositions = [-1, -0.33, 0.33, 1];

	const FM_DEPTH_RATIO = 0.25;
	const PAIR_LFO_CENTS_SCALE = 1.5;
	const GRAIN_BUFFER_SECONDS = 2.5;
	const GRAIN_SPAWN_INTERVAL_MS = 65;
	const MAX_ACTIVE_GRAINS = 14;
	const TIME_CONSTANT = 0.03;
	const MASTER_GAIN_TARGET = 1.0;

	const globalSettings = {
		transpose: 0,
		spread: 0,
		driftRate: 0.18,
		driftDepth: 0,
		cutoff: 520,
		resonance: 0.7,
		width: 78,
		reverb: 0,
		grain: 0,
		masterVolume: 100
	};

	// HELPERS

	function clamp(value, min, max) {
		return Math.max(min, Math.min(max, value));
	}

	function getPairIndex(voiceIndex) {
		return Math.floor(voiceIndex / 2);
	}

	function getPairSetting(voiceIndex) {
		return pairSettings[getPairIndex(voiceIndex)];
	}

	function getVoiceFrequency(index) {
		const pitch = voices[index].pitch;
		const semitones = pitch + globalSettings.transpose;

		return baseFrequencies[index] * Math.pow(2, semitones / 12);
	}

	function getVoiceFmAmount(index) {
		const pair = getPairSetting(index);

		return clamp(voices[index].fm + pair.fm, 0, 100);
	}

	function getVoiceDriftRate(index) {
		return globalSettings.driftRate * driftMultipliers[index];
	}

	function getVoiceDriftDepth() {
		return globalSettings.driftDepth;
	}

	function getMasterGainTarget() {
		const scale = clamp(globalSettings.masterVolume / 100, 0, 1);

		return clamp(MASTER_GAIN_TARGET * scale, 0, 1);
	}

	function getPartnerIndex(index) {
		return index % 2 === 0 ? index + 1 : index - 1;
	}

	function smoothParam(param, value, now = audioContext.currentTime) {
		if (!param || !Number.isFinite(value)) return;

		param.setTargetAtTime(value, now, TIME_CONSTANT);
	}

	// GRANULAR ENGINE

	function setupGranularBus() {
		if (!audioContext || !filter) return;

		const length = Math.max(
			1,
			Math.floor(audioContext.sampleRate * GRAIN_BUFFER_SECONDS)
		);

		grainBuffer = audioContext.createBuffer(
			2,
			length,
			audioContext.sampleRate
		);

		grainWritePos = 0;

		grainBusGain = audioContext.createGain();

		grainBusGain.gain.value =
			(clamp(globalSettings.grain, 0, 100) / 100) * 0.75;

		if (dryGain) grainBusGain.connect(dryGain);
		if (reverb) grainBusGain.connect(reverb);

		if (typeof audioContext.createScriptProcessor === "function") {
			grainCaptureNode = audioContext.createScriptProcessor(1024, 2, 2);
			grainCaptureMute = audioContext.createGain();
			grainCaptureMute.gain.value = 0;

			grainCaptureNode.onaudioprocess = event => {
				if (!isPlaying || !grainBuffer) return;

				const inputBuffer = event.inputBuffer;
				const frames = inputBuffer.length;
				const bufLen = grainBuffer.length;
				const numChannels = Math.min(
					inputBuffer.numberOfChannels,
					grainBuffer.numberOfChannels
				);

				for (let ch = 0; ch < numChannels; ch++) {
					const src = inputBuffer.getChannelData(ch);
					const dst = grainBuffer.getChannelData(ch);
					let pos = grainWritePos;

					for (let i = 0; i < frames; i++) {
						dst[pos] = src[i];
						pos++;

						if (pos >= bufLen) pos = 0;
					}
				}

				grainWritePos = (grainWritePos + frames) % bufLen;
			};

			filter.connect(grainCaptureNode);
			grainCaptureNode.connect(grainCaptureMute);
			grainCaptureMute.connect(audioContext.destination);
		}

		if (grainTimerId !== null) {
			clearInterval(grainTimerId);
		}

		grainTimerId = setInterval(spawnGrain, GRAIN_SPAWN_INTERVAL_MS);
	}

	function spawnGrain() {
		if (!isPlaying || !audioContext || !grainBuffer || !grainBusGain) return;

		const amount = clamp(globalSettings.grain, 0, 100) / 100;

		if (amount <= 0.01) return;
		if (Math.random() > 0.25 + amount * 0.75) return;
		if (activeGrainSources.length >= MAX_ACTIVE_GRAINS) return;

		const now = audioContext.currentTime;
		const sampleRate = grainBuffer.sampleRate;
		const bufLen = grainBuffer.length;

		const grainDuration = 0.055 + Math.random() * 0.075;

		const grainSamples = Math.max(
			64,
			Math.min(bufLen - 1, Math.floor(grainDuration * sampleRate))
		);

		const maxLookback = Math.min(
			bufLen - grainSamples - 1,
			Math.floor(sampleRate * 1.8)
		);

		const lookback = maxLookback > 0
			? Math.floor(Math.random() * maxLookback)
			: 0;

		let startSample = grainWritePos - grainSamples - lookback;

		while (startSample < 0) {
			startSample += bufLen;
		}

		startSample %= bufLen;

		const offsetSec = startSample / sampleRate;
		const actualDuration = grainSamples / sampleRate;

		const source = audioContext.createBufferSource();

		source.buffer = grainBuffer;
		source.loop = true;
		source.loopStart = offsetSec;
		source.loopEnd = Math.min(
			grainBuffer.duration,
			offsetSec + actualDuration
		);

		const pitchChoices = [1, 1, 1.5, 2];

		const ratio = pitchChoices[
			Math.floor(Math.random() * pitchChoices.length)
		];

		source.playbackRate.setValueAtTime(ratio, now);

		const envGain = audioContext.createGain();

		const peakGain =
			(0.12 + amount * 0.28) * (0.6 + Math.random() * 0.4);

		const fadeTime = Math.min(0.025, actualDuration * 0.4);

		envGain.gain.setValueAtTime(0.0001, now);

		envGain.gain.linearRampToValueAtTime(
			peakGain,
			now + fadeTime
		);

		envGain.gain.setValueAtTime(
			peakGain,
			now + Math.max(fadeTime, actualDuration - fadeTime)
		);

		envGain.gain.linearRampToValueAtTime(
			0.0001,
			now + actualDuration
		);

		const panner = typeof audioContext.createStereoPanner === "function"
			? audioContext.createStereoPanner()
			: null;

		if (panner) {
			const widthScale = clamp(globalSettings.width / 100, 0, 1);

			panner.pan.setValueAtTime(
				(Math.random() * 2 - 1) * widthScale,
				now
			);

			source.connect(envGain);
			envGain.connect(panner);
			panner.connect(grainBusGain);
		} else {
			source.connect(envGain);
			envGain.connect(grainBusGain);
		}

		activeGrainSources.push(source);

		source.onended = () => {
			activeGrainSources = activeGrainSources.filter(
				item => item !== source
			);

			try {
				source.disconnect();
				envGain.disconnect();

				if (panner) panner.disconnect();
			} catch (_) {}
		};

		source.start(now, offsetSec);
		source.stop(now + actualDuration + 0.01);
	}

	function updateGrain(now = audioContext.currentTime) {
		if (!grainBusGain) return;

		const amount = clamp(globalSettings.grain, 0, 100) / 100;

		smoothParam(grainBusGain.gain, amount * 0.75, now);
	}

	// FM MODULATION

	function updateFM(index, now = audioContext.currentTime) {
		if (!isPlaying || !audioContext || !fmGains[index]) return;

		const partnerIndex = getPartnerIndex(index);
		const targetFrequency = getVoiceFrequency(partnerIndex);
		const fmAmount = getVoiceFmAmount(index);

		smoothParam(
			fmGains[index].gain,
			targetFrequency * (fmAmount / 100) * FM_DEPTH_RATIO,
			now
		);
	}

	// VOICES

	function updateVoice(index) {
		if (!isPlaying || !audioContext) return;

		const now = audioContext.currentTime;
		const frequency = getVoiceFrequency(index);
		const partnerIndex = getPartnerIndex(index);

		smoothParam(oscillators[index].frequency, frequency, now);

		oscillators[index].type = voices[index].waveform;

		smoothParam(
			voiceGains[index].gain,
			(voices[index].level / 100) * 0.2,
			now
		);

		smoothParam(
			oscillators[index].detune,
			spreadPositions[index] * globalSettings.spread,
			now
		);

		updateFM(index, now);
		updateFM(partnerIndex, now);
	}

	function updateAllVoices() {
		if (!isPlaying || !audioContext) return;

		voices.forEach((_, index) => updateVoice(index));
	}

	// GLOBAL CONTROLS

	function setReverbMix(wetPercent, now = audioContext.currentTime) {
		if (!reverbWet || !dryGain) return;

		const wet = clamp(wetPercent / 100, 0, 1);
		const angle = wet * (Math.PI / 2);

		smoothParam(reverbWet.gain, Math.sin(angle), now);
		smoothParam(dryGain.gain, Math.cos(angle), now);
	}

	function updateGlobal() {
		if (!isPlaying || !audioContext) return;

		const now = audioContext.currentTime;

		if (!isStopping && masterGain) {
			smoothParam(masterGain.gain, getMasterGainTarget(), now);
		}

		smoothParam(filter.frequency, globalSettings.cutoff, now);
		smoothParam(filter.Q, globalSettings.resonance, now);

		panners.forEach((panner, index) => {
			smoothParam(
				panner.pan,
				spreadPositions[index] * (globalSettings.width / 100),
				now
			);
		});

		driftOscillators.forEach((oscillator, index) => {
			smoothParam(
				oscillator.frequency,
				getVoiceDriftRate(index),
				now
			);
		});

		driftGains.forEach((gain, index) => {
			smoothParam(
				gain.gain,
				getVoiceDriftDepth(index),
				now
			);
		});

		setReverbMix(globalSettings.reverb, now);
		updateGrain(now);
	}

	// PAIR LFO

	function updatePairLFO(pairIndex, now = audioContext.currentTime) {
		if (!isPlaying || !audioContext) return;

		const lfo = pairLfoOscillators[pairIndex];
		const gain = pairLfoGains[pairIndex];

		if (!lfo || !gain) return;

		const pair = pairSettings[pairIndex];

		smoothParam(lfo.frequency, pair.lfoRate, now);

		smoothParam(
			gain.gain,
			pair.lfoDepth * PAIR_LFO_CENTS_SCALE,
			now
		);
	}

	function updatePair(pairIndex) {
		if (!isPlaying || !audioContext) return;

		const now = audioContext.currentTime;
		const startVoice = pairIndex * 2;
		const endVoice = startVoice + 2;

		for (let index = startVoice; index < endVoice; index++) {
			updateFM(index, now);
		}

		updatePairLFO(pairIndex, now);
	}

	// REVERB IMPULSE

	function getImpulseBuffer(context) {
		if (
			cachedImpulse &&
			cachedImpulseSampleRate === context.sampleRate
		) {
			return cachedImpulse;
		}

		const duration = 4;
		const decay = 3;
		const length = context.sampleRate * duration;

		const impulse = context.createBuffer(
			2,
			length,
			context.sampleRate
		);

		for (let channel = 0; channel < 2; channel++) {
			const data = impulse.getChannelData(channel);

			for (let i = 0; i < length; i++) {
				const envelope = Math.pow(1 - i / length, decay);
				data[i] = (Math.random() * 2 - 1) * envelope;
			}
		}

		cachedImpulse = impulse;
		cachedImpulseSampleRate = context.sampleRate;

		return impulse;
	}

	// CLEANUP

	async function cleanupAudio(contextToClose = audioContext) {
		if (grainTimerId !== null) {
			clearInterval(grainTimerId);
			grainTimerId = null;
		}

		if (grainCaptureNode) {
			grainCaptureNode.onaudioprocess = null;
		}

		const oscillatorsToStop = [
			...oscillators,
			...driftOscillators,
			...pairLfoOscillators,
			...activeGrainSources
		];

		oscillatorsToStop.forEach(oscillator => {
			try {
				oscillator.stop();
			} catch (_) {}

			try {
				oscillator.disconnect();
			} catch (_) {}
		});

		const nodesToDisconnect = [
			...voiceGains,
			...panners,
			...driftGains,
			...pairLfoGains,
			...fmGains,
			grainCaptureNode,
			grainCaptureMute,
			grainBusGain,
			filter,
			dryGain,
			reverb,
			reverbWet,
			masterGain,
			analyser
		];

		nodesToDisconnect.forEach(node => {
			if (!node) return;

			try {
				node.disconnect();
			} catch (_) {}
		});

		oscillators = [];
		voiceGains = [];
		panners = [];
		driftOscillators = [];
		driftGains = [];
		pairLfoOscillators = [];
		pairLfoGains = [];
		fmGains = [];
		activeGrainSources = [];

		grainBuffer = null;
		grainWritePos = 0;
		grainCaptureNode = null;
		grainCaptureMute = null;
		grainBusGain = null;

		filter = null;
		dryGain = null;
		reverb = null;
		reverbWet = null;
		masterGain = null;
		analyser = null;

		if (
			contextToClose &&
			contextToClose.state !== "closed"
		) {
			try {
				await contextToClose.close();
			} catch (error) {
				console.warn("Could not close audio context:", error);
			}
		}

		if (audioContext === contextToClose) {
			audioContext = null;
		}

		isPlaying = false;
	}

	// START

	async function start() {
		if (isPlaying || isStarting || isStopping) return;

		isStarting = true;

		try {
			const AudioContextClass =
				window.AudioContext || window.webkitAudioContext;

			if (!AudioContextClass) {
				throw new Error("Web Audio API is not supported.");
			}

			audioContext = new AudioContextClass();

			await audioContext.resume();

			// MASTER

			masterGain = audioContext.createGain();
			masterGain.gain.value = 0;

			// VISUALIZER ANALYSER

			analyser = audioContext.createAnalyser();
			analyser.fftSize = 2048;
			analyser.smoothingTimeConstant = 0.82;

			masterGain.connect(analyser);
			analyser.connect(audioContext.destination);

			// FILTER

			filter = audioContext.createBiquadFilter();
			filter.type = "lowpass";
			filter.frequency.value = globalSettings.cutoff;
			filter.Q.value = globalSettings.resonance;

			// DRY / WET

			dryGain = audioContext.createGain();
			reverbWet = audioContext.createGain();

			const wet = clamp(globalSettings.reverb / 100, 0, 1);
			const angle = wet * (Math.PI / 2);

			dryGain.gain.value = Math.cos(angle);
			reverbWet.gain.value = Math.sin(angle);

			reverb = audioContext.createConvolver();
			reverb.buffer = getImpulseBuffer(audioContext);

			filter.connect(dryGain);
			dryGain.connect(masterGain);

			filter.connect(reverb);
			reverb.connect(reverbWet);
			reverbWet.connect(masterGain);

			setupGranularBus();

			oscillators = [];
			voiceGains = [];
			panners = [];
			driftOscillators = [];
			driftGains = [];
			pairLfoOscillators = [];
			pairLfoGains = [];
			fmGains = [];

			// CREATE VOICES

			voices.forEach((voice, index) => {
				const oscillator = audioContext.createOscillator();
				const gain = audioContext.createGain();
				const panner = audioContext.createStereoPanner();

				oscillator.type = voice.waveform;
				oscillator.frequency.value = getVoiceFrequency(index);

				oscillator.detune.value =
					spreadPositions[index] * globalSettings.spread;

				gain.gain.value = (voice.level / 100) * 0.2;

				panner.pan.value =
					spreadPositions[index] * (globalSettings.width / 100);

				const drift = audioContext.createOscillator();
				const driftGain = audioContext.createGain();

				drift.type = "sine";
				drift.frequency.value = getVoiceDriftRate(index);
				driftGain.gain.value = getVoiceDriftDepth(index);

				drift.connect(driftGain);
				driftGain.connect(oscillator.detune);
				drift.start();

				oscillator.connect(gain);
				gain.connect(panner);
				panner.connect(filter);

				oscillator.start();

				oscillators.push(oscillator);
				voiceGains.push(gain);
				panners.push(panner);
				driftOscillators.push(drift);
				driftGains.push(driftGain);
			});

			// PAIR LFOs

			pairSettings.forEach((pair, pairIndex) => {
				const lfo = audioContext.createOscillator();
				const lfoGain = audioContext.createGain();

				lfo.type = "sine";
				lfo.frequency.value = pair.lfoRate;

				lfoGain.gain.value =
					pair.lfoDepth * PAIR_LFO_CENTS_SCALE;

				const firstVoice = pairIndex * 2;
				const secondVoice = firstVoice + 1;

				lfo.connect(lfoGain);

				lfoGain.connect(oscillators[firstVoice].detune);
				lfoGain.connect(oscillators[secondVoice].detune);

				lfo.start();

				pairLfoOscillators.push(lfo);
				pairLfoGains.push(lfoGain);
			});

			// FM CROSS-MODULATION

			voices.forEach((voice, index) => {
				const modulator = audioContext.createGain();
				const partnerIndex = getPartnerIndex(index);
				const fmAmount = getVoiceFmAmount(index);

				modulator.gain.value =
					getVoiceFrequency(partnerIndex) *
					(fmAmount / 100) *
					FM_DEPTH_RATIO;

				oscillators[index].connect(modulator);
				modulator.connect(oscillators[partnerIndex].frequency);

				fmGains.push(modulator);
			});

			isPlaying = true;

			updateGlobal();
			updateAllVoices();
			updatePairLFO(0);
			updatePairLFO(1);

			const now = audioContext.currentTime;
			const targetGain = getMasterGainTarget();

			masterGain.gain.cancelScheduledValues(now);
			masterGain.gain.setValueAtTime(0, now);

			masterGain.gain.linearRampToValueAtTime(
				targetGain,
				now + 0.2
			);
		} catch (error) {
			console.error("Failed to start synthesizer:", error);
			await cleanupAudio();
		} finally {
			isStarting = false;
		}
	}

	// STOP

	async function stop() {
		if (!isPlaying || !audioContext || isStopping) return;

		isStopping = true;

		const oldContext = audioContext;
		const oldMasterGain = masterGain;

		if (oldMasterGain) {
			const now = oldContext.currentTime;
			const ceiling = getMasterGainTarget();

			const currentGain = clamp(
				oldMasterGain.gain.value,
				0,
				ceiling
			);

			oldMasterGain.gain.cancelScheduledValues(now);
			oldMasterGain.gain.setValueAtTime(currentGain, now);

			oldMasterGain.gain.linearRampToValueAtTime(
				0,
				now + 0.3
			);
		}

		await new Promise(resolve => setTimeout(resolve, 350));

		await cleanupAudio(oldContext);

		isStopping = false;
	}

	// PUBLIC CONTROL METHODS

	function setVoice(index, key, value) {
		if (!voices[index]) return;

		voices[index][key] = value;
		updateVoice(index);
	}

	function setPair(pairIndex, key, value) {
		if (!pairSettings[pairIndex]) return;

		pairSettings[pairIndex][key] = value;
		updatePair(pairIndex);
	}

	function setGlobal(key, value) {
		if (!(key in globalSettings)) return;

		globalSettings[key] = value;

		if (key === "transpose" || key === "spread") {
			updateAllVoices();
		} else {
			updateGlobal();
		}
	}

	function setPreset(name) {
		baseFrequencies = presets[name] || presets.void;
		updateAllVoices();
	}

	window.DroneAudio = {
		start,
		stop,
		setVoice,
		setPair,
		setGlobal,
		setPreset,

		get isPlaying() {
			return isPlaying;
		},

		get isStarting() {
			return isStarting;
		},

		get isStopping() {
			return isStopping;
		},

		get analyser() {
			return analyser;
		}
	};
})();
