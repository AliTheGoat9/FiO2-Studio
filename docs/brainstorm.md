# FiO₂ Studio — brainstorm

Working title only. A simulation app for our bidirectional ultrasonic time-of-flight FiO₂ + flow sensor (Milestone 2 design), built to cover Milestone 3 ("own Sensor Lab Studio" + sweeps + screenshots) and reusable as the "validated simulation" for Milestone 4 and the live pitch in Milestone 5.

---

## 1. What the milestone needs vs. what makes it one of a kind

| Milestone 3 requirement | How the app covers it |
|---|---|
| Vary relevant design parameters | Grouped controls for gas, flow, chamber, transducer, electronics, timing, thermistor, calibration (section 3) |
| Visualise effect on performance | Live readouts + plots + a 3D chamber that physically changes with the parameters |
| Screenshots of interface, parameters, plots | Built-in **Report mode**: light print theme, figure numbers, captions and parameter table baked into each exported PNG |
| Parameter sweep: variables + ranges | Sweep Studio (1-D, 2-D map, tornado) with the ranges printed on every figure and CSV export |
| Trade-offs and justification of chosen design | Error-budget page that shows *why* L = 100 mm, 40 kHz, N = 16, bead NTC were chosen, and where the ±2 % tier comes from |

What the course reference app (Sensor Lab Studio) does **not** do, and we can:
- Show the **actual received waveform** and run real cross-correlation on it (not just a formula for noise).
- Demonstrate **cycle-skip** live: threshold detector jumps 25 µs, cross-correlation does not.
- A **breath-by-breath ventilator simulation**, so dynamic errors (thermistor lag, averaging delay) are visible, not just static numbers.
- The **configuration tool** from our Milestone 2 §5.3: type a target accuracy → get a bill of materials from a parts library.
- 3D that is driven by the physics: drag FiO₂ and you *see* the sound slow down.

---

## 2. Signature idea: "see the oxygen slow the sound down"

The hero moment of the whole app: a glass acoustic chamber in 3D. Pulses of sound travel as visible compression bands from T1 to T2 and back. Gas molecules (O₂ and N₂ as instanced particles) drift with the flow.

- Move the FiO₂ slider → the O₂ share of particles rises **and the wavefronts visibly travel slower** (343 → 326 m/s, exaggerated time scale shown on screen).
- Turn on flow → downstream pulse arrives early, upstream late; the two arrival markers split apart.
- Cool the gas → waves slow again, and the app shows how that would be *misread as oxygen* without the thermistor.

Everything else in the app stays calm and disciplined so this one moment carries the identity.

---

## 3. User inputs (all with sensible defaults = our Milestone 2 prototype)

**Gas**
- True FiO₂ 21–100 %
- Gas temperature 15–40 °C, ambient/PCB temperature (separate, to show board-sensor error)
- Residual humidity 0–20 % RH, CO₂ 0–5 % (rebreathing case), **argon 0–5 %** (see section 5.9)
- Line pressure 0–120 cmH₂O (shows the reading is pressure-independent)

**Flow**
- Peak inspiratory flow 0–120 L/min, breath pattern (constant / square / decelerating), breath rate, I:E
- Bore D 15–30 mm (22 mm standard connector)

**Chamber**
- Path length L 40–200 mm
- Material: aluminium / PLA / PETG / PC / custom (expansion coefficient)
- Temperature compensation on/off

**Transducer** (pick from the parts library or "custom")
- Centre frequency 25–400 kHz, bandwidth / Q, transmit SPL, receive sensitivity
- Drive voltage 5–40 Vpp, burst cycles 1–30

**Receiver and digitiser**
- Amplifier gain 20–80 dB, input noise density, band-pass width
- ADC rate 0.5–4 MS/s, resolution 10–16 bit, trigger jitter

**Timing method**
- Threshold detector / TDC (TDC1000 + TDC7200 style) / full-waveform cross-correlation
- Interpolation: none / parabolic / sinc
- Averaging N, measurement rate (pairs per second)

**Temperature sensor**
- Part from library (bead NTC, glass bead, fine-wire), accuracy ±σ_T, time constant τ, self-heating current
- Calibrated at the two cal points: yes/no; lag compensation: yes/no

**Calibration**
- Cal gas purity (lab O₂ ≥ 99.5 % vs certified), cal temperature

**Targets** (for the configuration tool)
- Target accuracy (±5 / ±2 / custom), response time, flow range, budget

---

## 4. Outputs (headline cards)

FiO₂ reading vs truth · flow reading vs truth · speed of sound c · transit times t_d, t_u, Δt · timing σ per shot and after averaging · FiO₂ uncertainty (95 %) · flow uncertainty · response time 10–90 % · dead volume and flush time · SNR of received burst · cycle-skip probability · Reynolds number and flow-profile factor k · estimated BOM cost.

---

## 5. Simulations we can implement

1. **Gas physics core.** c = √(γRT/M) with proper mixing rules for M and γ (mix the heat capacities, not γ directly), so O₂ / N₂ / Ar / CO₂ / H₂O all work. Uses Cramer 1993 for humid air.
2. **Bidirectional time-of-flight.** t_d, t_u, the exact reciprocal solution for c and v, vs the simple average (show the (v/c)² error).
3. **Flow profile.** Reynolds number across the range: about 320 (laminar) at 5 L/min, about 7 800 (turbulent) at 120 L/min in a 22 mm bore. The profile factor k therefore changes inside our own range, a strong sweep result.
4. **Waveform synthesis and real signal processing** (in a Web Worker). Transducer as a 2nd-order resonator (f₀, Q from datasheet), N-cycle burst, attenuation, amplifier noise, ADC sampling and quantisation. Then the real algorithm: cross-correlation + parabolic interpolation. Monte Carlo gives timing σ instead of assuming it.
5. **Cycle-skip demo.** Lower the amplitude (drive voltage, ageing, more O₂ absorption) → threshold detector jumps a whole period; cross-correlation stays locked. Probability of a skip vs SNR.
6. **Thermistor model.** Steinhart–Hart / β model, self-heating, first-order lag τ, optional lag compensation. Breath-by-breath gas temperature swing → dynamic FiO₂ error.
7. **Chamber expansion.** L(T) for each material, with and without compensation.
8. **Error budget engine.** Every source from Milestone 2 Table 3, computed live and combined by RSS. Waterfall chart; marks the ±5 % and ±2 % lines.
9. **Argon problem (new insight).** Oxygen concentrators deliver about 93 % O₂ with up to about 4–5 % argon. Argon is monatomic (γ = 1.67, M = 39.9), so the "binary mixture" assumption breaks. The app computes the reading error. This is a real limitation worth a paragraph in the report.
10. **Two-point calibration.** Solve L and t₀ from air and O₂; show what a wrong cal-gas purity does.
11. **Response time.** Averaging N, dead-volume flush, thermistor lag → step response to an air→O₂ change.
12. **Ventilator breath simulator.** A pressure-controlled breath drives flow and temperature through the chamber in real time; a monitor-style display shows true vs measured FiO₂ and flow. Doubles as the Milestone 4 demo.
13. **Configuration tool.** Inverts the error model: target accuracy + response time + flow range → per-subsystem specs → cheapest valid parts set from the library, with each part's contribution to the error.
14. **Sweep Studio.** 1-D sweep, 2-D map, tornado (elasticity) for any output vs any input; CSV and PNG export.
15. *(Optional)* **Compare mode.** Galvanic cell vs paramagnetic vs ours over a simulated year: drift, replacements, cost. Good for the industry pitch.
16. *(Optional)* **ML corner.** Like the course app: surrogate model + drift correction, in the browser. Not required by the milestone.

---

## 6. 3D models

All built **procedurally in Three.js** (code, not Blender files), so they react to parameters: change L and the tube literally gets longer; change the bore and it gets wider. A polished Blender pass is optional later.

| Model | Where it appears | What it does |
|---|---|---|
| Acoustic chamber (glass tube, side ports, 22 mm connectors) | Lab hero | Wavefronts, particles, arrival markers; dimensions follow sliders |
| 40 kHz transducer (aluminium can, mesh grille, piezo disc + cone inside) | Lab + Theory | Cutaway view; disc vibrates in slow motion during the burst |
| Glass-bead thermistor on its wires | Lab | Glows by temperature; lag visible as colour catching up |
| PCB: STM32, analog switch, H-bridge, op-amps | Exploded view | Scroll-driven exploded assembly with labels |
| Ventilator circuit: blender → sensor → humidifier → patient | Landing | Shows where the sensor sits (dry inspiratory line) |
| *(optional)* Galvanic cell and paramagnetic dumbbell | Compare mode | Simple low-poly comparisons |

Rules from the 3D skill we will follow: loading indicator, WebGL fallback with static images, capped pixel ratio, no scroll-hijacking orbit controls, reduced-motion mode, controls always in normal HTML.

---

## 7. Pages

1. **Landing.** Ventilator circuit → zoom into our sensor → the "see the oxygen slow the sound" moment. One button: open the lab.
2. **Lab.** 3D chamber centre stage, controls in a side panel, headline readouts, waveform + correlation plot below.
3. **Signal.** The received burst, threshold vs cross-correlation, cycle-skip demo, Monte Carlo timing.
4. **Sweep Studio.** 1-D, 2-D, tornado, export.
5. **Error budget + Configurator.** Waterfall, tiers, BOM output.
6. **Breath simulator.** Real-time ventilator-style monitor.
7. **Theory + datasheets.** Equations (KaTeX), assumptions, references, and a card per datasheet.

---

## 8. Proposed stack

- **Vite + React + TypeScript.** Static site, no server needed (unlike Streamlit), deploys free to GitHub Pages or Vercel.
- **React Three Fiber + drei + postprocessing** for 3D; custom GLSL for the wavefronts.
- **GSAP + ScrollTrigger** for the landing sequence and exploded view; **Lenis** for smooth scroll on the landing page only.
- **Physics in pure TypeScript modules** (`/physics`), unit-tested with **Vitest** against hand calculations (343.3 m/s, 326.5 m/s, 291 µs, 9 µs Δt …). Heavy Monte Carlo in a **Web Worker**.
- **Charts:** uPlot for the live waveform (fast), ECharts or Observable Plot for sweeps and export. Palettes checked with the dataviz validator.
- **Zustand** for app state; **KaTeX** for equations; **shadcn/ui + Tailwind** for controls.

---

## 9. Visual direction — three options

**A · ICU monitor (recommended).** Dark, but taken from the subject rather than the generic "black + acid green": ventilator screens really are dark, and their waveform traces have colour conventions (pressure, flow, volume). The 3D chamber is clear glass lit like an instrument. Readouts use a monospaced "instrument" face. Report mode flips to a clean light theme for the PDF.
- Ink `#0B1014`, panel `#141C22`, oxygen white `#EEF3F6` (oxygen is white in the ISO 32 medical-gas colour code), flow trace `#3DDC97`, pressure trace `#F5C451`, sound `#6CC6FF`, alarm `#FF5A5F` (reserved for alarms only).
- Type: Bricolage Grotesque (display, used sparingly), Figtree (body), Martian Mono (numbers and readouts).

**B · Cleanroom glass.** Light, frosted panels, brushed aluminium (our chamber material), one cobalt accent. Calmer and more "medical device marketing". Less dramatic for 3D.

**C · Acoustic.** Built around the waveform itself: oscilloscope green-on-graphite, phosphor glow, scan-line texture. Most playful, but risks looking like a retro theme rather than a medical instrument.

---

## 10. Scope by milestone (to keep it feasible)

| Phase | Contents |
|---|---|
| **M3 MVP** | Physics core + tests, Lab page with 3D chamber and wavefronts, Signal page, Sweep Studio, Error budget, Report-mode export |
| **M4** | Breath simulator, configuration tool + parts library, compare mode, validation against prototype measurements |
| **M5 polish** | Landing sequence, exploded view, transducer cutaway, performance pass, optional ML corner |

---

## 11. Decisions (2 December 2026)

- **Deadline:** Milestone 3 is due **3 December 2026, night**.
- **Look:** A · ICU monitor.
- **Extras in scope:** breath simulator, configuration tool, compare mode, ML corner.
- **Datasheets:** downloaded to `../datasheets/`; Egyptian-market parts in `../datasheets/egypt-local/` (see `datasheet-library.md`).
- **Parts library defaults to locally available parts**: STM32F411 Black Pill, TL072, CD4053B, L298N, TCT40-16-class transducers, MF52 NTC; import-only parts (TDC1000/7200, STM32G474, glass-bead NTC, 200 kHz) are flagged.

## 12. Build order for a one-day deadline

Everything the report needs comes first; extras follow in order of report value. Each step leaves a working, deployable app.

| # | Step | Gives the report |
|---|---|---|
| 1 | Project scaffold, design tokens, physics core + Vitest checks | Correct numbers |
| 2 | Lab page: controls, headline readouts, 3D chamber with wavefronts and particles | Interface + parameter screenshots |
| 3 | Sweep Studio: 1-D, 2-D, tornado + Report-mode PNG/CSV export | Sweep figures with variables and ranges |
| 4 | Error budget page (waterfall vs ±5 / ±2 % tiers) | Trade-off discussion + design justification |
| 5 | Signal page: waveform, cross-correlation, cycle-skip demo | Strongest "technical rigour" figure |
| 6 | Configuration tool + parts library (Egypt-first) | Research-gap #2/#3 answered |
| 7 | Breath simulator | Dynamic-error figure; Milestone 4 demo |
| 8 | Compare mode | Industry-pitch figure |
| 9 | ML corner (surrogate + drift correction) | Optional figure |
| 10 | Landing sequence, exploded view, polish pass | Wow factor for M5 |

Steps 1–5 are the Milestone 3 must-haves; the report screenshots can be taken as soon as step 4 is done.
