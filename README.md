<div align="center">

# FiO₂ Studio

**A sensor lab in the browser for EZVent's ultrasonic oxygen and flow sensor.**

[![Open the studio](https://img.shields.io/badge/open%20the%20studio-alithegoat9.github.io%2FFiO2--Studio-6cc6ff?style=for-the-badge)](https://alithegoat9.github.io/FiO2-Studio/)

[![Deploy](https://github.com/AliTheGoat9/FiO2-Studio/actions/workflows/deploy.yml/badge.svg)](https://github.com/AliTheGoat9/FiO2-Studio/actions/workflows/deploy.yml)
![Tests](https://img.shields.io/badge/physics%20tests-73%20passing-3ddc97)
![Stack](https://img.shields.io/badge/React%2019-TypeScript-3178c6)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

<img src="docs/screenshots/lab.png" alt="The Lab page of FiO2 Studio: settings, 3D flow chamber, received waveforms and live error readouts" width="900">

</div>

---

Oxygen is heavier than air, so sound travels more slowly through oxygen-rich gas. EZVent times ultrasonic pulses across a 100 mm tube in both directions:
- the **sum** of the two transit times gives the speed of sound, and from it the oxygen fraction (FiO₂);
- the **difference** gives the flow.

FiO₂ Studio simulates that sensor end to end, from the gas mixture to the number the firmware reports. Every design choice is a slider, and every error source is a switch. It is our **Milestone 3 Sensor Lab Studio** for the Sensor Technology course.

**→ [Open the studio](https://alithegoat9.github.io/FiO2-Studio/)**. It runs in any modern browser, on a laptop or a phone, with nothing to install. Every view keeps its design in the link, so you can send anyone exactly what you are looking at.

## What it found

| | Milestone 2 prototype | Clinical design | Recommended build |
|---|---|---|---|
| FiO₂ error (RSS) | **±2.19 pp** | **±0.35 pp** | **±1.43 pp** |
| Prototype target ±5 pp | meets | meets | meets |
| Clinical target ±2 pp | misses by 0.19 | meets | meets |
| Cost | 810 EGP | — | **618 EGP** |

- **Temperature, not timing, sets the accuracy.**
  - Thermistor lag alone is 71 % of the Milestone 2 error variance.
  - Cross-correlation timing contributes 0.006 pp.
- **The fix is a fast glass-bead thermistor plus software compensation**: lag, tube length, humidity, argon and k(Re). The acoustic hardware stays the same.
- **A cheap threshold detector can jump a whole cycle (25.8 µs).** That reads as +60 pp of FiO₂. Cross-correlation is immune.
- **Concentrator oxygen reads up to 8.9 pp high** unless the firmware knows about the argon.
- **A learned lag correction beats the physics one at familiar flows but loses at new ones**, unless it is given the physics.

The full write-up, with 31 figures, the parameter ranges and the discussion, is in **[docs/M3-report.md](docs/M3-report.md)**, also as a **[PDF](docs/M3-report.pdf)** (LaTeX source in [docs/latex/](docs/latex/)).

## Inside the studio

| | |
|---|---|
| <img src="docs/screenshots/landing.png" alt="Landing page with the oxygen race" width="440"><br>**Landing.** Raise the oxygen and watch the pulse fall behind. | <img src="docs/screenshots/signal.png" alt="Signal page" width="440"><br>**Signal.** The received burst, the correlation peak, and a forced cycle-skip. |
| <img src="docs/screenshots/sweeps.png" alt="Sweeps page" width="440"><br>**Sweeps.** 1-D sweeps, 2-D maps and a tornado chart of any parameter against any output. | <img src="docs/screenshots/error-budget.png" alt="Error budget page" width="440"><br>**Error budget.** RSS waterfall, design comparison and a 20 000-reading Monte Carlo. |
| <img src="docs/screenshots/build.png" alt="Build page" width="440"><br>**Build.** 1,728 combinations of real parts with Egyptian prices, a trade-off map and a recommendation. | <img src="docs/screenshots/breath.png" alt="Breath page" width="440"><br>**Breath.** Ventilator breaths in real time, with thermistor lag and an FiO₂ step. |
| <img src="docs/screenshots/compare.png" alt="Compare page" width="440"><br>**Compare.** Two designs side by side, across the whole operating range. | <img src="docs/screenshots/ml.png" alt="ML page" width="440"><br>**ML corner.** A learned lag correction tested on flows it has never seen. |
| <img src="docs/screenshots/theory.png" alt="Theory page" width="440"><br>**Theory.** Equations with live values, a benchmark against commercial sensors, and local parts. | <img src="docs/screenshots/present.png" alt="Presentation mode" width="440"><br>**Present.** Eight scenes for the class demo; arrow keys to move. |

Every chart has **Capture for report**. It exports a light-theme PNG whose caption states the swept variable, its range and every fixed setting, and a **CSV** of the data sits next to it. A guided **tour** (top bar) walks through the main pages in a minute.

## How it works

```
gas mixture ──► speed of sound ──► transit times ──► timing method ──► c, v
     ▲                                  ▲                               │
 FiO₂, Ar, H₂O                   L, bore, flow profile                   ▼
                                                  thermistor (lag, offset, self-heating)
                                                                         │
                                                       inversion ──► FiO₂ and flow read
```

- **One measurement chain.** [`app/src/physics/sensor.ts`](app/src/physics/sensor.ts) runs the chain from the true gas to the reported reading. Every error source is a switch on it, so the error budget, the sweeps, the Monte Carlo, the breath simulator and the parts configurator always agree.
- **Tests.** 73 Vitest tests pin the physics: speed of sound in air and O₂, an exact inversion round trip, Monte Carlo against analytic, Pareto-front dominance, cycle-skip size, breath tidal volume, and more.
- **Assumptions.** These are listed in [docs/model-notes.md](docs/model-notes.md) and on the Theory page.
- **Performance.** Heavy jobs run in a Web Worker, so the sliders never stutter: sweeps, the Monte Carlo, the build scan and ML training.

## Run it locally

You need Node.js 20 or newer.

```bash
cd app
npm install
npm run dev      # http://localhost:5173
npm test         # physics tests
npm run build    # static site in app/dist
```

Every push to `main` runs the tests, builds the site and publishes it to GitHub Pages ([workflow](.github/workflows/deploy.yml)).

## Project layout

```
app/                    the studio (Vite + React 19 + TypeScript)
  src/physics/          gas, transit time, thermistor, signal, error budget, sweeps, parts, breath, ML; with tests
  src/pages/            Lab, Signal, Sweeps, Error budget, Build, Breath, Compare, ML, Present, Theory
  src/three/            3D flow chamber (React Three Fiber)
  src/workers/          background computation
docs/
  M3-report.md          Milestone 3 results and discussion
  figures/              report figures (PNG + CSV)
  screenshots/          interface screenshots
  model-notes.md        model assumptions and findings
  datasheet-library.md  every datasheet used, with its source
```

**Built with** React, TypeScript, Tailwind CSS, Zustand, ECharts, uPlot, React Three Fiber, KaTeX, Comlink and Vitest.

## License

[MIT](LICENSE). Datasheets belong to their manufacturers and are not included. [docs/datasheet-library.md](docs/datasheet-library.md) links to each one.
