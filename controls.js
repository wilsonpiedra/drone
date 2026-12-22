
(() => {
	"use strict";

	// DOM HELPERS

	function getElement(id) {
		const element = document.getElementById(id);

		if (!element) {
			console.warn(`Missing HTML element: #${id}`);
		}

		return element;
	}

	function updateLabel(id, value) {
		const element = getElement(id);

		if (element) {
			element.textContent = value;
		}
	}

	function clamp(value, min, max) {
		return Math.max(min, Math.min(max, value));
	}

	const powerButton = getElement("power");
	const snapToggle = getElement("snap");
	const presetSelect = getElement("preset");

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

	// LABEL FORMATTING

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

	function getControlFormat(input, value) {
		if (input.id.startsWith("pitch-")) {
			return formatPitchLabel(value);
		}

		const pairControl = pairControls.find(
			control => control.id === input.id
		);

		if (pairControl) {
			return pairControl.format(Number(value));
		}

		const globalControl = globalControls.find(
			control => control.id === input.id
		);

		if (globalControl) {
			return globalControl.format(Number(value));
		}

		if (input.id.startsWith("level-")) {
			return `${value}%`;
		}

		return `${Math.round(value)}%`;
	}

	// POWER BUTTON

	function syncPowerButton() {
		if (!powerButton) return;

		const isOn = DroneAudio.isPlaying;

		powerButton.disabled =
			DroneAudio.isStarting || DroneAudio.isStopping;

		powerButton.classList.toggle("active", isOn);
		powerButton.setAttribute("aria-pressed", isOn);

		powerButton.setAttribute(
			"aria-label",
			isOn ? "Turn power off" : "Turn power on"
		);
	}

	if (powerButton) {
		powerButton.addEventListener("click", async () => {
			if (DroneAudio.isPlaying) {
				await DroneAudio.stop();
			} else {
				await DroneAudio.start();
			}

			syncPowerButton();
		});
	}

	// VOICE CONTROLS

	for (let i = 1; i <= 4; i++) {
		const pitch = getElement(`pitch-${i}`);
		const level = getElement(`level-${i}`);
		const waveform = getElement(`wave-${i}`);

		if (pitch) {
			pitch.addEventListener("input", () => {
				const value = getPitchValue(Number(pitch.value));

				if (snapToggle && snapToggle.checked) {
					pitch.value = value;
				}

				DroneAudio.setVoice(i - 1, "pitch", value);

				updateLabel(
					`pitch-${i}-value`,
					formatPitchLabel(value)
				);
			});
		}

		if (level) {
			level.addEventListener("input", () => {
				const value = Number(level.value);

				if (!Number.isFinite(value)) return;

				DroneAudio.setVoice(i - 1, "level", value);

				updateLabel(
					`level-${i}-value`,
					`${value}%`
				);
			});
		}

		if (waveform) {
			waveform.addEventListener("input", () => {
				const value = Number(waveform.value);

				DroneAudio.setVoice(
					i - 1,
					"waveform",
					getWaveformType(value)
				);
			});
		}
	}

	// PAIR CONTROLS

	pairControls.forEach(control => {
		const input = getElement(control.id);

		if (!input) return;

		input.addEventListener("input", () => {
			const value = Number(input.value);

			if (!Number.isFinite(value)) return;

			DroneAudio.setPair(
				control.pairIndex,
				control.key,
				value
			);

			updateLabel(
				control.label,
				control.format(value)
			);
		});
	});

	// PRESET

	if (presetSelect) {
		presetSelect.addEventListener("change", () => {
			DroneAudio.setPreset(presetSelect.value);
		});
	}

	// SEMITONE SNAP

	if (snapToggle) {
		snapToggle.addEventListener("change", () => {
			for (let i = 1; i <= 4; i++) {
				const pitch = getElement(`pitch-${i}`);

				if (!pitch) continue;

				const value = getPitchValue(Number(pitch.value));

				pitch.value = value;
				pitch.dispatchEvent(
					new Event("input", { bubbles: true })
				);
			}
		});
	}

	// GLOBAL CONTROLS

	globalControls.forEach(control => {
		const input = getElement(control.id);

		if (!input) return;

		input.addEventListener("input", () => {
			const value = Number(input.value);

			if (!Number.isFinite(value)) return;

			DroneAudio.setGlobal(control.key, value);

			updateLabel(
				control.label,
				control.format(value)
			);
		});
	});

	// READ INITIAL VALUES FROM HTML

	function initFromDOM() {
		for (let i = 1; i <= 4; i++) {
			const pitch = getElement(`pitch-${i}`);
			const level = getElement(`level-${i}`);
			const waveform = getElement(`wave-${i}`);

			if (pitch) {
				pitch.dispatchEvent(
					new Event("input", { bubbles: true })
				);
			}

			if (level) {
				level.dispatchEvent(
					new Event("input", { bubbles: true })
				);
			}

			if (waveform) {
				waveform.dispatchEvent(
					new Event("input", { bubbles: true })
				);
			}
		}

		pairControls.forEach(control => {
			const input = getElement(control.id);

			if (input) {
				input.dispatchEvent(
					new Event("input", { bubbles: true })
				);
			}
		});

		globalControls.forEach(control => {
			const input = getElement(control.id);

			if (input) {
				input.dispatchEvent(
					new Event("input", { bubbles: true })
				);
			}
		});

		if (presetSelect) {
			DroneAudio.setPreset(presetSelect.value);
		}

		syncPowerButton();
	}

	// CONTROL TYPE INITIALIZATION

	function initializeControls() {
		document.querySelectorAll("[data-control]").forEach(input => {
			const controlType = input.dataset.control;

			if (input.dataset.controlInitialized === "true") {
				return;
			}

			input.dataset.controlInitialized = "true";

			if (controlType === "knob") {
				initializeKnob(input);
			}

			if (controlType === "waveform") {
				initializeWaveform(input);
			}

			if (controlType === "fader") {
				initializeFader(input);
			}
		});
	}

	// KNOB

	function initializeKnob(input) {
		const min = input.min !== "" ? Number(input.min) : 0;
		const max = input.max !== "" ? Number(input.max) : 100;
		const step = input.step && input.step !== "any"
			? Number(input.step)
			: 1;

		const size = input.dataset.size || "medium";

		const oldControl = input.closest(".control");
		const parent = oldControl ? oldControl.parentNode : input.parentNode;

		const wrapper = document.createElement("div");
		wrapper.className = "knob-control";

		const knob = document.createElement("div");
		knob.className = `knob knob-${size}`;
		knob.tabIndex = 0;
		knob.setAttribute("role", "slider");

		const indicator = document.createElement("div");
		indicator.className = "knob-indicator";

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

		const arcFill = document.createElementNS(
			"http://www.w3.org/2000/svg",
			"path"
		);

		arcFill.setAttribute("d", arcPath);
		arcFill.setAttribute("pathLength", "100");
		arcFill.classList.add("arc-fill");

		knobArc.append(track, arcFill);
		knob.append(knobArc, indicator);

		const label = document.createElement("label");
		label.textContent = input.dataset.label ||
			input.id.replace(/-\d+$/, "").replaceAll("-", " ");
		label.htmlFor = input.id;

		const valueDisplay = document.createElement("span");
		valueDisplay.className = "knob-value";
		valueDisplay.id = `${input.id}-knob-value`;

		input.classList.add("knob-input");

		wrapper.append(knob, label, valueDisplay, input);

		if (oldControl) {
			parent.insertBefore(wrapper, oldControl);
			oldControl.remove();
		} else {
			input.parentNode.insertBefore(wrapper, input);
			wrapper.appendChild(input);
		}

		const range = max - min;
		const startAngle = -135;
		const angleRange = 270;

		function clampValue(value) {
			return clamp(value, min, max);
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
			return getControlFormat(input, value);
		}

		function updateKnob() {
			const value = Number(input.value);
			const progress = normalizeValue(value);
			const rotation = startAngle + progress * angleRange;

			knob.style.setProperty(
				"--rotation",
				`${rotation}deg`
			);

			if (progress <= 0.001) {
				arcFill.style.opacity = "0";
				arcFill.style.strokeDashoffset = "100";
			} else {
				arcFill.style.opacity = "1";
				arcFill.style.strokeDashoffset = 100 * (1 - progress);
			}

			valueDisplay.textContent = formatValue(value);

			knob.setAttribute("aria-label", label.textContent);
			knob.setAttribute("aria-valuemin", min);
			knob.setAttribute("aria-valuemax", max);
			knob.setAttribute("aria-valuenow", value);
			knob.setAttribute("aria-valuetext", formatValue(value));
		}

		function setValue(value) {
			const next = getSteppedValue(value);

			if (Number(input.value) === next) return;

			input.value = next;

			input.dispatchEvent(
				new Event("input", { bubbles: true })
			);

			input.dispatchEvent(
				new Event("change", { bubbles: true })
			);

			updateKnob();
		}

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

		input.addEventListener("input", updateKnob);
		input.addEventListener("change", updateKnob);

		let dragging = false;
		let previousAngle = 0;
		let currentRotation = 0;

		knob.addEventListener("pointerdown", event => {
			if (event.button !== 0) return;

			dragging = true;
			previousAngle = getPointerAngle(event);

			currentRotation =
				startAngle +
				normalizeValue(Number(input.value)) * angleRange;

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

		knob.addEventListener("wheel", event => {
			event.preventDefault();

			setValue(
				Number(input.value) +
				(event.deltaY < 0 ? step : -step)
			);
		}, { passive: false });

		knob.addEventListener("keydown", event => {
			let next = Number(input.value);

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
	}

	// WAVEFORM SELECTOR

	
	// WAVEFORM KNOB

	function initializeWaveform(input) {
		const oldControl = input.closest(".control");
		const parent = oldControl
			? oldControl.parentNode
			: input.parentNode;

		const wrapper = document.createElement("div");
		wrapper.className = "wave-control";

		const label = document.createElement("label");
		label.htmlFor = input.id;

		const waveKnob = document.createElement("div");
		waveKnob.className = "wave-knob";

		// Central physical knob

		const centerKnob = document.createElement("div");
		centerKnob.className = "knob knob-small wave-center-knob";

		const indicator = document.createElement("div");
		indicator.className = "knob-indicator";

		centerKnob.appendChild(indicator);
		waveKnob.appendChild(centerKnob);

		// Waveform selection icons

		waveformIcons.forEach((wave, waveIndex) => {
			const icon = document.createElement("button");

			icon.type = "button";
			icon.className = "wave-icon";
			icon.innerHTML = wave.svg;

			icon.setAttribute("aria-label", wave.name);
			icon.setAttribute("aria-pressed", "false");
			icon.title = wave.name;

			icon.addEventListener("click", () => {
				input.value = waveIndex;

				input.dispatchEvent(
					new Event("input", { bubbles: true })
				);

				input.dispatchEvent(
					new Event("change", { bubbles: true })
				);
			});

			waveKnob.appendChild(icon);
		});

		const icons = [...waveKnob.querySelectorAll(".wave-icon")];

		function updateWaveKnob() {
			const selected = Number(input.value);

			icons.forEach((icon, index) => {
				const active = index === selected;

				icon.classList.toggle("active", active);
				icon.setAttribute("aria-pressed", active);
			});

			// Four positions around the knob

			const rotations = [
				-135, // Sine
				-45,  // Triangle
				45,   // Saw
				135   // Square
			];

			indicator.style.setProperty(
				"--rotation",
				`${rotations[selected] ?? -135}deg`
			);
		}

		// Keep the original input for the audio engine

		input.classList.add("wave-input");

		wrapper.append(label, waveKnob, input);

		if (oldControl) {
			parent.insertBefore(wrapper, oldControl);
			oldControl.remove();
		} else {
			input.parentNode.insertBefore(wrapper, input);
			wrapper.appendChild(input);
		}

		input.addEventListener("input", updateWaveKnob);
		input.addEventListener("change", updateWaveKnob);

		updateWaveKnob();
	}


	// FADER

	function initializeFader(input) {
		const oldControl = input.closest(".control");
		const parent = oldControl ? oldControl.parentNode : input.parentNode;

		const wrapper = document.createElement("div");
		wrapper.className = "level-control";

		const label = document.createElement("label");
		label.textContent = input.dataset.label ||
			input.id.replace(/-\d+$/, "").replaceAll("-", " ");
		label.htmlFor = input.id;

		const fader = document.createElement("div");
		fader.className = "level-fader";

		const handle = document.createElement("div");
		handle.className = "level-handle";

		const handleInner = document.createElement("div");
		handleInner.className = "level-handle-inner";

		handle.appendChild(handleInner);

		input.classList.add("level-input");

		fader.append(input, handle);
		wrapper.append(label, fader);

		if (oldControl) {
			parent.insertBefore(wrapper, oldControl);
			oldControl.remove();
		} else {
			input.parentNode.insertBefore(wrapper, input);
			wrapper.appendChild(input);
		}

		function updateFader() {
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

		input.addEventListener("input", updateFader);
		input.addEventListener("change", updateFader);

		updateFader();
	}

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

	window.addEventListener("resize", () => {
		document.querySelectorAll(".level-input").forEach(input => {
			updateLevelFader(input);
		});
	});

	// INITIALIZE

	initFromDOM();
	initializeControls();
})();

const themeToggle = document.getElementById("theme-toggle");
const themeLabel = document.getElementById("theme-label");
const themeIcon = document.getElementById("theme-icon");

function setTheme(theme) {
    document.documentElement.classList.toggle("light", theme === "light");

    document.documentElement.style.colorScheme = theme;

    themeLabel.textContent = theme === "light" ? "dark" : "light";

    document.querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", theme === "light" ? "#f5f5f5" : "#0a0a0a");

    localStorage.setItem("theme", theme);
}

const savedTheme = localStorage.getItem("theme");

setTheme(savedTheme === "light" ? "light" : "dark");

themeToggle.addEventListener("click", () => {
    const isLight = document.documentElement.classList.contains("light");

    setTheme(isLight ? "dark" : "light");
});
