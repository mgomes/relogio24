# Relógio 24

Relógio 24 is a browser-based homage to the kinetic "ClockClock" installation. Twenty-four minimalist analog faces (an 8×3 grid) cooperate to render the current digital time and then slip into looping generative animations.

## Quick Start

- Open `index.html` in any modern desktop browser, or run `python -m http.server` and visit `http://localhost:8000` to serve it locally.
- The layout is responsive; a laptop or larger display best preserves the grid proportions.

## Interaction

- The clock shows the current time for roughly 10 seconds, then plays a curated animation sequence for about 25 seconds before returning to the time.
- Press the Right Arrow key to advance immediately to the next animation in the rotation; the name of the newly triggered pattern flashes briefly so you know which one is on deck.

## Customizing

- Durations such as `displayDuration`, `animationDuration`, and per-step timing live near the top of `clockclock.js`.
- Add or tweak animation behaviors by extending the `createAnimationPatterns()` factory—each pattern describes how the 24 faces move over time.
- Digit shapes are defined in `DIGIT_PATTERNS`, allowing bespoke layouts or experimental glyphs.

## Project Layout

- `index.html` bootstraps the page and mounts the clock grid.
- `styles.css` styles the clocks, grid, and pattern label.
- `clockclock.js` creates the clock instances, updates the time, and orchestrates all animation states.
