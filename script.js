
// AUDIO ENGINE

function getElement(id) {
	const element = document.getElementById(id);

	if (!element) {
		console.warn(`Missing HTML element: #${id}`);
	}

	return element;
}

const powerButton = getElement("power");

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

let reverb = null;
let reverbWet = null;
let dryGain = null;


// GLOBAL GRANULAR STATE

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


// SYNTH SETTINGS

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


// WAVEFORM ICONS

const waveformIcons = [
	{
		name: "SINE",
		type: "sine",
		svg: `<svg viewBox="0 0 24 24">
			<path fill="currentColor" d="M16.5 21c-3 0-4.19-4.24-5.45-8.72C10.14 9.04 9 5 7.5 5C4.11 5 4 11.93 4 12H2c0-.37.06-9 5.5-9c3 0 4.21 4.25 5.47 8.74C13.83 14.8 15 19 16.5 19c3.44 0 3.53-6.93 3.53-7h2c0 .37-.06 9-5.53 9"/>
		</svg>`
	},
	{
		name: "TRIANGLE",
		type: "triangle",
		svg: `<svg viewBox="0 0 256 256">
			<path fill="currentColor" d="m241.73 135l-52 72a12 12 0 0 1-19.46 0L76 76.5L33.73 135a12 12 0 1 1-19.46-14l52-72a12 12 0 0 1 19.46 0L180 179.5l42.27-58.5a12 12 0 1 1 19.46 14"/>
		</svg>`
	},
	{
		name: "SAW",
		type: "sawtooth",
		svg: `<svg viewBox="0 0 256 256">
			<path fill="currentColor" d="m238.29 138.22l-104 64A12 12 0 0 1 116 192V85.47l-85.71 52.75a12 12 0 0 1-12.58-20.44l104-64A12 12 0 0 1 140 64v106.53l85.71-52.75a12 12 0 1 1 12.58 20.44"/>
		</svg>`
	},
	{
		name: "SQUARE",
		type: "square",
		svg: `<svg viewBox="0 0 640 512">
			<path fill="currentColor" d="M476 480H324a36 36 0 0 1-36-36V96h-96v156a36 36 0 0 1-36 36H16a16 16 0 0 1-16-16v-32a16 16 0 0 1 16-16h112V68a36 36 0 0 1 36-36h152a36 36 0 0 1 36 36v348h96V260a36 36 0 0 1 36-36h140a16 16 0 0 1 16 16v32a16 16 0 0 1-16 16H512v156a36 36 0 0 1-36 36"/>
		</svg>`
	}
];

function getWaveformType(value) {
	return waveformIcons[Number(value)]?.type || "sine";
}


// GLOBAL SETTINGS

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


// DOM ELEMENTS

const snapToggle = getElement("snap");
const presetSelect = getElement("preset");

const voiceControls = [];

for (let i = 1; i <= 4; i++) {
	voiceControls.push({
		waveform: getElement(`wave-${i}`),
		pitch: getElement(`pitch-${i}`),
		level: getElement(`level-${i}`)
	});
}


// DISPLAY HELPERS

function updateLabel(id, value) {
	const element = getElement(id);

	if (element) {
		element.textContent = value;
	}
}

function getPitchValue(value) {
	const numeric = Number.isFinite(Number(value)) ? Number(value) : 0;

	if (snapToggle && snapToggle.checked) {
		return Math.round(numeric);
	}

	return Number(numeric.toFixed(2));
}

function formatPitchLabel(value) {
	const pitch = getPitchValue(value);

	if (snapToggle && snapToggle.checked) {
		return `${pitch} st`;
	}

	return `${pitch.toFixed(2)} st`;
}

function syncPowerButton() {
	if (!powerButton) return;

	powerButton.disabled = isStarting || isStopping;

	const isOn = isPlaying;

	powerButton.classList.toggle("active", isOn);

	powerButton.setAttribute("aria-pressed", isOn);

	powerButton.setAttribute(
		"aria-label",
		isOn ? "Turn power off" : "Turn power on"
	);
}

function clamp(value, min, max) {
	return Math.max(min, Math.min(max, value));
}


// VOICE, PAIR & ROUTING HELPERS

function getPairIndex(voiceIndex) {
	return Math.floor(voiceIndex / 2);
}

function getPairSetting(voiceIndex) {
	return pairSettings[getPairIndex(voiceIndex)];
}

function getVoiceFrequency(index) {
	const pitch = getPitchValue(voices[index].pitch);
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

function getVoiceDriftDepth(index) {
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


// GLOBAL GRANULAR ENGINE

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


// UPDATE VOICE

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


// GLOBAL & PAIR CONTROLS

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


// INDEPENDENT PAIR LFO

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


// CLEANUP AUDIO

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
		masterGain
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


// START SYNTH

async function startSynth() {
	if (isPlaying || isStarting || isStopping) return;

	isStarting = true;
	syncPowerButton();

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
		masterGain.connect(audioContext.destination);

		// FILTER

		filter = audioContext.createBiquadFilter();
		filter.type = "lowpass";
		filter.frequency.value = globalSettings.cutoff;
		filter.Q.value = globalSettings.resonance;

		// DRY AND WET SIGNAL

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

		// CREATE OSCILLATORS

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


		// CREATE PAIR LFOs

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
		syncPowerButton();
	}
}


// STOP SYNTH

async function stopSynth() {
	if (!isPlaying || !audioContext || isStopping) return;

	isStopping = true;
	syncPowerButton();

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
		oldMasterGain.gain.linearRampToValueAtTime(0, now + 0.3);
	}

	await new Promise(resolve => setTimeout(resolve, 350));

	await cleanupAudio(oldContext);

	isStopping = false;
	syncPowerButton();
}


// POWER BUTTON

if (powerButton) {
	powerButton.addEventListener("click", () => {
		if (isPlaying) {
			stopSynth();
		} else {
			startSynth();
		}
	});
}


// INDIVIDUAL OSCILLATOR CONTROLS

voiceControls.forEach((controls, index) => {
	const voice = voices[index];

	if (controls.waveform) {
		controls.waveform.addEventListener("change", () => {
			voice.waveform = getWaveformType(controls.waveform.value);
			updateVoice(index);
		});
	}

	if (controls.pitch) {
		controls.pitch.addEventListener("input", () => {
			voice.pitch = getPitchValue(
				Number(controls.pitch.value)
			);

			if (snapToggle && snapToggle.checked) {
				controls.pitch.value = voice.pitch;
			}

			updateLabel(
				`pitch-${index + 1}-value`,
				formatPitchLabel(voice.pitch)
			);

			updateVoice(index);
		});
	}

	if (controls.level) {
		controls.level.addEventListener("input", () => {
			const value = Number(controls.level.value);

			if (!Number.isFinite(value)) return;

			voice.level = value;

			updateLabel(
				`level-${index + 1}-value`,
				`${voice.level}%`
			);

			updateVoice(index);
		});
	}
});


// PAIR CONTROLS

const pairControls = [
	{
		pairIndex: 0,
		id: "pair-1-fm",
		key: "fm",
		label: "pair-1-fm-value",
		format: value => `${value}%`
	},
	{
		pairIndex: 0,
		id: "pair-1-lfo",
		key: "lfoDepth",
		label: "pair-1-lfo-value",
		format: value => `${value}%`
	},
	{
		pairIndex: 0,
		id: "pair-1-lfo-rate",
		key: "lfoRate",
		label: "pair-1-lfo-rate-value",
		format: value => `${value.toFixed(2)} Hz`
	},
	{
		pairIndex: 1,
		id: "pair-2-fm",
		key: "fm",
		label: "pair-2-fm-value",
		format: value => `${value}%`
	},
	{
		pairIndex: 1,
		id: "pair-2-lfo",
		key: "lfoDepth",
		label: "pair-2-lfo-value",
		format: value => `${value}%`
	},
	{
		pairIndex: 1,
		id: "pair-2-lfo-rate",
		key: "lfoRate",
		label: "pair-2-lfo-rate-value",
		format: value => `${value.toFixed(2)} Hz`
	}
];

pairControls.forEach(control => {
	const slider = getElement(control.id);
	if (!slider) return;

	slider.addEventListener("input", () => {
		const value = Number(slider.value);

		if (!Number.isFinite(value)) return;

		pairSettings[control.pairIndex][control.key] = value;

		updateLabel(
			control.label,
			control.format(value)
		);

		updatePair(control.pairIndex);
	});
});


// TUNING PRESET

if (presetSelect) {
	presetSelect.addEventListener("change", () => {
		baseFrequencies = presets[presetSelect.value] || presets.void;
		updateAllVoices();
	});
}


// SEMITONE SNAP

if (snapToggle) {
	snapToggle.addEventListener("change", () => {
		voices.forEach((voice, index) => {
			const pitchInput = voiceControls[index]?.pitch;

			if (snapToggle.checked) {
				voice.pitch = Math.round(voice.pitch);

				if (pitchInput) {
					pitchInput.value = voice.pitch;

					pitchInput.dispatchEvent(
						new Event("input", { bubbles: true })
					);
				}
			}

			updateLabel(
				`pitch-${index + 1}-value`,
				formatPitchLabel(voice.pitch)
			);
		});

		updateAllVoices();
	});
}


// GLOBAL CONTROLS

const globalControls = [
	{
		id: "transpose",
		key: "transpose",
		label: "transpose-value",
		format: value => `${value} st`
	},
	{
		id: "spread",
		key: "spread",
		label: "spread-value",
		format: value => `${value} ct`
	},
	{
		id: "drift-rate",
		key: "driftRate",
		label: "drift-rate-value",
		format: value => `${value.toFixed(2)} Hz`
	},
	{
		id: "drift-depth",
		key: "driftDepth",
		label: "drift-depth-value",
		format: value => `${value} ct`
	},
	{
		id: "cutoff",
		key: "cutoff",
		label: "cutoff-value",
		format: value => `${value} Hz`
	},
	{
		id: "resonance",
		key: "resonance",
		label: "resonance-value",
		format: value => value.toFixed(1)
	},
	{
		id: "width",
		key: "width",
		label: "width-value",
		format: value => `${value}%`
	},
	{
		id: "reverb",
		key: "reverb",
		label: "reverb-value",
		format: value => `${value}%`
	},
	{
		id: "grain",
		key: "grain",
		label: "grain-value",
		format: value => `${value}%`
	},
	{
		id: "master-volume",
		key: "masterVolume",
		label: "master-volume-value",
		format: value => `${value}%`
	}
];

globalControls.forEach(control => {
	const slider = getElement(control.id);
	if (!slider) return;

	slider.addEventListener("input", () => {
		const value = Number(slider.value);

		if (!Number.isFinite(value)) return;

		globalSettings[control.key] = value;

		updateLabel(
			control.label,
			control.format(value)
		);

		if (
			control.key === "transpose" ||
			control.key === "spread"
		) {
			updateAllVoices();
		} else {
			updateGlobal();
		}
	});
});


// INITIALIZE INTERFACE

function initFromDOM() {
	voiceControls.forEach((controls, index) => {
		const voice = voices[index];

		if (controls.waveform) {
			voice.waveform = getWaveformType(
				controls.waveform.value
			);
		}

		if (controls.pitch) {
			voice.pitch = getPitchValue(
				Number(controls.pitch.value)
			);

			if (snapToggle && snapToggle.checked) {
				controls.pitch.value = voice.pitch;
			}
		}

		if (controls.level) {
			const levelValue = Number(controls.level.value);

			if (Number.isFinite(levelValue)) {
				voice.level = levelValue;
			}
		}

		updateLabel(
			`pitch-${index + 1}-value`,
			formatPitchLabel(voice.pitch)
		);

		updateLabel(
			`level-${index + 1}-value`,
			`${voice.level}%`
		);
	});

	pairControls.forEach(control => {
		const slider = getElement(control.id);
		if (!slider) return;

		const value = Number(slider.value);

		if (!Number.isFinite(value)) return;

		pairSettings[control.pairIndex][control.key] = value;

		updateLabel(
			control.label,
			control.format(value)
		);
	});

	if (presetSelect) {
		baseFrequencies = presets[presetSelect.value] || presets.void;
	}

	globalControls.forEach(control => {
		const slider = getElement(control.id);
		if (!slider) return;

		const value = Number(slider.value);

		if (!Number.isFinite(value)) return;

		globalSettings[control.key] = value;

		updateLabel(
			control.label,
			control.format(value)
		);
	});

	syncPowerButton();
}


// INITIALIZE KNOBS

function initializeKnobs() {
	const knobGroups = [
		{
			selector: ".oscillator",
			inputs: ["wave", "pitch", "level"]
		},
		{
			selector: ".pair",
			inputs: ["fm", "lfo", "lfo-rate"]
		},
		{
			selector: ".global-section",
			inputs: [
				"transpose",
				"spread",
				"drift-rate",
				"drift-depth",
				"cutoff",
				"resonance",
				"width",
				"reverb",
				"grain",
				"master-volume"
			]
		}
	];

	knobGroups.forEach(group => {
		document.querySelectorAll(group.selector).forEach((container, index) => {
			const heading = container.querySelector("h2");

			const knobRow = document.createElement("div");
			knobRow.className = "oscillator-knobs";

			if (
				group.selector === ".pair" ||
				group.selector === ".global-section"
			) {
				knobRow.classList.add("medium-knobs");
			}

			if (heading) {
				heading.insertAdjacentElement("afterend", knobRow);
			} else {
				container.insertBefore(knobRow, container.firstChild);
			}

			group.inputs.forEach(key => {
				let inputId;

				if (group.selector === ".oscillator") {
					inputId = `${key}-${index + 1}`;
				} else if (group.selector === ".pair") {
					inputId = `pair-${index + 1}-${key}`;
				} else {
					inputId = key;
				}

				const input = container.querySelector(`#${inputId}`);

				if (
					!input ||
					input.dataset.knobInitialized === "true"
				) {
					return;
				}

				input.dataset.knobInitialized = "true";

				const isSelect = input.tagName === "SELECT";
				const isWaveform = key === "wave";

				const min = isSelect
					? 0
					: input.min !== ""
						? Number(input.min)
						: 0;

				const max = isSelect
					? input.options.length - 1
					: input.max !== ""
						? Number(input.max)
						: 100;

				const step = isSelect
					? 1
					: input.step && input.step !== "any"
						? Number(input.step)
						: 1;


				// LEVEL AND MASTER VOLUME FADERS

				if (key === "level" || key === "master-volume") {
					const wrapper = document.createElement("div");
					wrapper.className = "level-control";

					const label = document.createElement("label");

					label.textContent = key === "master-volume"
						? "master volume"
						: "level";

					label.htmlFor = input.id;

					const fader = document.createElement("div");
					fader.className = "level-fader";

					const handle = document.createElement("div");
					handle.className = "level-handle";

					const handleInner = document.createElement("div");
					handleInner.className = "level-handle-inner";

					handle.appendChild(handleInner);

					input.classList.add("level-input");

					const oldControl = input.closest(".control");

					if (oldControl) {
						oldControl.remove();
					}

					fader.append(input, handle);
					wrapper.append(label, fader);
					knobRow.appendChild(wrapper);

					function updateLevelFill() {
						const min = Number(input.min) || 0;
						const max = Number(input.max) || 100;
						const value = Number(input.value);

						const progress = clamp(
							(value - min) / (max - min),
							0,
							1
						);

						fader.style.setProperty(
							"--level-fill",
							`${progress * 100}%`
						);

						updateLevelFader(input);
					}

					input.addEventListener("input", updateLevelFill);
					input.addEventListener("change", updateLevelFill);

					updateLevelFill();

					return;
				}


				// KNOB SIZE

				const knobSize =
					group.selector === ".pair" ||
					group.selector === ".global-section"
						? ""
						: input.dataset.knobSize || "small";


				// KNOB WRAPPER

				const wrapper = document.createElement("div");

				const wrapperClass = isWaveform
					? "wave-control"
					: group.selector === ".pair" ||
						group.selector === ".global-section"
							? "pair-control"
							: "pitch-control";

				wrapper.className = `knob-control ${wrapperClass}`;

				const knob = document.createElement("div");
				knob.className = `knob knob-${knobSize}`;
				knob.tabIndex = 0;
				knob.setAttribute("role", "slider");

				const indicator = document.createElement("div");
				indicator.className = "knob-indicator";


				// PROGRESS ARC

				let knobArcFill = null;

				if (!isWaveform) {
					const knobArc = document.createElementNS(
						"http://www.w3.org/2000/svg",
						"svg"
					);

					knobArc.setAttribute("viewBox", "0 0 60 60");
					knobArc.classList.add("knob-arc");

					const arcPath =
						"M 10.91 49.09 A 27 27 0 1 1 49.09 49.09";

					const track = document.createElementNS(
						"http://www.w3.org/2000/svg",
						"path"
					);

					track.setAttribute("d", arcPath);
					track.classList.add("arc-track");

					knobArcFill = document.createElementNS(
						"http://www.w3.org/2000/svg",
						"path"
					);

					knobArcFill.setAttribute("d", arcPath);
					knobArcFill.setAttribute("pathLength", "100");
					knobArcFill.classList.add("arc-fill");

					knobArc.append(track, knobArcFill);
					knob.appendChild(knobArc);
				}

				knob.appendChild(indicator);

				const label = document.createElement("label");
				label.textContent = key.replace("-", " ");
				label.htmlFor = input.id;

				const valueDisplay = document.createElement("span");
				valueDisplay.className = "knob-value";
				valueDisplay.id = `${input.id}-value`;

				let waveKnob = null;
				let waveIconElements = [];


				// WAVEFORM SELECTOR

				if (isWaveform) {
					waveKnob = document.createElement("div");
					waveKnob.className = "wave-knob";

					waveformIcons.forEach((wave, waveIndex) => {
						const icon = document.createElement("button");

						icon.type = "button";
						icon.className = "wave-icon";
						icon.innerHTML = wave.svg;
						icon.setAttribute("aria-label", wave.name);
						icon.title = wave.name;

						icon.addEventListener("click", () => {
							setValue(waveIndex);
						});

						waveKnob.appendChild(icon);
						waveIconElements.push(icon);
					});

					waveKnob.appendChild(knob);
					wrapper.appendChild(waveKnob);
				} else {
					wrapper.append(knob, label, valueDisplay);
				}

				input.classList.add("knob-input");

				const oldControl = input.closest(".control");

				if (oldControl) {
					oldControl.remove();
				}

				wrapper.appendChild(input);
				knobRow.appendChild(wrapper);


				// KNOB RANGE

				const range = max - min;
				const startAngle = -135;
				const angleRange = 270;

				function getInputValue() {
					return isSelect
						? input.selectedIndex
						: Number(input.value);
				}

				function clampValue(value) {
					return Math.max(min, Math.min(max, value));
				}

				function normalizeValue(value) {
					return range > 0
						? clamp((value - min) / range, 0, 1)
						: 0;
				}

				function getSteppedValue(value) {
					const clamped = clampValue(value);
					const steps = Math.round((clamped - min) / step);

					const precision = Math.max(
						0,
						(step.toString().split(".")[1] || "").length
					);

					return Number(
						(min + steps * step).toFixed(precision)
					);
				}

				function formatValue(value) {
					if (isWaveform) {
						return "";
					}

					if (isSelect) {
						const option = input.options[Math.round(value)];
						return option ? option.textContent : "";
					}

					if (key === "pitch") {
						return formatPitchLabel(Number(value));
					}

					if (key === "lfo-rate") {
						return `${Number(value).toFixed(2)} Hz`;
					}

					const globalControl = globalControls.find(
						control => control.id === input.id
					);

					if (globalControl) {
						return globalControl.format(Number(value));
					}

					const pairControl = pairControls.find(
						control => control.id === input.id
					);

					if (pairControl) {
						return pairControl.format(Number(value));
					}

					return `${Math.round(value)}%`;
				}


				// UPDATE KNOB

				function updateKnob() {
					const value = getInputValue();
					const progress = normalizeValue(value);

					const rotation =
						startAngle + progress * angleRange;

					knob.style.setProperty(
						"--rotation",
						`${rotation}deg`
					);

					if (knobArcFill) {
						if (progress <= 0.001) {
							knobArcFill.style.opacity = "0";
							knobArcFill.style.strokeDashoffset = "100";
						} else {
							knobArcFill.style.opacity = "1";
							knobArcFill.style.strokeDashoffset =
								100 * (1 - progress);
						}
					}

					valueDisplay.textContent = formatValue(value);

					knob.setAttribute("aria-label", key.replace("-", " "));
					knob.setAttribute("aria-valuemin", min);
					knob.setAttribute("aria-valuemax", max);
					knob.setAttribute("aria-valuenow", value);
					knob.setAttribute(
						"aria-valuetext",
						formatValue(value)
					);

					if (isWaveform) {
						waveIconElements.forEach((icon, iconIndex) => {
							const active =
								iconIndex === Math.round(value);

							icon.classList.toggle("active", active);
							icon.setAttribute("aria-pressed", active);
						});
					}
				}


				// SET VALUE

				function setValue(value) {
					const next = getSteppedValue(value);

					if (getInputValue() === next) return;

					if (isSelect) {
						input.selectedIndex = next;
					} else {
						input.value = next;
					}

					input.dispatchEvent(
						new Event("input", { bubbles: true })
					);

					input.dispatchEvent(
						new Event("change", { bubbles: true })
					);

					updateKnob();
				}


				// POINTER ANGLE

				function normalizeAngle(angle) {
					while (angle > 180) angle -= 360;
					while (angle < -180) angle += 360;

					return angle;
				}

				function getPointerAngle(event) {
					const rect = knob.getBoundingClientRect();

					const centerX = rect.left + rect.width / 2;
					const centerY = rect.top + rect.height / 2;

					const dx = event.clientX - centerX;
					const dy = event.clientY - centerY;

					return normalizeAngle(
						Math.atan2(dy, dx) * 180 / Math.PI + 90
					);
				}


				// INPUT EVENTS

				input.addEventListener("input", updateKnob);
				input.addEventListener("change", updateKnob);


				// POINTER INTERACTION

				let dragging = false;
				let previousAngle = 0;
				let currentRotation = 0;

				knob.addEventListener("pointerdown", event => {
					if (event.button !== 0) return;

					dragging = true;
					previousAngle = getPointerAngle(event);

					currentRotation =
						startAngle +
						normalizeValue(getInputValue()) * angleRange;

					knob.setPointerCapture(event.pointerId);
					knob.focus();

					event.preventDefault();
				});

				knob.addEventListener("pointermove", event => {
					if (!dragging) return;

					const angle = getPointerAngle(event);

					const delta = normalizeAngle(
						angle - previousAngle
					);

					previousAngle = angle;

					currentRotation = clamp(
						currentRotation + delta,
						startAngle,
						startAngle + angleRange
					);

					const normalized =
						(currentRotation - startAngle) / angleRange;

					setValue(min + normalized * range);
				});

				function stopDragging() {
					dragging = false;
				}

				knob.addEventListener("pointerup", stopDragging);
				knob.addEventListener("pointercancel", stopDragging);
				knob.addEventListener("lostpointercapture", stopDragging);


				// MOUSE WHEEL

				knob.addEventListener("wheel", event => {
					event.preventDefault();

					setValue(
						getInputValue() +
						(event.deltaY < 0 ? step : -step)
					);
				}, { passive: false });


				// KEYBOARD

				knob.addEventListener("keydown", event => {
					let next = getInputValue();

					switch (event.key) {
						case "ArrowUp":
						case "ArrowRight":
							next += step;
							break;

						case "ArrowDown":
						case "ArrowLeft":
							next -= step;
							break;

						case "PageUp":
							next += step * 10;
							break;

						case "PageDown":
							next -= step * 10;
							break;

						case "Home":
							next = min;
							break;

						case "End":
							next = max;
							break;

						default:
							return;
					}

					event.preventDefault();
					setValue(next);
				});

				updateKnob();
			});
		});
	});
}


// LEVEL FADER VISUALS

function updateLevelFader(input) {
	const handle = input.nextElementSibling;

	if (!handle || !handle.classList.contains("level-handle")) {
		return;
	}

	const min = Number(input.min) || 0;
	const max = Number(input.max) || 100;
	const value = Number(input.value);

	const percentage = (value - min) / (max - min);

	const travel = input.clientHeight - handle.offsetHeight;
	const position = (1 - percentage) * travel;

	handle.style.top = `${position}px`;
}

document.querySelectorAll(".level-input").forEach(input => {
	updateLevelFader(input);

	input.addEventListener("input", () => {
		updateLevelFader(input);
	});
});

window.addEventListener("resize", () => {
	document.querySelectorAll(".level-input").forEach(input => {
		updateLevelFader(input);
	});
});


initFromDOM();
initializeKnobs();
