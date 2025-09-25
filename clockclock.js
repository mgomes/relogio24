const ORIENTATIONS = {
    BLANK: { hour: 0, minute: 0, visible: false },
    VERTICAL: { hour: 0, minute: 180, visible: true },
    HORIZONTAL: { hour: 90, minute: 270, visible: true },
    CORNER_DR: { hour: 180, minute: 90, visible: true },
    CORNER_DL: { hour: 180, minute: 270, visible: true },
    CORNER_UR: { hour: 0, minute: 90, visible: true },
    CORNER_UL: { hour: 0, minute: 270, visible: true }
};

const DIGIT_PATTERNS = {
    0: ['CORNER_DR', 'CORNER_DL', 'VERTICAL', 'VERTICAL', 'CORNER_UR', 'CORNER_UL'],
    1: ['BLANK', 'VERTICAL', 'BLANK', 'VERTICAL', 'BLANK', 'VERTICAL'],
    2: ['HORIZONTAL', 'CORNER_UR', 'CORNER_UL', 'CORNER_DR', 'CORNER_DL', 'HORIZONTAL'],
    3: ['HORIZONTAL', 'CORNER_DL', 'HORIZONTAL', 'VERTICAL', 'HORIZONTAL', 'CORNER_UL'],
    4: ['VERTICAL', 'VERTICAL', 'CORNER_UR', 'HORIZONTAL', 'BLANK', 'VERTICAL'],
    5: ['CORNER_DR', 'HORIZONTAL', 'CORNER_UR', 'CORNER_DL', 'HORIZONTAL', 'CORNER_UL'],
    6: ['CORNER_DR', 'HORIZONTAL', 'VERTICAL', 'CORNER_DL', 'CORNER_UR', 'CORNER_UL'],
    7: ['HORIZONTAL', 'CORNER_DL', 'BLANK', 'VERTICAL', 'BLANK', 'VERTICAL'],
    8: ['CORNER_DR', 'CORNER_DL', 'CORNER_UR', 'CORNER_UL', 'CORNER_UR', 'CORNER_UL'],
    9: ['CORNER_DR', 'CORNER_DL', 'CORNER_UR', 'CORNER_UL', 'HORIZONTAL', 'CORNER_UL']
};

class ClockClock24 {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.clocks = [];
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
        this.update();
        setInterval(() => this.update(), 1000);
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
            setPosition(config) {
                const { hour, minute, visible } = config;
                this.hourHand.style.transform = `rotate(${hour}deg)`;
                this.minuteHand.style.transform = `rotate(${minute}deg)`;
                const opacity = visible ? 1 : 0;
                this.hourHand.style.opacity = opacity;
                this.minuteHand.style.opacity = opacity;
            }
        };
    }

    update() {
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
