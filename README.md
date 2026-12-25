# PiBench

**A browser-based simulator for Microprocessors & Interfacing labs.**

PiBench brings selected Raspberry Pi lab exercises into one interactive learning environment: guided lessons, a virtual breadboard, a Pi-style terminal, and a C editor with a simulated `wiringPi` API.

[**Open the live demo**](https://faspberry-fi-28.vercel.app/)

## What you can do

- Work through guided material for Microprocessors & Interfacing Labs 6–9.
- Explore a Raspberry Pi 3 GPIO header with physical, BCM, and `wiringPi` pin numbering.
- Build circuits on a virtual breadboard and inspect connection behavior, LED polarity, resistors, shorts, and GPIO conflicts.
- Use the virtual Pi terminal to create files, compile C programs, run them, and inspect realistic compiler errors.
- Write and run the lab C subset, including arrays, functions, `printf`, and supported `wiringPi` calls.
- Experiment with an LED, common-cathode 7-segment display, 4×4 keypad, and HD44780 16×2 LCD.
- Try 14 exam-style tasks with live checks and a watch-solution mode.

## How the simulator works

PiBench models the lab components and software workflow in the browser. Bench wiring and virtual Pi files are saved in each visitor’s browser, so each session has its own state.

The simulator is intended for learning the included lab concepts. It does not connect to or control a physical Raspberry Pi.

## Built with

- React 19
- TypeScript
- Vite
- CodeMirror for the editor
- xterm.js for the terminal interface
- Wokwi Elements for electronic components
- Zustand for application state

## Run locally

Requirements: Node.js and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

## Build and preview

```bash
npm run build
npm run preview
```

The production build is written to `dist/` and can be deployed as a static site.
