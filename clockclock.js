const COLS = 8;
const ROWS = 3;
const DEG = 180 / Math.PI;
const SAMPLE_STEP = 1 / 240;

const ORIENTATIONS = {
  BLANK: [45, 45],
  UP: [0, 0],
  RIGHT: [90, 90],
  DOWN: [180, 180],
  LEFT: [270, 270],
  UD: [0, 180],
  LR: [90, 270],
  UR: [0, 90],
  UL: [0, 270],
  DR: [180, 90],
  DL: [180, 270],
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

const mod360 = (angle) => ((angle % 360) + 360) % 360;

const wrapDelta = (delta) => {
  const wrapped = mod360(delta);
  return wrapped > 180 ? wrapped - 360 : wrapped;
};

const smootherstep = (x) => {
  const c = Math.min(Math.max(x, 0), 1);
  return c * c * c * (c * (c * 6 - 15) + 10);
};

// A staircase that climbs one unit per unit of x, spending `move` of each
// unit in motion and the rest holding still.
const stair = (x, move) => {
  const n = Math.floor(x);
  return n + smootherstep((x - n) / move);
};

// Angle of a hand pointing along the screen-space direction (dx, dy).
const toward = (dx, dy) => Math.atan2(dx, -dy) * DEG;

const line = (angle) => [angle, angle + 180];
const corner = (angle) => [angle, angle + 90];
const scissor = (angle, opening) => [angle - opening / 2, angle + opening / 2];

// Coefficients of the quintic that carries a hand from one full motion state
// (position, velocity, acceleration) to another in T seconds. Matching all
// three at both ends is what keeps every hand-off free of jerks.
const quinticCoeffs = (T, from, to) => {
  const dp = to.p - from.p;
  const T2 = T * T;
  return [
    from.p,
    from.v,
    from.a / 2,
    (20 * dp - (8 * to.v + 12 * from.v) * T - (3 * from.a - to.a) * T2) /
      (2 * T2 * T),
    (-30 * dp + (14 * to.v + 16 * from.v) * T + (3 * from.a - 2 * to.a) * T2) /
      (2 * T2 * T2),
    (12 * dp - 6 * (to.v + from.v) * T - (from.a - to.a) * T2) /
      (2 * T2 * T2 * T),
  ];
};

const polyPos = (c, s) =>
  c[0] + s * (c[1] + s * (c[2] + s * (c[3] + s * (c[4] + s * c[5]))));

const polyVel = (c, s) =>
  c[1] + s * (2 * c[2] + s * (3 * c[3] + s * (4 * c[4] + s * 5 * c[5])));

// Position, velocity and acceleration of any track at time t.
const stateAt = (track, t) => {
  const before = track(t - SAMPLE_STEP);
  const p = track(t);
  const after = track(t + SAMPLE_STEP);
  return {
    p,
    v: (after - before) / (2 * SAMPLE_STEP),
    a: (after - 2 * p + before) / (SAMPLE_STEP * SAMPLE_STEP),
  };
};

// Turns an angle function that is only meaningful modulo 360 into a
// continuous one, so a hand following it never snaps across a wrap.
const unwrapped = (fn) => {
  let ref = null;
  return (t) => {
    const raw = fn(t);
    ref = ref === null ? raw : ref + wrapDelta(raw - ref);
    return ref;
  };
};

// Picks how many whole turns a move should include. The target angle is only
// fixed modulo 360, so this chooses the revolution that keeps the hand slow
// and, where it is cheap to do so, moving in one direction.
const planMove = (T, from, to) => {
  const base = from.p + wrapDelta(to.p - from.p);
  const drift = from.v + to.v;
  const samples = 64;
  let best = null;
  for (let k = -2; k <= 2; k++) {
    const end = base + 360 * k;
    const c = quinticCoeffs(T, from, { p: end, v: to.v, a: to.a });
    const dir = Math.abs(drift) > 1 ? Math.sign(drift) : Math.sign(end - from.p) || 1;
    let peak = 0;
    let backward = 0;
    for (let i = 0; i <= samples; i++) {
      const v = polyVel(c, (T * i) / samples);
      peak = Math.max(peak, Math.abs(v));
      if (v * dir < 0) {
        backward += (Math.abs(v) * T) / samples;
      }
    }
    const cost = peak + 0.6 * backward;
    if (!best || cost < best.cost) {
      best = { c, cost, peak, shift: end - to.p };
    }
  }
  return best;
};

// The rate, in degrees per second cubed, at which a hand sheds whatever
// acceleration it has when it is pulled off its current track.
const RELEASE_JERK = 1500;
const RELEASE_MAX = 0.4;

// Ramps a hand's acceleration down to zero before a planned move begins.
// A move planned from a hand that is still accelerating keeps accelerating
// for a time proportional to its own length, so without this a longer move
// could never be a slower one.
const releaseOf = (state) => {
  const T = Math.min(Math.abs(state.a) / RELEASE_JERK, RELEASE_MAX);
  if (T === 0) {
    return { T, c: [state.p, state.v, 0, 0, 0, 0], end: state, peak: Math.abs(state.v) };
  }
  const end = {
    p: state.p + state.v * T + (state.a * T * T) / 3,
    v: state.v + (state.a * T) / 2,
    a: 0,
  };
  return {
    T,
    c: [state.p, state.v, state.a / 2, -state.a / (6 * T), 0, 0],
    end,
    peak: Math.max(Math.abs(state.v), Math.abs(end.v)),
  };
};

// Durations to try for a move, as multiples of the requested one, in order
// of preference. The first that keeps both hands under the speed limit wins.
const MOVE_STRETCHES = [1, 1.3, 1.7, 2.2, 0.75, 3, 4, 5.5];

const STAGGERS = [
  (clock) => clock.col / (COLS - 1),
  (clock) => 1 - clock.col / (COLS - 1),
  (clock) => clock.r / Math.hypot(3.5, 1),
  (clock) => 1 - clock.r / Math.hypot(3.5, 1),
  (clock) => (clock.col + clock.row * 1.5) / (COLS + 2),
  (clock) => 1 - (clock.col + clock.row * 1.5) / (COLS + 2),
];

const MORPH_FRAMES = [
  [0, 180],
  [45, 45],
  [0, 0],
  [90, 90],
];

// Each pattern is a continuous field: given a clock and the seconds elapsed
// since the pattern began, it returns the two hand angles in degrees
// (0 is up, clockwise positive).
const PATTERNS = [
  {
    // Rings around a drop that wanders through the grid. Crests travel out
    // from it, bending each hand pair inward as they pass.
    name: "ripple",
    pose: ({ x, y }, tau) => {
      const phi = 0.3 * tau;
      const dx = 3 * Math.sin(phi) - x;
      const dy = 0.5 * Math.tanh(3 * Math.cos(phi)) - y;
      const crest = (0.5 + 0.5 * Math.sin(1.5 * Math.hypot(dx, dy) - 1.8 * tau)) ** 3;
      return scissor(toward(dx, dy), 180 - 75 * crest);
    },
  },
  {
    // Each hand tracks one of two bodies circling through the grid.
    name: "gaze",
    pose: ({ x, y }, tau) => {
      const phi = 0.3 * tau;
      const bx = 4.1 * Math.sin(phi);
      const by = 0.5 * Math.tanh(3 * Math.cos(phi));
      return [toward(bx - x, by - y), toward(-bx - x, -by - y)];
    },
  },
  {
    // Rings around the centre twist into a spiral, straighten into a
    // starburst, then unwind the other way. The rim lags the centre.
    name: "coil",
    pose: ({ polar, r }, tau) =>
      line(polar + 90 + 90 * Math.sin(0.45 * (tau - 0.3 * r))),
  },
  {
    // Petals aimed at the centre open and close in rings.
    name: "bloom",
    pose: ({ polar, r }, tau) =>
      scissor(polar + 180, 90 - 90 * Math.cos(1.2 * tau - 0.6 * r)),
  },
  {
    // Lub-dub: two beats flare out from the centre, then rest.
    name: "heartbeat",
    pose: ({ polar, r }, tau) => {
      const phase = (2 * Math.PI * (tau - 0.12 * r)) / 3;
      const beat = (offset) => Math.exp(3.5 * (Math.cos(phase - offset) - 1));
      return scissor(polar + 180, 60 * (beat(0) + 0.7 * beat(1.6)));
    },
  },
  {
    // Quarter turns toppling along the diagonal.
    name: "domino",
    pose: ({ col, row }, tau) =>
      corner(90 * stair(tau / 2.6 - (col + row) * 0.09, 0.55)),
  },
  {
    // Upright blades all lean the same way, bending further as each gust
    // crosses the grid, with a faint flutter on top.
    name: "wind",
    pose: ({ x, y }, tau) => {
      const gust = 0.5 + 0.5 * Math.sin(0.45 * x - tau + 0.25 * y);
      return line(8 + 38 * gust + 6 * Math.sin(1.9 * tau - 1.3 * x));
    },
  },
  {
    // Mirrored left to right and top to bottom.
    name: "kaleidoscope",
    pose: ({ x, y }, tau) => {
      const u = Math.abs(x);
      const v = Math.abs(y);
      let hour = 28 * tau + 35 * u + 50 * Math.sin(0.6 * tau - 0.7 * u + v);
      let minute = hour + 90 + 60 * Math.sin(0.4 * tau + 0.5 * u);
      if (y === 0) {
        minute = 180 - hour;
      } else if (y > 0) {
        hour = 180 - hour;
        minute = 180 - minute;
      }
      return x < 0 ? [-hour, -minute] : [hour, minute];
    },
  },
  {
    // A slanted front sweeps back and forth, turning every hand it passes.
    name: "sweep",
    pose: ({ x, y }, tau) => {
      const front = 4.6 * Math.sin(0.38 * tau);
      return line(180 + 90 * Math.tanh(x - front + 0.35 * y));
    },
  },
  {
    // Every clock in unison.
    name: "morph",
    pose: (_clock, tau) => {
      const x = tau / 3.2;
      const n = Math.floor(x);
      const e = smootherstep((x - n) / 0.7);
      const count = MORPH_FRAMES.length;
      const a = MORPH_FRAMES[((n % count) + count) % count];
      const b = MORPH_FRAMES[(((n + 1) % count) + count) % count];
      return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
    },
  },
  {
    // A pinwheel turning as one piece while its arms flex open and shut in
    // ripples that travel out from the centre.
    name: "galaxy",
    pose: ({ polar, r }, tau) =>
      scissor(polar + 24 * tau, 90 + 50 * Math.sin(0.7 * tau - 0.9 * r)),
  },
];

/**
 * Plans the motion of all 48 hands. It owns no DOM and no timers: feed it
 * elapsed time through update() and read the hand angles back, which is the
 * same contract a motor controller would need.
 */
class Choreographer {
  constructor({ getDate = () => new Date(), random = Math.random } = {}) {
    this.getDate = getDate;
    this.random = random;
    this.displayDuration = 10;
    this.animationDuration = 25;
    this.landDuration = 2.8;
    this.landSpread = 1.6;
    this.joinDuration = 2.6;
    this.joinSpread = 1.4;
    this.tickDuration = 1.8;
    this.tickSpread = 0.5;
    this.speedLimit = 165;
    this.hour12 = false;
    this.patterns = PATTERNS;
    this.patternQueue = [];
    this.previousPatternIndex = -1;
    this.currentPattern = null;
    this.mode = "display";
    this.t = 0;
    this.phaseEnd = 0;
    this.shownDigits = "";
    this.angles = new Float64Array(COLS * ROWS * 2);
    this.clocks = [];
    for (let index = 0; index < COLS * ROWS; index++) {
      const col = index % COLS;
      const row = Math.floor(index / COLS);
      const x = col - (COLS - 1) / 2;
      const y = row - (ROWS - 1) / 2;
      this.clocks.push({
        col,
        row,
        x,
        y,
        r: Math.hypot(x, y),
        polar: toward(x, y),
        tracks: [() => 0, () => 0],
        pending: null,
      });
    }
    this.startDisplay();
  }

  /** Advances time by dt seconds and returns the 48 hand angles in degrees. */
  update(dt) {
    this.t += dt;
    if (this.t >= this.phaseEnd) {
      if (this.mode === "display") {
        this.startAnimation();
      } else {
        this.startDisplay();
      }
    }
    if (this.mode === "display") {
      this.syncTime();
    }
    this.clocks.forEach((clock, index) => {
      const { pending } = clock;
      if (pending && this.t >= pending.at) {
        clock.pending = null;
        clock.tracks = pending.plan(
          clock.tracks.map((track) => stateAt(track, pending.at)),
        );
      }
      this.angles[index * 2] = clock.tracks[0](this.t);
      this.angles[index * 2 + 1] = clock.tracks[1](this.t);
    });
    return this.angles;
  }

  /** Resolves every clock onto the current time, then holds it there. */
  startDisplay() {
    this.mode = "display";
    this.currentPattern = null;
    const digits = this.readDigits();
    this.shownDigits = digits.join("");
    const stagger = this.pickStagger();
    this.clocks.forEach((clock) => {
      this.land(
        clock,
        digits,
        this.t + stagger(clock) * this.landSpread,
        this.landDuration,
      );
    });
    this.phaseEnd =
      this.t + this.landSpread + this.landDuration + this.displayDuration;
  }

  /** Releases the clocks into a pattern; picks the next one if none is given. */
  startAnimation(pattern = this.choosePattern()) {
    this.mode = "animation";
    this.currentPattern = pattern;
    const origin = this.t;
    const stagger = this.pickStagger();
    this.clocks.forEach((clock) => {
      const fields = [0, 1].map((hand) =>
        unwrapped((t) => pattern.pose(clock, t - origin)[hand]),
      );
      this.depart(
        clock,
        this.t + stagger(clock) * this.joinSpread,
        this.joinDuration,
        (arrive) =>
          fields.map((field) => ({
            state: stateAt(field, arrive),
            after: (shift) => (t) => field(t) + shift,
          })),
      );
    });
    this.phaseEnd = this.t + this.animationDuration;
    return pattern;
  }

  syncTime() {
    const digits = this.readDigits();
    const key = digits.join("");
    if (key === this.shownDigits) {
      return;
    }
    const previous = this.shownDigits;
    this.shownDigits = key;
    this.clocks.forEach((clock) => {
      const slot = Math.floor(clock.col / 2);
      if (previous[slot] === key[slot]) {
        return;
      }
      const delay = (clock.row / (ROWS - 1)) * this.tickSpread;
      this.land(clock, digits, this.t + delay, this.tickDuration);
    });
  }

  land(clock, digits, at, duration) {
    const pose = this.digitPose(clock, digits);
    this.depart(clock, at, duration, () =>
      pose.map((angle) => ({
        state: { p: angle, v: 0, a: 0 },
        after: (shift) => () => angle + shift,
      })),
    );
  }

  // Schedules a clock to leave whatever it is doing at time `at` and arrive
  // at its two destinations about `duration` seconds later. The hands look
  // alike, so each takes whichever destination gives the calmer pair of
  // moves, and a move that would break the speed limit is given more time.
  depart(clock, at, duration, destinations) {
    clock.pending = {
      at,
      plan: (states) => {
        const releases = states.map(releaseOf);
        let best = null;
        for (const stretch of MOVE_STRETCHES) {
          const arrive = at + duration * stretch;
          const dests = destinations(arrive);
          for (const order of [
            [0, 1],
            [1, 0],
          ]) {
            const moves = order.map((dest, hand) =>
              planMove(
                arrive - at - releases[hand].T,
                releases[hand].end,
                dests[dest].state,
              ),
            );
            const option = {
              arrive,
              dests,
              order,
              moves,
              cost: moves[0].cost + moves[1].cost,
              peak: Math.max(
                moves[0].peak,
                moves[1].peak,
                releases[0].peak,
                releases[1].peak,
              ),
            };
            const calm = option.peak <= this.speedLimit;
            if (
              !best ||
              (calm ? option.cost < best.cost || !best.calm : !best.calm && option.peak < best.peak)
            ) {
              best = { ...option, calm };
            }
          }
          if (best.calm) {
            break;
          }
        }
        const { arrive, dests, order, moves } = best;
        return order.map((dest, hand) => {
          const { c, shift } = moves[hand];
          const release = releases[hand];
          const moveStart = at + release.T;
          const after = dests[dest].after(shift);
          return (t) => {
            if (t < moveStart) {
              return polyPos(release.c, t - at);
            }
            return t < arrive ? polyPos(c, t - moveStart) : after(t);
          };
        });
      },
    };
  }

  readDigits() {
    const now = this.getDate();
    const hours = this.hour12 ? now.getHours() % 12 || 12 : now.getHours();
    const minutes = now.getMinutes();
    return [
      Math.floor(hours / 10),
      hours % 10,
      Math.floor(minutes / 10),
      minutes % 10,
    ];
  }

  digitPose(clock, digits) {
    const pattern = DIGIT_PATTERNS[digits[Math.floor(clock.col / 2)]];
    return ORIENTATIONS[pattern[clock.row * 2 + (clock.col % 2)]];
  }

  pickStagger() {
    return STAGGERS[Math.floor(this.random() * STAGGERS.length)];
  }

  choosePattern() {
    if (!this.patternQueue.length) {
      this.patternQueue = this.shuffleIndices(this.patterns.length);
    }
    let idx = this.patternQueue.shift();
    if (this.patterns.length > 1 && idx === this.previousPatternIndex) {
      this.patternQueue.push(idx);
      idx = this.patternQueue.shift();
    }
    this.previousPatternIndex = idx;
    return this.patterns[idx];
  }

  shuffleIndices(length) {
    const indices = Array.from({ length }, (_v, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    return indices;
  }
}

class ClockClock24 {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.choreographer = new Choreographer();
    this.choreographer.hour12 = this.readSetting("hour12") === "true";
    this.hands = [];
    this.drawn = [];
    this.lastFrame = null;
    this.labelEl = null;
    this.labelText = "";
    this.notice = "";
    this.noticeTimeout = null;
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.frame = this.frame.bind(this);
    this.init();
  }

  init() {
    if (!this.container) {
      return;
    }

    document.addEventListener("keydown", this.handleKeyDown);
    this.labelEl = document.createElement("div");
    this.labelEl.className = "pattern-label";

    for (let i = 0; i < COLS * ROWS; i++) {
      this.container.appendChild(this.createClock());
    }
    this.container.appendChild(this.labelEl);
    requestAnimationFrame(this.frame);
  }

  createClock() {
    const clockEl = document.createElement("div");
    clockEl.className = "clock";

    const face = document.createElement("div");
    face.className = "clock-face";

    const hands = document.createElement("div");
    hands.className = "hands";

    for (const name of ["hour-hand", "minute-hand"]) {
      const hand = document.createElement("div");
      hand.className = `hand ${name}`;
      hands.appendChild(hand);
      this.hands.push(hand);
    }

    face.appendChild(hands);
    clockEl.appendChild(face);
    return clockEl;
  }

  frame(now) {
    // Capping the step means a backgrounded tab resumes where it left off
    // instead of leaping ahead.
    const dt = this.lastFrame === null ? 0 : Math.min((now - this.lastFrame) / 1000, 0.1);
    this.lastFrame = now;
    const angles = this.choreographer.update(dt);
    this.hands.forEach((hand, index) => {
      const angle = Math.round(angles[index] * 100) / 100;
      if (angle !== this.drawn[index]) {
        this.drawn[index] = angle;
        hand.style.transform = `rotate(${angle}deg)`;
      }
    });
    this.updateLabel();
    requestAnimationFrame(this.frame);
  }

  // Names the running pattern for as long as it plays, unless a short
  // notice has taken the label over.
  updateLabel() {
    const text = this.notice || (this.choreographer.currentPattern?.name ?? "");
    if (text === this.labelText) {
      return;
    }
    this.labelText = text;
    if (text) {
      this.labelEl.textContent = text;
    }
    this.labelEl.classList.toggle("visible", Boolean(text));
  }

  showNotice(text, duration = 2000) {
    this.notice = text;
    clearTimeout(this.noticeTimeout);
    this.noticeTimeout = setTimeout(() => {
      this.notice = "";
    }, duration);
  }

  // Storage can be unavailable, for instance on a file:// page with
  // cookies blocked; the setting then simply does not persist.
  readSetting(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  writeSetting(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      return;
    }
  }

  handleKeyDown(event) {
    const tag = event.target?.tagName;
    if (tag && ["INPUT", "TEXTAREA", "SELECT"].includes(tag)) {
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      this.choreographer.startAnimation();
    } else if (event.key === "h" || event.key === "H") {
      const hour12 = !this.choreographer.hour12;
      this.choreographer.hour12 = hour12;
      this.writeSetting("hour12", String(hour12));
      this.showNotice(hour12 ? "12 hour" : "24 hour");
    }
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    new ClockClock24("clockclock");
  });
}

if (typeof module !== "undefined") {
  module.exports = { Choreographer, PATTERNS, DIGIT_PATTERNS, ORIENTATIONS };
}
