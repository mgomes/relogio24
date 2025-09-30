const ORIENTATIONS = {
  BLANK: { hour: 45, minute: 45, visible: true },
  UP: { hour: 0, minute: 0, visible: true },
  RIGHT: { hour: 90, minute: 90, visible: true },
  DOWN: { hour: 180, minute: 180, visible: true },
  LEFT: { hour: 270, minute: 270, visible: true },
  UD: { hour: 0, minute: 180, visible: true },
  LR: { hour: 90, minute: 270, visible: true },
  UR: { hour: 0, minute: 90, visible: true },
  UL: { hour: 0, minute: 270, visible: true },
  DR: { hour: 180, minute: 90, visible: true },
  DL: { hour: 180, minute: 270, visible: true },
};

const normalizeAngle = (angle) => ((angle % 360) + 360) % 360;

const lerpAngle = (start, end, t) => {
  const normalizedStart = normalizeAngle(start);
  const normalizedEnd = normalizeAngle(end);
  let diff = normalizedEnd - normalizedStart;
  if (diff > 180) {
    diff -= 360;
  } else if (diff < -180) {
    diff += 360;
  }
  return normalizeAngle(normalizedStart + diff * t);
};

const DIGIT_PATTERNS = {
  0: ["DR", "DL", "UD", "UD", "UR", "UL"],
  1: ["BLANK", "DOWN", "BLANK", "UD", "BLANK", "UP"],
  2: ["RIGHT", "DL", "DR", "UL", "UR", "LEFT"],
  3: ["RIGHT", "DL", "RIGHT", "UL", "RIGHT", "UL"],
  4: ["DOWN", "DOWN", "UR", "UD", "BLANK", "UP"],
  5: ["DR", "LEFT", "UR", "DL", "RIGHT", "UL"],
  6: ["DR", "DL", "UR", "UD", "RIGHT", "UL"],
  7: ["RIGHT", "DL", "BLANK", "UD", "BLANK", "UP"],
  8: ["DR", "DL", "UR", "UL", "UR", "UL"],
  9: ["DR", "DL", "UR", "UD", "RIGHT", "UL"],
};

class ClockClock24 {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.clocks = [];
    this.mode = "display";
    this.displayDuration = 10000;
    this.animationDuration = 25000;
    this.displayInterval = null;
    this.animationInterval = null;
    this.phaseTimeout = null;
    this.animationPatterns = this.createAnimationPatterns();
    this.currentPattern = null;
    this.animationStepDuration = 800;
    this.animationStep = 0;
    this.previousPatternIndex = -1;
    this.transitionRaf = null;
    this.transitionOnComplete = null;
    this.patternQueue = [];
    this.patternLabelTimeout = null;
    this.labelEl = null;
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.init();
  }

  init() {
    if (!this.container) {
      return;
    }

    document.addEventListener("keydown", this.handleKeyDown);
    this.labelEl = document.createElement("div");
    this.labelEl.className = "pattern-label";

    for (let i = 0; i < 24; i++) {
      const clock = this.createClock();
      this.container.appendChild(clock.element);
      this.clocks.push(clock);
    }
    this.container.appendChild(this.labelEl);
    this.startDisplayPhase();
  }

  createClock() {
    const clockEl = document.createElement("div");
    clockEl.className = "clock";

    const face = document.createElement("div");
    face.className = "clock-face";

    const hourHand = document.createElement("div");
    hourHand.className = "hand hour-hand";

    const minuteHand = document.createElement("div");
    minuteHand.className = "hand minute-hand";

    const center = document.createElement("div");
    center.className = "clock-center";

    face.appendChild(hourHand);
    face.appendChild(minuteHand);
    face.appendChild(center);
    clockEl.appendChild(face);

    return {
      element: clockEl,
      hourHand,
      minuteHand,
      state: { hour: 0, minute: 0, visible: true },
      actualRotation: { hour: 0, minute: 0 },
      setPosition(config) {
        const { hour, minute, visible } = config;
        const targetHour = normalizeAngle(hour ?? 0);
        const targetMinute = normalizeAngle(minute ?? 0);

        const shortestHour = this.findShortestRotation(this.actualRotation.hour, targetHour);
        const shortestMinute = this.findShortestRotation(this.actualRotation.minute, targetMinute);

        this.actualRotation.hour = shortestHour;
        this.actualRotation.minute = shortestMinute;

        this.hourHand.style.transform = `rotate(${shortestHour}deg)`;
        this.minuteHand.style.transform = `rotate(${shortestMinute}deg)`;
        const opacity = visible ? 1 : 0;
        this.hourHand.style.opacity = opacity;
        this.minuteHand.style.opacity = opacity;
        this.state = {
          hour: normalizeAngle(shortestHour),
          minute: normalizeAngle(shortestMinute),
          visible: opacity > 0.001,
        };
      },
      findShortestRotation(current, target) {
        const normalized = normalizeAngle(current);
        let diff = target - normalized;
        if (diff > 180) {
          diff -= 360;
        } else if (diff < -180) {
          diff += 360;
        }
        return current + diff;
      },
    };
  }

  updateTime() {
    if (this.mode !== "display") {
      return;
    }
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();

    const digits = [
      Math.floor(hours / 10),
      hours % 10,
      Math.floor(minutes / 10),
      minutes % 10,
    ];

    const positions = this.getTimePositions(digits);
    this.clocks.forEach((clock, index) => {
      const config = positions[index] || ORIENTATIONS.BLANK;
      clock.setPosition(config);
    });
  }

  startDisplayPhase() {
    this.clearTimers();
    const now = new Date();
    const digits = [
      Math.floor(now.getHours() / 10),
      now.getHours() % 10,
      Math.floor(now.getMinutes() / 10),
      now.getMinutes() % 10,
    ];
    const targetPositions = this.getTimePositions(digits);
    this.mode = "transition";
    this.transitionToPositions(targetPositions, 700, () => {
      this.mode = "display";
      this.updateTime();
      this.displayInterval = setInterval(() => this.updateTime(), 1000);
      this.phaseTimeout = setTimeout(
        () => this.startAnimationPhase(),
        this.displayDuration,
      );
    });
  }

  startAnimationPhase(options = {}) {
    this.clearTimers();
    this.mode = "animation";
    this.animationStep = 0;
    this.currentPattern = options.pattern || this.chooseAnimationPattern();
    if (!this.currentPattern) {
      this.startDisplayPhase();
      return;
    }
    this.animationStepDuration = this.currentPattern.stepDuration;
    if (options.showLabel) {
      this.showPatternLabel(this.currentPattern.name);
    } else {
      this.hidePatternLabel();
    }
    this.runAnimationStep();
    this.animationInterval = setInterval(
      () => this.runAnimationStep(),
      this.animationStepDuration,
    );
    this.phaseTimeout = setTimeout(
      () => this.startDisplayPhase(),
      this.animationDuration,
    );
  }

  clearTimers() {
    if (this.displayInterval) {
      clearInterval(this.displayInterval);
      this.displayInterval = null;
    }
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }
    if (this.phaseTimeout) {
      clearTimeout(this.phaseTimeout);
      this.phaseTimeout = null;
    }
    if (this.transitionRaf) {
      cancelAnimationFrame(this.transitionRaf);
      this.transitionRaf = null;
    }
    this.transitionOnComplete = null;
    if (this.patternLabelTimeout) {
      clearTimeout(this.patternLabelTimeout);
      this.patternLabelTimeout = null;
    }
    this.hidePatternLabel();
  }

  runAnimationStep() {
    if (!this.currentPattern) {
      return;
    }
    const stepIndex = this.animationStep % this.currentPattern.steps;
    this.clocks.forEach((clock, index) => {
      const config = this.resolveAnimationConfig(
        this.currentPattern.getConfig(index, stepIndex),
      );
      clock.setPosition(config);
    });
    this.animationStep += 1;
  }

  showPatternLabel(name, duration = 2200) {
    if (!this.labelEl) {
      return;
    }
    this.labelEl.textContent = name;
    this.labelEl.classList.add("visible");
    if (this.patternLabelTimeout) {
      clearTimeout(this.patternLabelTimeout);
    }
    this.patternLabelTimeout = setTimeout(() => {
      this.patternLabelTimeout = null;
      this.hidePatternLabel();
    }, duration);
  }

  hidePatternLabel() {
    if (!this.labelEl) {
      return;
    }
    this.labelEl.classList.remove("visible");
    this.labelEl.textContent = "";
  }

  handleKeyDown(event) {
    if (event.key === "ArrowRight") {
      const tag = event.target?.tagName;
      if (tag && ["INPUT", "TEXTAREA", "SELECT"].includes(tag)) {
        return;
      }
      event.preventDefault();
      this.triggerManualPattern();
    }
  }

  triggerManualPattern() {
    const pattern = this.chooseAnimationPattern();
    if (!pattern) {
      return;
    }
    this.startAnimationPhase({ pattern, showLabel: true });
  }

  transitionToPositions(targetPositions, durationMs = 5000, onComplete) {
    if (!this.clocks.length) {
      if (typeof onComplete === "function") {
        onComplete();
      }
      return;
    }

    if (this.transitionRaf) {
      cancelAnimationFrame(this.transitionRaf);
      this.transitionRaf = null;
    }
    this.transitionOnComplete = onComplete;

    const startStates = this.clocks.map(
      (clock) => clock.state || { hour: 0, minute: 0, visible: true },
    );
    const startTime = performance.now();
    const duration = Math.max(durationMs, 500);

    const animate = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      const eased = this.transitionEase(t);

      this.clocks.forEach((clock, index) => {
        const start = startStates[index];
        const target = targetPositions[index] || ORIENTATIONS.BLANK;
        const hour = lerpAngle(start.hour, target.hour, eased);
        const minute = lerpAngle(start.minute, target.minute, eased);
        const visible = target.visible;
        clock.setPosition({ hour, minute, visible });
      });

      if (t < 1) {
        this.transitionRaf = requestAnimationFrame(animate);
      } else {
        this.transitionRaf = null;
        const done = this.transitionOnComplete;
        this.transitionOnComplete = null;
        if (typeof done === "function") {
          done();
        }
      }
    };

    this.transitionRaf = requestAnimationFrame(animate);
  }

  resolveAnimationConfig(config) {
    if (typeof config === "string") {
      return ORIENTATIONS[config] || ORIENTATIONS.BLANK;
    }
    if (config && typeof config === "object") {
      return {
        hour: config.hour ?? 0,
        minute: config.minute ?? 0,
        visible: config.visible ?? true,
      };
    }
    return ORIENTATIONS.BLANK;
  }

  chooseAnimationPattern() {
    if (!this.animationPatterns.length) {
      return null;
    }
    if (!this.patternQueue.length) {
      this.patternQueue = this.shuffleIndices(this.animationPatterns.length);
    }
    let idx = this.patternQueue.shift();
    if (
      this.animationPatterns.length > 1 &&
      idx === this.previousPatternIndex
    ) {
      if (!this.patternQueue.length) {
        this.patternQueue = this.shuffleIndices(this.animationPatterns.length);
      }
      idx = this.patternQueue.shift();
    }
    this.previousPatternIndex = idx;
    return this.animationPatterns[idx];
  }

  shuffleIndices(length) {
    const indices = Array.from({ length }, (_v, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    return indices;
  }

  transitionEase(t) {
    const clamped = Math.min(Math.max(t, 0), 1);
    if (clamped === 1) {
      return 1;
    }
    return 1 - Math.pow(2, -10 * clamped);
  }

  createAnimationPatterns() {
    const centerColumn = 3.5;
    const centerRow = 1.0;
    const clonePose = (pose) => ({
      hour: pose.hour,
      minute: pose.minute,
      visible: pose.visible,
    });

    const udPose = { hour: 0, minute: 180, visible: true };
    const diagPose = { hour: 45, minute: 45, visible: true };
    const upPose = { hour: 0, minute: 0, visible: true };
    const horizontalPose = { hour: 90, minute: 90, visible: true };

    const morphFrames = [];
    const pushHold = (pose, steps) => {
      for (let i = 0; i < steps; i++) {
        morphFrames.push(clonePose(pose));
      }
    };
    const pushInterpolated = (from, to, steps) => {
      if (steps <= 1) {
        morphFrames.push(clonePose(to));
        return;
      }
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        morphFrames.push({
          hour: lerpAngle(from.hour, to.hour, t),
          minute: lerpAngle(from.minute, to.minute, t),
          visible: true,
        });
      }
    };

    pushHold(udPose, 1);
    pushInterpolated(udPose, diagPose, 8);
    pushHold(diagPose, 4);
    pushInterpolated(diagPose, upPose, 6);
    pushHold(upPose, 6);
    pushInterpolated(upPose, horizontalPose, 6);
    pushHold(horizontalPose, 6);
    pushInterpolated(horizontalPose, udPose, 6);

    return [
      {
        name: "morph",
        steps: morphFrames.length,
        stepDuration: 900,
        getConfig: (_index, step) => morphFrames[step % morphFrames.length],
      },
      {
        name: "spiral",
        steps: 48,
        stepDuration: 1600,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const dx = column - centerColumn;
          const dy = row - centerRow;
          const angleDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
          const radius = Math.sqrt(dx * dx + dy * dy);
          const rotation = (step * 20 + radius * 12) % 360;
          const base = (rotation + angleDeg) % 360;
          return { hour: base, minute: (base + 90) % 360, visible: true };
        },
      },
      {
        name: "ripple",
        steps: 32,
        stepDuration: 1100,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const dx = column - centerColumn;
          const dy = row - centerRow;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const phase = (step * 18 - distance * 45) % 360;
          const t = (Math.sin((phase * Math.PI) / 180) + 1) / 2;
          return {
            hour: lerpAngle(udPose.hour, horizontalPose.hour, t),
            minute: lerpAngle(udPose.minute, horizontalPose.minute, t),
            visible: true,
          };
        },
      },
      {
        name: "fan",
        steps: 72,
        stepDuration: 800,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const dx = column - centerColumn;
          const dy = row - centerRow;
          const polarDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const sweep = distance * 22;
          const angle = normalizeAngle(step * 8 + polarDeg + sweep);
          return {
            hour: angle,
            minute: angle,
            visible: true,
          };
        },
      },
      {
        name: "petal",
        steps: 48,
        stepDuration: 1000,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const dx = column - centerColumn;
          const dy = row - centerRow;
          const baseAngle = normalizeAngle(
            (Math.atan2(dy, dx) * 180) / Math.PI,
          );
          const radial = Math.sqrt(dx * dx + dy * dy);
          const pulse = Math.sin(((step * 18 + radial * 25) * Math.PI) / 180);
          const petalAngle = normalizeAngle(baseAngle + pulse * 50);
          return {
            hour: petalAngle,
            minute: normalizeAngle(petalAngle + 90),
            visible: true,
          };
        },
      },
      {
        name: "corners",
        steps: 16,
        stepDuration: 1400,
        getConfig: (index, step) => {
          const sequence = ["UR", "DR", "DL", "UL"];
          const offset = index % sequence.length;
          const token = sequence[(step + offset) % sequence.length];
          return token;
        },
      },
      {
        name: "scan",
        steps: 32,
        stepDuration: 1300,
        getConfig: (index, step) => {
          const column = index % 8;
          const activeColumn = step % 8;
          if (column === activeColumn || column === (activeColumn + 1) % 8) {
            return "UD";
          }
          return "LR";
        },
      },
      {
        name: "spin",
        steps: 96,
        stepDuration: 420,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const dx = column - centerColumn;
          const dy = row - centerRow;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const base = step * 7.5;
          const offset = distance * 28;
          const angle = normalizeAngle(base + offset);
          return {
            hour: angle,
            minute: normalizeAngle(angle + 180),
            visible: true,
          };
        },
      },
      {
        name: "vortex",
        steps: 64,
        stepDuration: 750,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const dx = column - centerColumn;
          const dy = row - centerRow;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const polarAngle = (Math.atan2(dy, dx) * 180) / Math.PI;
          const spiralTwist = distance * 60;
          const rotation = step * 10;
          const vortexAngle = normalizeAngle(polarAngle + rotation - spiralTwist);
          const perpendicular = normalizeAngle(vortexAngle + 90);
          return {
            hour: vortexAngle,
            minute: perpendicular,
            visible: true,
          };
        },
      },
      {
        name: "heartbeat",
        steps: 40,
        stepDuration: 900,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const dx = column - centerColumn;
          const dy = row - centerRow;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const beatPhase = (step * 36 - distance * 90) % 360;
          const pulse = Math.abs(Math.sin((beatPhase * Math.PI) / 180));
          const angle = normalizeAngle(distance * 40 + step * 5);
          const spread = pulse * 90;
          return {
            hour: normalizeAngle(angle - spread / 2),
            minute: normalizeAngle(angle + spread / 2),
            visible: true,
          };
        },
      },
      {
        name: "kaleidoscope",
        steps: 60,
        stepDuration: 850,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const mirrorX = column < 4 ? column : 7 - column;
          const mirrorY = row < 1.5 ? row : 2 - row;
          const phase = step * 12 + mirrorX * 30 + mirrorY * 45;
          const baseAngle = normalizeAngle(phase);
          const symmetryAngle = normalizeAngle(baseAngle + mirrorX * 90);
          return {
            hour: symmetryAngle,
            minute: normalizeAngle(symmetryAngle + 90),
            visible: true,
          };
        },
      },
      {
        name: "snake",
        steps: 48,
        stepDuration: 950,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const snakePos = step % 24;
          const pathIndex = row * 8 + (row % 2 === 0 ? column : 7 - column);
          const wavePhase = (pathIndex * 15 - step * 30) % 360;
          const wave = Math.sin((wavePhase * Math.PI) / 180);
          const baseAngle = normalizeAngle(wave * 90 + step * 8);
          return {
            hour: baseAngle,
            minute: normalizeAngle(baseAngle + 180),
            visible: true,
          };
        },
      },
      {
        name: "bloom",
        steps: 56,
        stepDuration: 800,
        getConfig: (index, step) => {
          const column = index % 8;
          const row = Math.floor(index / 8);
          const dx = column - centerColumn;
          const dy = row - centerRow;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const polarAngle = (Math.atan2(dy, dx) * 180) / Math.PI;
          const bloomPhase = (step * 15 - distance * 35) % 360;
          const bloom = (Math.sin((bloomPhase * Math.PI) / 180) + 1) / 2;
          const petalAngle = normalizeAngle(polarAngle + step * 4);
          const opening = bloom * 120;
          return {
            hour: normalizeAngle(petalAngle - opening / 2),
            minute: normalizeAngle(petalAngle + opening / 2),
            visible: true,
          };
        },
      },
    ];
  }

  getTimePositions(digits) {
    const positions = [];

    for (let index = 0; index < 24; index++) {
      const row = Math.floor(index / 8); // 3 rows
      const column = index % 8; // 8 columns

      const digitIndex = Math.floor(column / 2);
      const digitRow = row;
      const digitColumn = column % 2;
      const pattern = DIGIT_PATTERNS[digits[digitIndex]] || DIGIT_PATTERNS[0];
      const orientationKey = pattern[digitRow * 2 + digitColumn] || "BLANK";
      const orientation = ORIENTATIONS[orientationKey] || ORIENTATIONS.BLANK;
      positions.push(orientation);
    }

    return positions;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new ClockClock24("clockclock");
});
