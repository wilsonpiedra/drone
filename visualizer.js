
(() => {
	"use strict";

	const container = document.getElementById("visualizer");

	if (!container || typeof p5 === "undefined") {
		console.warn("Visualizer or p5.js not found.");
		return;
	}

	const sketch = p => {

		// ========================================
		// CONFIGURATION
		// ========================================

		const PARTICLE_COUNT = 650;

		const FIELD_SCALE = 0.0015;

		const PARTICLE_SPEED = 1.8;

		const TRAIL_FADE = 8;

		const BACKGROUND = 10;
		const INK = 235;

		// ========================================
		// STATE
		// ========================================

		let particles = [];

		let analyser = null;
		let frequencyData = null;
		let waveformData = null;

		let isActive = false;

		let time = 0;

		let bass = 0;
		let mid = 0;
		let high = 0;
		let amplitude = 0;

		let smoothBass = 0;
		let smoothMid = 0;
		let smoothHigh = 0;
		let smoothAmplitude = 0;

		// ========================================
		// PARTICLES
		// ========================================

		class Particle {

			constructor() {
				this.reset();
			}

			reset() {

				this.x = p.random(p.width);
				this.y = p.random(p.height);

				this.previousX = this.x;
				this.previousY = this.y;

				this.speed = p.random(0.6, 1.2);
				this.weight = p.random(0.45, 1.0);

				this.life = p.random(900, 2200);
				this.age = p.random(this.life);
			}

			update() {

				this.previousX = this.x;
				this.previousY = this.y;

				const velocity = getFlow(this.x, this.y);

				const speed =
					PARTICLE_SPEED *
					this.speed *
					(0.12 + smoothAmplitude * 5.5);

				this.x += velocity.x * speed;
				this.y += velocity.y * speed;

				this.age++;

				if (
					this.age >= this.life ||
					this.x < -20 ||
					this.x > p.width + 20 ||
					this.y < -20 ||
					this.y > p.height + 20
				) {
					this.reset();
				}
			}

			draw() {

				const lifeProgress = this.age / this.life;

				const fade = Math.min(
					1,
					lifeProgress * 5,
					(1 - lifeProgress) * 5
				);

				p.strokeWeight(this.weight);
				p.stroke(INK, fade * 210);

				p.line(
					this.previousX,
					this.previousY,
					this.x,
					this.y
				);
			}
		}

		// ========================================
		// ORGANIC FLOW FIELD
		// ========================================

		function potential(x, y) {

			const scale = FIELD_SCALE;

			// Bass changes the large-scale structure.

			const bassWarp = smoothBass * 0.16;

			// Mid frequencies create additional curvature.

			const midWarp = smoothMid * 0.08;

			// High frequencies add subtle turbulence.

			const highWarp = smoothHigh * 0.025;

			const nx =
				x * scale +
				Math.sin(y * scale * 2.0 + time * 0.7) * bassWarp +
				Math.sin(y * scale * 5.0 - time * 1.3) * midWarp;

			const ny =
				y * scale +
				Math.cos(x * scale * 2.0 - time * 0.6) * bassWarp +
				Math.cos(x * scale * 5.0 + time * 1.1) * midWarp;

			const large = p.noise(
				nx,
				ny,
				time * 0.12
			);

			const detail = p.noise(
				nx * 2.0 + 30,
				ny * 2.0 + 30,
				time * 0.2
			);

			const fine = p.noise(
				nx * 4.0 + 60,
				ny * 4.0 + 60,
				time * 0.3
			);

			return (
				large * 0.72 +
				detail * (0.20 + midWarp) +
				fine * (0.08 + highWarp)
			);
		}

		function getFlow(x, y) {

			const epsilon = 3;

			const left = potential(x - epsilon, y);
			const right = potential(x + epsilon, y);

			const top = potential(x, y - epsilon);
			const bottom = potential(x, y + epsilon);

			let vx = bottom - top;
			let vy = left - right;

			const magnitude = Math.sqrt(
				vx * vx + vy * vy
			);

			if (magnitude > 0.00001) {
				vx /= magnitude;
				vy /= magnitude;
			}

			// Bass affects the strength of the currents.

			const bassInfluence = 1 + smoothBass * 0.65;

			return {
				x: vx * bassInfluence,
				y: vy * bassInfluence
			};
		}

		// ========================================
		// AUDIO CONNECTION
		// ========================================

		function connectAudio() {

			if (
				!window.DroneAudio ||
				!DroneAudio.isPlaying ||
				!DroneAudio.analyser
			) {
				analyser = null;
				frequencyData = null;
				waveformData = null;

				return false;
			}

			const currentAnalyser = DroneAudio.analyser;

			if (analyser !== currentAnalyser) {

				analyser = currentAnalyser;

				frequencyData = new Uint8Array(
					analyser.frequencyBinCount
				);

				waveformData = new Uint8Array(
					analyser.fftSize
				);
			}

			return true;
		}

		// ========================================
		// FREQUENCY ANALYSIS
		// ========================================

		function getBandEnergy(minHz, maxHz) {

			if (!analyser || !frequencyData) return 0;

			const nyquist = analyser.context.sampleRate / 2;

			const start = Math.max(
				0,
				Math.floor(minHz / nyquist * frequencyData.length)
			);

			const end = Math.min(
				frequencyData.length,
				Math.ceil(maxHz / nyquist * frequencyData.length)
			);

			let total = 0;
			let count = 0;

			for (let i = start; i < end; i++) {

				const value = frequencyData[i] / 255;

				total += value * value;
				count++;
			}

			return count > 0
				? Math.sqrt(total / count)
				: 0;
		}

		function updateAudio() {

			if (!analyser) {

				bass = 0;
				mid = 0;
				high = 0;
				amplitude = 0;

			} else {

				analyser.getByteFrequencyData(frequencyData);
				analyser.getByteTimeDomainData(waveformData);

				bass = getBandEnergy(35, 160);
				mid = getBandEnergy(160, 1200);
				high = getBandEnergy(1200, 8000);

				let sum = 0;

				for (let i = 0; i < waveformData.length; i++) {

					const sample =
						(waveformData[i] - 128) / 128;

					sum += sample * sample;
				}

				amplitude = Math.sqrt(
					sum / waveformData.length
				);
			}

			// Smooth audio response to avoid jitter.

			smoothBass = p.lerp(
				smoothBass,
				bass,
				0.12
			);

			smoothMid = p.lerp(
				smoothMid,
				mid,
				0.10
			);

			smoothHigh = p.lerp(
				smoothHigh,
				high,
				0.16
			);

			smoothAmplitude = p.lerp(
				smoothAmplitude,
				amplitude,
				0.12
			);
		}

		// ========================================
		// POWER STATE
		// ========================================

		function updatePowerState() {

			const playing = connectAudio();

			if (playing === isActive) return;

			isActive = playing;

			p.background(BACKGROUND);

			if (isActive) {

				particles.forEach(particle => {
					particle.reset();
				});
			}
		}

		// ========================================
		// SETUP
		// ========================================

		p.setup = () => {

			const canvas = p.createCanvas(
				container.clientWidth,
				container.clientHeight
			);

			canvas.parent(container);

			p.pixelDensity(1);

			p.background(BACKGROUND);

			p.noiseDetail(4, 0.5);

			p.noFill();

			for (let i = 0; i < PARTICLE_COUNT; i++) {
				particles.push(new Particle());
			}

			updatePowerState();

			p.frameRate(30);
		};

		// ========================================
		// DRAW
		// ========================================

		p.draw = () => {

			updatePowerState();

			if (!isActive) return;

			updateAudio();

			// Sound controls the evolution of the field.

			const energy =
				smoothBass * 0.55 +
				smoothMid * 0.30 +
				smoothHigh * 0.15;

			time += 0.0003 + energy * 0.009;

			// Slowly erase previous particle paths.

			p.noStroke();

			p.fill(BACKGROUND, TRAIL_FADE);

			p.rect(
				0,
				0,
				p.width,
				p.height
			);

			// Draw the flowing particles.

			for (const particle of particles) {
				particle.update();
				particle.draw();
			}
		};

		// ========================================
		// RESIZE
		// ========================================

		p.windowResized = () => {

			const width = container.clientWidth;
			const height = container.clientHeight;

			if (!width || !height) return;

			p.resizeCanvas(width, height);

			p.background(BACKGROUND);

			particles.forEach(particle => {
				particle.reset();
			});
		};
	};

	new p5(sketch);

})();
