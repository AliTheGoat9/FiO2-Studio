# FiO2 Studio — Build Plan

Deadline: Milestone 3, **3 Dec 2026, night**. Written 2 Dec 2026.
Companion docs: [brainstorm.md](brainstorm.md) (ideas, decisions), [datasheet-library.md](datasheet-library.md) (parts and figures).

The rule for the whole build: **the physics core is the source of truth.** Every page, chart and 3D scene reads from the same tested TypeScript functions, so every number on screen can be traced to an equation and a datasheet.

---

## 1. Milestone 3 deliverables → what produces them

| M3 asks for | Produced by |
|---|---|
| Your own Sensor Lab Studio (vary parameters, see performance) | Lab page + Sweep Studio + Error budget + Signal page |
| Screenshots: interface, adjustable parameters, plots for different settings | **Capture for report** button (light theme PNG with auto caption) |
| Parameter exploration: sweeps with variables and ranges stated | Sweep Studio 1-D, 2-D, tornado; CSV export; ranges printed in each caption |
| Results and discussion: trade-offs, justification of chosen parameters | Trade-off Map (cost vs accuracy), error budget waterfall, tornado chart |

Reserve **3 hours on 3 Dec evening** for capturing figures and writing the report section. That time is not negotiable; features get cut before it does.

---

## 2. Stack (versions pinned at scaffold, all from npm)

| Concern | Choice | Why |
|---|---|---|
| Build | Vite + React 18 + TypeScript (strict) | fast dev loop, static output |
| 3D | three + @react-three/fiber + @react-three/drei + @react-three/postprocessing | declarative scene, bloom for wavefronts |
| Shaders | custom GLSL (wavefront rings, gas particles) | the signature moment |
| Motion | GSAP + @gsap/react (useGSAP); ScrollTrigger and Lenis on landing only | timelines, cleanup-safe in React |
| State | Zustand (one store, URL-synced) | tiny, works outside React (worker, 3D loop) |
| Live plots | uPlot | 60 fps waveforms |
| Analysis plots | ECharts (SVG renderer for crisp PNG export) | sweeps, heatmaps, waterfall, scatter |
| Maths text | KaTeX | "Why?" panels with live numbers |
| UI | Tailwind + shadcn/ui (slider, tabs, tooltip, dialog, select) | accessible primitives |
| Heavy compute | Web Worker (Comlink) | Monte Carlo and sweeps never freeze the UI |
| Tests | Vitest | physics verified against hand calculations |
| Export | html-to-image + a small CSV writer | PNG figures, CSV data |
| Deploy | GitHub Pages (hash routing) or Vercel | free, static, shareable link |

---

## 3. Folder structure

```
FiO2-Studio/
  docs/                    brainstorm, datasheet library, this plan
  datasheets/              31 PDFs (+ egypt-local/)
  app/
    index.html
    src/
      physics/             pure TS, no React — the source of truth
        constants.ts       R, gas data (M, γ for O2, N2, Ar, H2O)
        gas.ts             mixture M and γ, speed of sound c(T, x)
        tof.ts             transit times, c and v inversion, flow profile k(Re)
        invert.ts          FiO2 from c and T (binary + argon bias)
        thermistor.ts      Steinhart–Hart, τ(flow), self-heating, lag compensation
        signal.ts          burst (f, Q), noise, ADC sampling, cross-correlation, cycle-skip
        errors.ts          analytic error budget + Monte Carlo
        sweep.ts           1-D, 2-D, tornado
        parts.ts           parts library types, build enumeration, Pareto front
        breath.ts          ventilator breath waveforms (extra)
        *.test.ts          Vitest
      data/
        parts.json         every part: price EGP, availability, datasheet path, model params
        presets.json       M2 design, Clinical target, Egypt low-cost
      workers/
        compute.worker.ts  Monte Carlo, sweeps, build enumeration
      state/
        store.ts           Zustand store + URL sync + undo history
      design/
        tokens.css         colours, type, spacing, motion (ICU monitor direction)
      three/
        Chamber.tsx        glass tube, transducers, thermistor (procedural)
        Wavefronts.tsx     GLSL rings travelling at c ± v
        GasParticles.tsx   instanced O2/N2/Ar molecules
        ExplodedBoard.tsx  PCB with swappable parts (configurator)
      components/
        ParamSlider.tsx    unit, range, M2 tick, tooltip, validity warning
        Readout.tsx        tweened numbers, pass/fail badge
        CaptureButton.tsx  report-mode PNG + caption + CSV
        WhyPanel.tsx       KaTeX equation with live values
        Tour.tsx           4-step coach marks
        charts/            uPlot and ECharts wrappers
      pages/
        Landing.tsx  Lab.tsx  Signal.tsx  Sweep.tsx  Budget.tsx
        Configure.tsx  Breath.tsx  Compare.tsx  ML.tsx  Theory.tsx  Present.tsx
      App.tsx  main.tsx
```

---

## 4. Physics core — functions and the tests that prove them

| Module | Key functions | Test (must pass before any UI uses it) |
|---|---|---|
| gas | `mixtureM(x)`, `mixtureGamma(x)`, `speedOfSound(T, x)` | air 20 °C ≈ 343.3 m/s; O2 20 °C ≈ 326.5 m/s |
| tof | `transitTimes(L, c, v)`, `invertCV(L, td, tu)`, `profileFactor(Re)` | round trip c, v exact to 1e-9; Δt ≈ 9 µs at 120 L/min, 22 mm, L = 100 mm |
| invert | `fio2FromC(c, T)`, `argonBias(xAr)` | round trip FiO2 within 1e-6 pp; 5 % Ar bias sign and size checked by hand |
| thermistor | `steinhartHart`, `tauOfFlow(τ0, v)`, `selfHeatingError(P, δ)`, `lagResponse` | 0.1 mW at 0.4 mW/K → 0.25 K; step response reaches 63 % at τ |
| signal | `burst(f, Q, fs)`, `addNoise(snr)`, `xcorrDelay(a, b, fs)` | recovers a known delay to < 1 % of a sample at high SNR; cycle-skip = 1/f = 25 µs at 40 kHz |
| errors | `budget(design)`, `monteCarlo(design, n)` | δFiO2 ≈ 7.5 × δM/M; 1 K error ≈ 2.6 pp; MC std matches analytic within 10 % |
| sweep | `sweep1D`, `sweep2D`, `tornado` | monotonic where physics says so (timing error falls as L rises) |
| parts | `enumerateBuilds`, `paretoFront` | no build on the front is dominated; Egypt-only filter returns only local parts |

Validity checks live in the core too (beam spread vs bore, Reynolds regime, cycle-skip margin, ADC Nyquist). The UI only displays them.

Note for the report: the Milestone 2 report used a sensitivity factor of 10 and 3.2 pp/K. The Studio uses the corrected 7.5 and 2.6 pp/K, and states the correction.

---

## 5. Pages

| Route | Purpose | Must have for M3? |
|---|---|---|
| `/` Landing | the "raise the oxygen" slider, pulses slow down, Enter the lab | yes (light version) |
| `/lab` Lab | settings rail, 3D chamber, live readouts, live plots | **yes** |
| `/sweep` Sweep Studio | 1-D, 2-D heatmap, tornado, CSV | **yes** |
| `/budget` Error budget | waterfall by source, tier lines ±5 / ±2 | **yes** |
| `/signal` Signal | waveform, correlation peak, force a cycle-skip | **yes** |
| `/configure` Configuration tool | Trade-off Map, budget and accuracy lines, upgrade staircase, recommendation card | yes (map + card) |
| `/compare` Compare | freeze two designs side by side | extra |
| `/breath` Breath simulator | real breath, FiO2 step, thermistor lag | extra |
| `/ml` ML corner | learned correction vs analytic | extra |
| `/theory` Theory and datasheets | equations, 31 datasheets, Egypt table, Gasboard benchmark | yes (simple) |
| `/present` Presentation mode | arrow-key scenes for the class demo | extra |

---

## 6. UX features

- Presets on entry: M2 design, Clinical target, Egypt low-cost.
- Basic / Expert switch (6 settings vs all).
- Every slider: unit, range, M2 tick mark, tooltip "why it matters", validity warning.
- Readouts tween; red used only for a failed target, always with an icon and a label.
- Drag transducers in 3D to change L; click the thermistor to see the lag.
- Linked views: hovering a sweep point updates the 3D chamber.
- "Why?" panels: KaTeX with the current numbers.
- Undo / reset; full state in the URL; keyboard shortcuts on `?`.
- 4-step skippable tour.
- Capture for report on every chart.
- Quality floor: reduced motion respected, keyboard focus visible, 2-D fallback when WebGL is missing, works at phone width.

---

## 7. Design tokens (direction A · ICU monitor)

| Token | Value | Use |
|---|---|---|
| ink | #0B1014 | page background |
| panel | #141C22 | cards, rails |
| oxygen | #EEF3F6 | O2 (ISO 32 white), primary text |
| flow | #3DDC97 | flow traces |
| pressure | #F5C451 | pressure, warnings |
| sound | #6CC6FF | wavefronts, timing |
| alarm | #FF5A5F | failed targets only |

Type: Bricolage Grotesque (display), Figtree (body), Martian Mono (numbers).
Report mode: light theme tokens for exported figures.
Chart palettes go through the dataviz validator (`validate_palette.js`) in both modes before use.

---

## 8. Timeline

### Tonight, 2 Dec

| Block | Work | Done when |
|---|---|---|
| Phase 0 · 1 h | Scaffold Vite app, install pinned deps, tokens, fonts, router, store, git init | dev server shows a themed empty shell |
| Phase 1 · 3 h | Physics core + Vitest, parts.json from the datasheet library, presets | all tests in section 4 pass |

### 3 Dec

| Block | Work | Done when |
|---|---|---|
| Phase 2 · 08:00–11:00 | Lab: settings rail, readouts, 3D chamber, wavefront shader, particles | changing FiO2 visibly slows the pulses and readouts update |
| Phase 3 · 11:00–13:30 | Sweep Studio in the worker + Capture for report + CSV | a 1-D and a 2-D sweep export as captioned PNG + CSV |
| Phase 4 · 13:30–15:00 | Error budget waterfall + tier lines | M2 design budget shown for both tiers, corrected factors stated |
| Phase 5 · 15:00–16:30 | Signal page: waveform, correlation, forced cycle-skip | the 25 µs jump is visible and explained |
| Phase 6 · 16:30–18:00 | Configuration tool: Trade-off Map, two lines, recommendation card | budget + accuracy picks a build with a parts list in EGP |
| Phase 7 · 18:00–19:00 | Landing slider, tour, Theory page, deploy | public link works |
| Phase 8 · 19:00–22:00 | **Capture figures, write the M3 results and discussion** | report section done |
| After | Compare, Breath, ML, Present, exploded board, staircase | only if ahead |

### Cut list (cut from the top first if behind)

1. ML corner
2. Presentation mode
3. Breath simulator
4. Drag-and-drop board and upgrade staircase
5. Compare mode
6. Landing scroll story (keep the single slider)
7. Gas particles (keep wavefronts)

Never cut: physics tests, Lab, Sweep Studio, Capture button, error budget, report time.

---

## 9. Figures to capture for the report

1. Lab interface, M2 preset (the whole screen).
2. Adjustable parameters panel in Expert mode.
3. 1-D sweep: FiO2 error vs path length L (50–150 mm).
4. 1-D sweep: FiO2 error vs temperature error (0–1 K).
5. 1-D sweep: FiO2 error vs flow (0–120 L/min), showing the laminar/turbulent change.
6. 2-D heatmap: frequency × path length, error with the cycle-skip region masked.
7. Tornado chart: which parameter matters most.
8. Error budget waterfall: prototype vs clinical.
9. Signal page: correlation peak and a forced cycle-skip.
10. Trade-off Map with our chosen build marked.
11. Thermistor lag at two flows (τ depends on flow).
12. Argon bias: concentrator O2 (93 % O2, 5 % Ar) vs pure O2.

Each caption states the variable, its range and the fixed parameters.

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| Shader or 3D takes too long | build a plain mesh version first, upgrade only if time |
| Wrong physics discovered late | tests first (Phase 1), UI reads only the core |
| Imported part prices unknown | mark them "estimated" in parts.json and in the UI |
| Weak laptop at the demo | 2-D fallback, DPR capped at 1.5, reduced particle count |
| Deadline slip | cut list, report block protected |
