# Relógio 24

Relógio 24 is a browser-based homage to the kinetic "ClockClock" installation. Twenty-four minimalist analog faces (an 8×3 grid) cooperate to render the current digital time and then slip into looping generative animations.

## Quick Start

- Open `index.html` in any modern desktop browser, or run `python -m http.server` and visit `http://localhost:8000` to serve it locally.
- The layout is responsive; a laptop or larger display best preserves the grid proportions.

## Interaction

- The clock shows the current time for roughly 10 seconds, then plays a curated animation sequence for about 25 seconds before returning to the time.
- Press the Right Arrow key to advance immediately to the next animation in the rotation. The name of the running pattern stays in the corner for as long as it plays.
- Press H to switch between 24-hour and 12-hour time. The choice is remembered.

## Customizing

- Timing lives in the `Choreographer` constructor in `clockclock.js`, in seconds: `displayDuration`, `animationDuration`, how long hands take to land on the time or join a pattern, and `speedLimit` (degrees per second) for those moves.
- Each entry in `PATTERNS` is a continuous function of time that returns the two hand angles for a clock. Add one and it joins the rotation; the engine blends in and out of it without any jump in position, speed, or acceleration.
- Digit shapes are defined in `DIGIT_PATTERNS`, allowing bespoke layouts or experimental glyphs.

## Project Layout

- `index.html` bootstraps the page and mounts the clock grid.
- `styles.css` styles the clocks, grid, and pattern label.
- `clockclock.js` holds the `Choreographer`, which plans the motion of all 48 hands with no DOM or timers, and `ClockClock24`, which draws its output each frame.
