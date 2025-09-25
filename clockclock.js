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
    DL: { hour: 180, minute: 270, visible: true }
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
    0: ['DR', 'DL', 'UD', 'UD', 'UR', 'UL'],
    1: ['BLANK', 'DOWN', 'BLANK', 'UD', 'BLANK', 'UP'],
    2: ['RIGHT', 'DL', 'DR', 'UL', 'UR', 'LEFT'],
    3: ['RIGHT', 'DL', 'RIGHT', 'UL', 'RIGHT', 'UL'],
    4: ['DOWN', 'DOWN', 'UR', 'UD', 'BLANK', 'UP'],
    5: ['DR', 'LEFT', 'UR', 'DL', 'RIGHT', 'UL'],
    6: ['DR', 'DL', 'UR', 'UD', 'RIGHT', 'UL'],
    7: ['RIGHT', 'DL', 'BLANK', 'UD', 'BLANK', 'UP'],
    8: ['DR', 'DL', 'UR', 'UL', 'UR', 'UL'],
    9: ['DR', 'DL', 'UR', 'UD', 'RIGHT', 'UL']
};

class ClockClock24 {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.clocks = [];
        this.mode = 'display';
        this.displayDuration = 20000;
        this.animationDuration = 40000;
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
        this.init();
    }

    init() {
        if (!this.container) {
            return;
        }

        for (let i = 0; i < 24; i++) {
            const clock = this.createClock();
            this.container.appendChild(clock.element);
            this.clocks.push(clock);
        }
        this.startDisplayPhase();
    }

    createClock() {
        const clockEl = document.createElement('div');
        clockEl.className = 'clock';

        const face = document.createElement('div');
        face.className = 'clock-face';

        const hourHand = document.createElement('div');
        hourHand.className = 'hand hour-hand';

        const minuteHand = document.createElement('div');
        minuteHand.className = 'hand minute-hand';

        const center = document.createElement('div');
        center.className = 'clock-center';

        face.appendChild(hourHand);
        face.appendChild(minuteHand);
        face.appendChild(center);
        clockEl.appendChild(face);

        return {
            element: clockEl,
            hourHand,
            minuteHand,
            state: { hour: 0, minute: 0, visible: true },
            setPosition(config) {
                const { hour, minute, visible } = config;
                const hourValue = normalizeAngle(hour ?? 0);
                const minuteValue = normalizeAngle(minute ?? 0);
                this.hourHand.style.transform = `rotate(${hourValue}deg)`;
                this.minuteHand.style.transform = `rotate(${minuteValue}deg)`;
                const opacity = visible ? 1 : 0;
                this.hourHand.style.opacity = opacity;
                this.minuteHand.style.opacity = opacity;
                this.state = { hour: hourValue, minute: minuteValue, visible: opacity > 0.001 };
            }
        };
    }

    updateTime() {
        if (this.mode !== 'display') {
            return;
        }
        const now = new Date();
        const hours = now.getHours();
        const minutes = now.getMinutes();

        const digits = [
            Math.floor(hours / 10),
            hours % 10,
            Math.floor(minutes / 10),
            minutes % 10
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
            now.getMinutes() % 10
        ];
        const targetPositions = this.getTimePositions(digits);
        this.mode = 'transition';
        this.transitionToPositions(targetPositions, 1000, () => {
            this.mode = 'display';
            this.updateTime();
            this.displayInterval = setInterval(() => this.updateTime(), 1000);
            this.phaseTimeout = setTimeout(() => this.startAnimationPhase(), this.displayDuration);
        });
    }

    startAnimationPhase() {
        this.clearTimers();
        this.mode = 'animation';
        this.animationStep = 0;
        this.currentPattern = this.chooseAnimationPattern();
        if (!this.currentPattern) {
            this.startDisplayPhase();
            return;
        }
        this.animationStepDuration = this.currentPattern.stepDuration;
        this.runAnimationStep();
        this.animationInterval = setInterval(() => this.runAnimationStep(), this.animationStepDuration);
        this.phaseTimeout = setTimeout(() => this.startDisplayPhase(), this.animationDuration);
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
    }

    runAnimationStep() {
        if (!this.currentPattern) {
            return;
        }
        const stepIndex = this.animationStep % this.currentPattern.steps;
        this.clocks.forEach((clock, index) => {
            const config = this.resolveAnimationConfig(this.currentPattern.getConfig(index, stepIndex));
            clock.setPosition(config);
        });
        this.animationStep += 1;
    }

    transitionToPositions(targetPositions, durationMs = 5000, onComplete) {
        if (!this.clocks.length) {
            if (typeof onComplete === 'function') {
                onComplete();
            }
            return;
        }

        if (this.transitionRaf) {
            cancelAnimationFrame(this.transitionRaf);
            this.transitionRaf = null;
        }
        this.transitionOnComplete = onComplete;

        const startStates = this.clocks.map((clock) => clock.state || { hour: 0, minute: 0, visible: true });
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
                if (typeof done === 'function') {
                    done();
                }
            }
        };

        this.transitionRaf = requestAnimationFrame(animate);
    }

    resolveAnimationConfig(config) {
        if (typeof config === 'string') {
            return ORIENTATIONS[config] || ORIENTATIONS.BLANK;
        }
        if (config && typeof config === 'object') {
            return {
                hour: config.hour ?? 0,
                minute: config.minute ?? 0,
                visible: config.visible ?? true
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
        if (this.animationPatterns.length > 1 && idx === this.previousPatternIndex) {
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
        if (clamped < 0.4) {
            return Math.pow(clamped / 0.4, 0.65) * 0.55;
        }
        const remaining = (1 - clamped) / 0.6;
        return 0.55 + (1 - Math.pow(Math.max(remaining, 0), 1.8)) * 0.45;
    }

    createAnimationPatterns() {
        const centerColumn = 3.5;
        const centerRow = 1.0;
        const clonePose = (pose) => ({ hour: pose.hour, minute: pose.minute, visible: pose.visible });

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
                    visible: true
                });
            }
        };

        pushHold(udPose, 4);
        pushInterpolated(udPose, diagPose, 8);
        pushHold(diagPose, 6);
        pushInterpolated(diagPose, upPose, 6);
        pushHold(upPose, 6);
        pushInterpolated(upPose, horizontalPose, 6);
        pushHold(horizontalPose, 6);
        pushInterpolated(horizontalPose, udPose, 6);

        return [
            {
                name: 'morph',
                steps: morphFrames.length,
                stepDuration: 1200,
                getConfig: (_index, step) => morphFrames[step % morphFrames.length]
            },
            {
                name: 'spiral',
                steps: 48,
                stepDuration: 1600,
                getConfig: (index, step) => {
                    const column = index % 8;
                    const row = Math.floor(index / 8);
                    const dx = column - centerColumn;
                    const dy = row - centerRow;
                    const angleDeg = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
                    const radius = Math.sqrt(dx * dx + dy * dy);
                    const rotation = (step * 20 + radius * 12) % 360;
                    const base = (rotation + angleDeg) % 360;
                    return { hour: base, minute: (base + 90) % 360, visible: true };
                }
            },
            {
                name: 'ripple',
                steps: 32,
                stepDuration: 1800,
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
                        visible: true
                    };
                }
            },
            {
                name: 'fan',
                steps: 72,
                stepDuration: 1700,
                getConfig: (index, step) => {
                    const column = index % 8;
                    const row = Math.floor(index / 8);
                    const dx = column - centerColumn;
                    const dy = row - centerRow;
                    const polarDeg = Math.atan2(dy, dx) * 180 / Math.PI;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    const sweep = distance * 22;
                    const angle = normalizeAngle(step * 8 + polarDeg + sweep);
                    return {
                        hour: angle,
                        minute: angle,
                        visible: true
                    };
                }
            },
            {
                name: 'petal',
                steps: 48,
                stepDuration: 1600,
                getConfig: (index, step) => {
                    const column = index % 8;
                    const row = Math.floor(index / 8);
                    const dx = column - centerColumn;
                    const dy = row - centerRow;
                    const baseAngle = normalizeAngle(Math.atan2(dy, dx) * 180 / Math.PI);
                    const radial = Math.sqrt(dx * dx + dy * dy);
                    const pulse = Math.sin(((step * 12 + radial * 25) * Math.PI) / 180);
                    const petalAngle = normalizeAngle(baseAngle + pulse * 35);
                    return {
                        hour: petalAngle,
                        minute: normalizeAngle(petalAngle + 90),
                        visible: true
                    };
                }
            },
            {
                name: 'corners',
                steps: 16,
                stepDuration: 1400,
                getConfig: (index, step) => {
                    const sequence = ['UR', 'DR', 'DL', 'UL'];
                    const offset = index % sequence.length;
                    const token = sequence[(step + offset) % sequence.length];
                    return token;
                }
            },
            {
                name: 'scan',
                steps: 32,
                stepDuration: 1300,
                getConfig: (index, step) => {
                    const column = index % 8;
                    const activeColumn = step % 8;
                    if (column === activeColumn || column === (activeColumn + 1) % 8) {
                        return 'UD';
                    }
                    return 'LR';
                }
            }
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
            const orientationKey = pattern[digitRow * 2 + digitColumn] || 'BLANK';
            const orientation = ORIENTATIONS[orientationKey] || ORIENTATIONS.BLANK;
            positions.push(orientation);
        }

        return positions;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new ClockClock24('clockclock');
});
