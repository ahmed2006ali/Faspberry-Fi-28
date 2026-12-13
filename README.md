# PiBench — Microprocessors & Interfacing lab simulator

Lessons, a breadboard simulator and a Raspberry Pi SSH terminal for Labs 6–9
(LED blink, 7-segment, 4×4 keypad, 16×2 LCD) with wiringPi + C.

## Run locally
```
npm install
npm run dev
```

## Deploy (static site)
`npm run build` → upload `dist/`.
- **Vercel**: import the repo, framework "Vite" (vercel.json handles routes).
- **Netlify**: build `npm run build`, publish `dist` (public/_redirects handles routes).

Everything (bench wiring, files on the virtual Pi) is saved in each visitor's browser.

## What's simulated
- Pi 3 header with Physical / BCM / wiringPi numbering, power on/off, live `gpio readall`
- Breadboard connectivity, LED polarity, series resistor, shorts, 5 V-on-GPIO, output conflicts, default pulls
- Shell: ls cd mkdir nano cat rm cp mv, sudo apt, git clone WiringPi + ./build, gcc with real-style
  errors (missing `;`, undeclared, missing `-lwiringPi`, missing header), `./prog`, Ctrl+C, gpio
- C interpreter for the lab subset (arrays, 2-D arrays, functions, char*, printf, wiringPi API)
- HD44780 LCD (8-bit, latched on E falling edge), common-cathode 7-segment, matrix keypad
- 14 exam-style tasks with live checks
