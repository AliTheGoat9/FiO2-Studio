# Milestone 3 — Sensor Lab Studio: results and discussion

**EZVent ultrasonic FiO₂ + flow sensor · FiO2 Studio**
Live studio: **https://alithegoat9.github.io/FiO2-Studio/** (runs in any browser, nothing to install)

This section presents our Sensor Lab Studio, the parameter sweeps we ran in it, and what they tell us about the design. Every figure below was exported from the studio with its **Capture for report** button. Each caption states the swept variable, its range and every fixed parameter. The CSV behind each figure sits next to it in [`figures/`](figures/).

---

## 1. The studio

FiO2 Studio is a web app that simulates our sensor end to end. The chain runs from the true gas mixture, through the ultrasonic transit times and the thermistor, to the FiO₂ and flow the firmware would report. Every error source is a switch on that one chain. The error budget, the Monte Carlo, the sweeps, the breath simulator and the parts configurator therefore always agree.

| Page | What it does |
|---|---|
| **Lab** | Every design parameter as a slider (unit, range, Milestone 2 tick, "why it matters"). A live 3D chamber shows the pulses at the real speed of sound. Readouts show FiO₂, flow, total error and the ±5 / ±2 pp targets. |
| **Signal** | The received burst, the cross-correlation peak, a forced cycle-skip, and the three timing methods compared. |
| **Sweeps** | 1-D sweep, 2-D map and tornado (sensitivity ranking) of any parameter against any output. Computed in a background worker. |
| **Error budget** | RSS waterfall, design comparison, a 20 000-reading Monte Carlo, and the Milestone 2 factors corrected. |
| **Build** | All 1,728 combinations of real parts, with Egyptian prices. Shows a cost/accuracy trade-off map with a budget line and an accuracy line, a recommended build and an upgrade staircase. |
| **Breath** | Ventilator breaths through the sensor in real time: flow, gas temperature, thermistor lag and an FiO₂ step. |
| **Compare** | Two designs side by side: results, what differs, error across the operating range, and the argon bias. |
| **ML** | A learned lag correction trained on simulated breaths, against the physics correction. |
| **Present** | The story in eight scenes for the class demo. |
| **Theory** | The equations with live values, a Gasboard benchmark, the Egyptian parts table, assumptions and references. |

The physics core has **73 automated tests** (Vitest). They check, for example:
- the speed of sound in air (343.3 m/s) and in O₂;
- an exact round trip through the FiO₂ inversion;
- that the Monte Carlo agrees with the analytic budget;
- that every build on the Pareto front is undominated.

The full design state is stored in the URL, so any view can be shared as a link.

![Lab interface, Milestone 2 preset](figures/fig01_lab_interface.png)
**Figure 1.** The Lab with our Milestone 2 design loaded:
- **Left:** settings rail, Basic mode.
- **Centre:** 3D flow chamber with the pulses (slowed about 5 500×) and the received waveforms. Downstream 292.54 µs, upstream 295.58 µs; Δt = 3,033 ns at 30 L/min.
- **Right:** live readouts. FiO₂ reads 60.9 % against a true 60.0 %. Total error ±2.19 pp: the prototype target is met and the clinical target is missed.

### 1.1 Adjustable parameters

All 25 numeric parameters and 8 switches can be changed in Expert mode (Figure 2). Basic mode shows the eight marked ★.

| Group | Parameter | Unit | Range | M2 | Clinical |
|---|---|---|---|---|---|
| Gas and flow | Oxygen (FiO₂) ★ | % | 21 – 100 | 60 | 60 |
| Gas and flow | Flow ★ | L/min | 0 – 120 | 30 | 30 |
| Gas and flow | Gas temperature | °C | 10.0 – 45.0 | 30.0 | 30.0 |
| Gas and flow | Humidity | %RH | 0 – 100 | 0 | 0 |
| Geometry | Path length L ★ | mm | 40 – 200 | 100 | 100 |
| Geometry | Bore | mm | 10.0 – 30.0 | 22.0 | 22.0 |
| Geometry | Tube expansion α | ppm/K | 10 – 120 | 68 | 23 |
| Transducers | Frequency ★ | kHz | 25 – 250 | 40 | 40 |
| Transducers | Transducer Q | – | 3 – 40 | 15 | 15 |
| Transducers | SNR at 100 mm ★ | dB | 5 – 60 | 34 | 34 |
| Electronics | Receiver gain | dB | 0 – 60 | 30 | 30 |
| Electronics | Op-amp GBW | MHz | 0.0 – 50.0 | 3.0 | 3.0 |
| Electronics | ADC rate | MS/s | 0.5 – 5.0 | 2.4 | 2.4 |
| Electronics | ADC bits | bit | 8 – 16 | 12 | 12 |
| Electronics | Shots averaged ★ | × | 1 – 64 | 8 | 16 |
| Temperature sensing | Thermistor τ (still air) ★ | s | 0.1 – 15.0 | 7.0 | 3.0 |
| Temperature sensing | Bead diameter | mm | 0.1 – 5.0 | 2.5 | 0.8 |
| Temperature sensing | Readout noise | K | 0.00 – 0.50 | 0.10 | 0.03 |
| Temperature sensing | Temperature gradient | K | 0.00 – 1.00 | 0.30 | 0.10 |
| Temperature sensing | Gas temperature slew | K/s | 0.00 – 2.00 | 0.20 | 0.20 |
| Temperature sensing | Self-heating power | mW | 0.000 – 1.000 | 0.270 | 0.003 |
| Temperature sensing | B tolerance | % | 0.0 – 5.0 | 1.0 | 1.0 |
| Temperature sensing | R25 tolerance | K | 0.00 – 3.00 | 1.20 | 0.24 |
| Calibration | Calibration temperature | °C | 10.0 – 40.0 | 22.0 | 22.0 |
| Calibration | Calibration flow | L/min | 1 – 120 | 30 | 30 |

**Switches:**
- O₂ source: cylinder or concentrator.
- Timing method: threshold, cross-correlation or TDC chip.
- Compensations: lag, tube length, humidity, argon-aware inversion and k(Re) flow profile.

<img src="figures/fig02_expert_parameters.png" alt="Expert parameter panel" width="300">

**Figure 2.** The settings rail in Expert mode, all groups open. Each slider shows its unit and range, a tick at the Milestone 2 value, and a validity warning when a value breaks a check (for example ADC below Nyquist, or op-amp bandwidth too low).

---

## 2. Parameter sweeps

All sweeps start from the Milestone 2 design and vary **one** parameter at a time, unless stated otherwise. The fixed values are FiO₂ 60 %, 30 L/min, gas 30 °C, dry, L = 100 mm, bore 22 mm, 40 kHz, Q 15, SNR 34 dB at 100 mm, cross-correlation with 8 shots averaged, and an MF52 NTC (τ 7 s still air, Ø2.5 mm). The tube is PLA (α 68 ppm/K), calibrated in air at 22 °C and 30 L/min, with no compensation. The output is the total FiO₂ error (root sum of squares, the Milestone 2 method) unless stated.

| # | Swept variable | Range | Points | Output | Result |
|---|---|---|---|---|---|
| 3 | Path length L | 50 – 150 mm | 30 | FiO₂ error (RSS) | flat at 2.19 pp; timing part 0.008 → 0.004 pp |
| 4 | Thermistor τ (still air) | 0.3 – 10 s | 30 | FiO₂ error (RSS) | 1.17 → 2.89 pp; crosses ±2 pp at τ ≈ 6 s |
| 5 | Temperature gradient | 0 – 1 K | 30 | FiO₂ error (RSS) | 2.06 → 3.25 pp |
| 6 | Flow | 0 – 120 L/min | 30 | FiO₂ error (RSS) | 3.72 pp (no flow) → 1.78 pp |
| 7 | Flow | 0 – 120 L/min | 30 | flow error (%) | 0.1 % laminar → 19 % turbulent |
| 8 | Frequency | 25 – 220 kHz | 30 | timing contribution | 0.007 → 0.003 pp; TL072 fails above ≈ 95 kHz |
| 9 | Frequency × path length | 25 – 220 kHz × 50 – 150 mm | 20 × 20 | timing contribution | 0.0025 – 0.0097 pp; invalid region masked |
| 10 | Tornado, 19 parameters | each between a realistic low and high (shown on the bars) | 38 | FiO₂ error (RSS) | humidity, gas slew, bead size, flow lead |

### 2.1 Geometry and acoustics: timing is not our problem

![Path length sweep](figures/fig03_sweep_path_length.png)
**Figure 3.** FiO₂ error (RSS) against path length L, 50–150 mm, 30 points. Fixed: Milestone 2 design.

The total error **does not change** with L: it holds at 2.19 pp across the range. The timing contribution falls from 0.008 to 0.004 pp, but it is already 0.2 % of the budget, because cross-correlation resolves 1.5 ns per reading against roughly 200 ns per point of FiO₂. L is therefore set by other trade-offs:
- **Flow resolution:** the up/down Δt at 30 L/min grows from 1.5 µs (50 mm) to 4.5 µs (150 mm), and the flow error falls from 0.10 % to 0.06 %.
- **Received SNR:** it drops from 36.9 to 32.0 dB.
- **Size:** a longer sensor sits in a longer breathing-circuit piece.

100 mm gives a 3 µs Δt at 30 L/min with 34 dB SNR in a hand-sized part. That is why we kept it.

![Frequency sweep](figures/fig08_sweep_frequency_timing.png)
**Figure 8.** Timing contribution to the FiO₂ error against frequency, 25–220 kHz, 30 points. Fixed: Milestone 2 design.

Higher frequency sharpens the correlation peak, but the gain is tiny: 0.007 → 0.003 pp. The electronics stop it first:
- **Op-amp bandwidth:** above about 47 kHz the TL072 (3 MHz GBW) has less than 2× margin for 30 dB of gain, and above about 95 kHz it cannot provide the gain at all. Those points are shaded invalid.
- **Absorption:** it grows as f^1.5.

**40 kHz is justified:** cheap, matched, locally available transducers and a bandwidth margin on a TL072. Going higher costs electronics and buys nothing measurable.

![Frequency × path length map](figures/fig09_map_frequency_path.png)
**Figure 9.** 2-D map of the timing contribution (pp) over frequency 25–220 kHz × path length 50–150 mm, 20 × 20 designs. Cells that fail a validity check (op-amp GBW, Nyquist) are masked. Fixed: Milestone 2 design.

Everywhere on the map the timing error stays below 0.01 pp. The map confirms both 1-D sweeps.

### 2.2 Temperature sensing: where the error is

![Thermistor τ sweep](figures/fig04_sweep_thermistor_tau.png)
**Figure 4.** FiO₂ error (RSS) against the thermistor's still-air time constant, 0.3–10 s, 30 points. Fixed: Milestone 2 design, gas slew 0.2 K/s.

This is the steepest curve in the study. The total error rises from 1.17 pp (τ = 0.3 s) to 2.89 pp (τ = 10 s). It crosses the clinical ±2 pp line at a still-air τ of about 6 s. Our MF52 epoxy bead has τ = 7 s in still air and 3.7 s at 30 L/min, which puts us on the wrong side of that line.

![Temperature gradient sweep](figures/fig05_sweep_temperature_gradient.png)
**Figure 5.** FiO₂ error (RSS) against the gradient between the thermistor and the path-average gas temperature, 0–1 K, 30 points. Fixed: Milestone 2 design.

The thermistor sees one point, but the sound averages the whole path. Each 0.1 K of gradient is about 0.26 pp of FiO₂: the error grows from 2.06 pp with no gradient to 3.25 pp at 1 K. Placing the bead in the middle of the path and insulating the tube matter as much as the bead itself.

### 2.3 Flow

![Flow sweep, FiO2 error](figures/fig06_sweep_flow_fio2_error.png)
**Figure 6.** FiO₂ error (RSS) against flow, 0–120 L/min, 30 points. Fixed: Milestone 2 design.

The FiO₂ error **falls** with flow, from 3.72 pp in still gas to 1.78 pp at 120 L/min. Moving gas cools the bead faster, so τ falls from 7 s to 2.7 s (forced convection, Ranz–Marshall). The worst case is therefore the low-flow end of a breath, not the peak.

![Flow sweep, flow error](figures/fig07_sweep_flow_flow_error.png)
**Figure 7.** Flow error (%) against flow, 0–120 L/min, 30 points. Fixed: Milestone 2 design, profile factor calibrated once at 30 L/min, no k(Re) correction.

The flow reading changes regime:
- **Up to about 38 L/min:** the bore stays laminar (Re < 2 300), and the error is 0.1 %.
- **41 L/min:** the flow turns transitional (Re ≈ 2 460), and the error is −1.8 %.
- **60 L/min:** −14 %.
- **120 L/min:** fully turbulent (Re ≈ 7 200), and the reading is **19 % low**.

The ultrasonic path measures the velocity averaged along the beam, which is 4/3 of the mean velocity in laminar flow but only about 1.07 of it in turbulent flow. A k(Re) correction brings the error back to about 1 % at every flow. This is why the clinical design turns on k(Re).

### 2.4 Which parameter matters most

![Tornado chart](figures/fig10_tornado.png)
**Figure 10.** Tornado chart: change in the FiO₂ error (RSS) when each parameter moves between a realistic low and high value, all others at the Milestone 2 design. Ranges are shown on the bars.

| Rank | Parameter | Low → high | Error at low / high (pp) | Swing (pp) |
|---|---|---|---|---|
| 1 | Humidity (uncompensated) | 0 → 50 %RH | 2.19 / 6.02 | 3.83 |
| 2 | Gas temperature slew | 0.05 → 0.5 K/s | 1.26 / 4.78 | 3.51 |
| 3 | Bead diameter | 0.8 → 2.5 mm | 3.25 / 2.19 | 1.06 |
| 4 | Flow | 5 → 120 L/min | 2.83 / 1.78 | 1.05 |
| 5 | Thermistor τ (still air) | 3 → 7 s | 1.42 / 2.19 | 0.78 |
| 6 | Gas temperature | 22 → 40 °C | 2.07 / 2.75 | 0.68 |
| 7 | Bore | 15 → 25 mm | 1.93 / 2.29 | 0.36 |
| … | SNR, averaging, ADC rate, Q, L, frequency, ADC bits | — | — | < 0.001 |

The top six are all about **gas temperature and humidity**. Every acoustic and electronic parameter is at the bottom, with swings below 0.001 pp.

Two notes on the ranking:
- **Humidity:** uncompensated water vapour is light and reads as less oxygen. Humid gas from a humidifier would cost 3.8 pp, which is why an RH sensor and humidity compensation are on our clinical list.
- **Bead diameter:** a smaller bead with the same still-air τ has *less* convective cooling, so its τ shrinks less with flow. That is why the bar points the "wrong" way.

---

## 3. Error budget

![Error budget waterfall, Milestone 2](figures/fig11_budget_waterfall_m2.png)
**Figure 11.** Error budget waterfall for the Milestone 2 design. Sources are added largest first as a root sum of squares, and each bar shows how much it raises the running total. Blue: random (1σ); amber: bias. Dashed lines: clinical ±2 pp and prototype ±5 pp.

| Source | Type | Error (pp) | Share of variance |
|---|---|---|---|
| Thermistor lag (τ 3.68 s × 0.2 K/s) | random | ±1.85 | 71.4 % |
| Tube expansion (PLA, 8 K from calibration) | bias | +0.83 | 14.4 % |
| Temperature gradient (0.3 K) | random | ±0.76 | 11.9 % |
| Temperature readout noise (±0.1 K) | random | ±0.25 | 1.3 % |
| Thermistor B tolerance (±1 %) | bias | +0.20 | 0.9 % |
| Thermistor R25 tolerance (±1.2 K) | bias | −0.08 | 0.1 % — cancelled by the air calibration |
| Timing jitter (σt = 1.49 ns per reading) | random | ±0.006 | 0.0 % |
| Self-heating (0.27 mW) | bias | −0.005 | 0.0 % |
| **Total (RSS)** | | **±2.19** | worst case \|Σ bias\| + 2σ = **4.98 pp** |

The Milestone 2 design **meets the prototype target (±5 pp) and misses the clinical target (±2 pp) by 0.19 pp**. Three of the four largest terms are temperature-measurement errors, and they make up 97 % of the variance.

![Monte Carlo](figures/fig13_budget_monte_carlo.png)
**Figure 13.** Monte Carlo check of 20 000 simulated readings of the Milestone 2 design, every error source switched on at once. Random terms are drawn from their 1σ and biases are fixed.

The Monte Carlo agrees with the analytic budget:
- mean +0.93 pp, spread 2.03 pp;
- √(mean² + σ²) = 2.23 pp, against an analytic RSS of 2.19 pp;
- **97.7 %** of readings fall within ±5 pp and **62.7 %** within ±2 pp.

![M2 vs Clinical](figures/fig12_budget_m2_vs_clinical.png)
**Figure 12.** Size of each error source for the Milestone 2 design (blue) and the clinical design (amber), largest first, with the RSS totals.

![Clinical waterfall](figures/fig16_budget_waterfall_clinical.png)
**Figure 16.** Error budget waterfall for the clinical design:
- 0.8 mm glass-bead NTC with lag compensation;
- aluminium tube with length compensation;
- pulsed excitation;
- humidity, argon and k(Re) compensation;
- 16 shots averaged.

**Total ±0.35 pp; worst case 0.79 pp.** The Monte Carlo puts 100 % of readings within ±2 pp.

The clinical design keeps the **same transducers, microcontroller and timing method**. It changes only the temperature measurement and the compensations, and that is enough to cut the error six-fold. The largest term left is the temperature gradient (0.25 pp, half the variance), followed by B tolerance (0.20 pp).

![Corrected Milestone 2 factors](figures/fig15_m2_factors_corrected.png)
**Figure 15.** Milestone 2 factors next to the values the full model gives.

The Milestone 2 report overstated the temperature sensitivity:
- **FiO₂ per 1 K:** 3.2 pp in M2 against 2.6 pp from the full model.
- **FiO₂ per 1 % error in c²:** 10 pp against 7.5 pp.

It also understated the lag: it assumed a 1 s thermistor time constant, but the MF52 has τ = 3.7 s at 30 L/min. Finally, it counted the thermistor's R25 offset in full, when the air calibration removes it. The two corrections pull in opposite directions, and the corrected total is ±2.19 pp.

---

## 4. Signal processing

![Received burst](figures/fig17_signal_burst.png)
**Figure 17.** The received burst at 40 kHz, Q 15, with the 30 % threshold used by threshold timing.

![Cross-correlation](figures/fig18_signal_correlation.png)
**Figure 18.** Cross-correlation of the upstream and downstream records. The peak gives Δt, and the margin to the neighbouring peak shows how far it is from locking onto the wrong cycle.

![Forced cycle-skip](figures/fig19_signal_cycle_skip.png)
**Figure 19.** Forced cycle-skip: the same burst at full amplitude and 40 % weaker, with a 30 % fixed threshold, noise-free. 40 kHz, Q 15.

For our transducer, any amplitude drop above **37 %** moves the first threshold crossing one cycle later: a **25.8 µs** jump. Read on the downstream path, that one jump gives an FiO₂ error of **+60 pp**, and the flow reads **−207 L/min** against a true 30 L/min. Cross-correlation on the same two records moves by **< 0.01 ns**.

The low-cost build (HC-SR04, Q 20) skips at a 31 % drop, and at 50 % it skips **two** cycles (51 µs). Water condensing on a transducer, or a change in gas composition, can easily cost a third of the amplitude in a ventilator circuit.

![Timing methods](figures/fig20_signal_timing_methods.png)
**Figure 20.** Three ways to time the burst at the Milestone 2 SNR.

| Method | σt per reading | FiO₂ contribution | Cycle-skip risk |
|---|---|---|---|
| Threshold (comparator + timer) | 67 ns | 0.25 pp | yes |
| TDC chip (zero crossings) | 11 ns | 0.04 pp | lower |
| **Cross-correlation (ADC + MCU)** | **1.5 ns** | **0.006 pp** | **none** |

**Design justification for cross-correlation:**
- It is 45× more precise than threshold timing.
- It does not depend on amplitude.
- It needs no extra chip, because the F411's ADC and DSP do it.

The TDC chip would add cost and still compare edges.

---

## 5. Building it: cost against accuracy

![Trade-off map](figures/fig21_build_tradeoff_map.png)
**Figure 21.** Trade-off map: all 1,368 valid builds out of 1,728 combinations of one part per slot. Cost (EGP, log scale) is plotted against FiO₂ error (RSS).
- **Rejected builds:** 360 fail a validity check. For example, the LM358 has 1 MHz GBW, short of the 1.26 MHz needed for 30 dB at 40 kHz.
- **Colours:** blue builds use Egyptian parts only; amber builds need at least one import.
- **Lines and markers:** the solid line is the best-value front and the dashed line is the upgrade staircase. The green area is inside the 1,500 EGP budget and the ±2 pp target. The diamond is the Milestone 2 build (810 EGP, 2.19 pp) and the ring is the recommendation.

![Recommended build](figures/fig22_build_recommended.png)
**Figure 22.** Recommended build: the cheapest warning-free build under 1,500 EGP that meets ±2 pp.

| Slot | Part | Price (EGP) |
|---|---|---|
| Transducers | HC-SR04 pair (harvested) | 40 |
| Transmit driver | L298N H-bridge | 60 |
| Receive amplifier | TL072 | 8 |
| Microcontroller | Blue Pill STM32F103 (cross-correlation) | 160 |
| Temperature sensor | TDK B57540G1103 glass bead (import, estimated) | 150 |
| Flow tube | 3D-printed PLA | 50 |
| PCB, switch, passives | | 150 |
| **Total** | **±1.43 pp** | **618** |

<img src="figures/fig23_build_upgrade_staircase.png" alt="Upgrade staircase" width="720">

**Figure 23.** Upgrade staircase from the cheapest valid build. Each step is the single part swap that removes the most error per pound:
- **410 EGP, 2.20 pp:** the cheapest build.
- **558 EGP, 1.44 pp:** swap the epoxy NTC for the glass bead.
- **908 EGP, 1.21 pp:** swap the PLA tube for machined aluminium (+350 EGP, −0.23 pp).

The first step is by far the best value: 148 EGP buys a third of the error.

**What the configurator shows:**
- **The best value is the thermistor.** It is the one part that moves the error. The imported TDK glass bead gives the largest drop per pound.
- **With Egyptian stock only, the best build is ±2.05 pp for 1,065 EGP** (Manorshi pair, IR2110 driver, TL072, F401, MF52, aluminium tube). That is just outside the clinical target, because no locally stocked thermistor is fast enough.
- **Our Milestone 2 build (810 EGP, 2.19 pp) is not on the front.** The recommended build reaches 1.43 pp for 192 EGP less, by putting the money into the thermistor instead of the transducers.

---

## 6. In a real breath

![Breath run, Milestone 2](figures/fig24_breath_run_m2.png)
**Figure 24.** Ventilator breaths through the Milestone 2 sensor in the inspiratory limb, sampled every 20 ms:
- **Ventilator:** 15 breaths/min, I:E 1:2, 50 L/min peak, decelerating ramp, 2 L/min bias flow.
- **Gas temperature:** 26 °C while fresh gas flows, drifting to 29 °C between breaths.
- **Oxygen step:** set FiO₂ steps 40 → 80 % at 8 s through a 0.6 L circuit.
- **Panels:** flow on top, gas and thermistor temperature in the middle, FiO₂ at the bottom.

![Breath run with lag compensation](figures/fig26_breath_run_m2_lagcomp.png)
**Figure 26.** The same run with software lag compensation T + τ(flow)·dT/dt.

| Design | Every reading, RMS | Breath average, RMS | τ over the breath |
|---|---|---|---|
| Milestone 2, raw | 2.99 pp | 1.00 pp | 3.3 – 5.7 s |
| Milestone 2, lag-compensated | 1.91 pp | 0.14 pp | |
| Clinical, raw thermistor | 2.79 pp | 0.60 pp | 1.5 – 2.5 s |
| Clinical, lag-compensated | 0.98 pp | 0.12 pp | |

**Within a breath:**
- The slow epoxy bead drags the temperature reading, and the FiO₂ reading swings by about ±3 pp.
- Lag compensation cuts the swing, but on the slow bead it **amplifies readout noise**: the derivative is multiplied by τ ≈ 4 s.
- The fast glass bead needs a smaller correction, and the residual drops to 1 pp.

**What a ventilator displays** is the breath-averaged FiO₂, and there every design is within 1 pp. After the step, the breath-averaged reading is within 2 pp of the new value 12 s (three breaths) later. That delay is set by washing out the circuit volume, not by the sensor.

![Thermistor lag at two flows](figures/fig25_thermistor_lag_two_flows.png)
**Figure 25.** Thermistor response to a 22 → 30 °C gas step at 5 and 60 L/min. MF52 epoxy bead, Ø2.5 mm, still-air τ 7 s, 2 mW/K, 22 mm bore.

τ falls from **5.1 s at 5 L/min to 3.2 s at 60 L/min**, because forced convection carries heat to the bead faster (τ = C / G(v)). The glass bead gives 2.2 s and 1.4 s. τ is therefore a function of flow, and the lag compensation must use τ(flow), not a constant.

---

## 7. Comparisons

![Operating range](figures/fig27_compare_operating_range.png)
**Figure 27.** Total FiO₂ error (RSS) for the Milestone 2 design (blue) and the clinical design (amber) as one operating condition varies: FiO₂ 21–100 %, flow 1–120 L/min, gas temperature 15–42 °C.

The clinical design stays between **0.29 and 0.58 pp across the whole operating range**. The Milestone 2 design ranges from 1.8 to 3.2 pp. It is worst at low flow (slow thermistor) and far from the 22 °C calibration temperature, where tube expansion and B tolerance grow.

![Sources side by side](figures/fig28_compare_sources.png)
**Figure 28.** Each error source for the two designs.

![Argon bias](figures/fig29_argon_bias.png)
**Figure 29.** Reading error caused by argon alone, against true FiO₂ from 21 to 93 %. Concentrator oxygen is about 93 % O₂ with 4.5 % argon. Lines: cylinder O₂, concentrator O₂ read by firmware that assumes pure O₂, and concentrator O₂ read by an argon-aware inversion. All other error sources off; 30 °C, dry.

Argon (M = 39.95 g/mol) is heavier than O₂, so concentrator gas slows sound more than its oxygen alone explains. Firmware that assumes pure O₂ reads **high by up to 8.9 pp** at 91 % FiO₂, about 0.13 pp for every point of FiO₂ above air. Concentrators are common in Egyptian hospitals and homes, so the firmware needs a source setting, and an argon-aware inversion removes the bias completely.

---

## 8. Machine learning vs physics

![ML scores](figures/fig30_ml_scores.png)
**Figure 30.** RMS FiO₂ error over every reading of simulated ventilator breaths, for four corrections of the thermistor lag:
- none;
- physics: T + τ(flow)·dT/dt;
- ridge regression on the last 6 slopes and the flow ("data only");
- the same regression with each slope multiplied by τ̂(flow) from the datasheet ("physics-informed").

**Setup:**
- **Training:** 16 runs of 24 s with peak flow 15–40 L/min (16,000 readings), λ = 10⁻².
- **Tests:** new breaths at the training flows, and breaths at 60–120 L/min.
- **Design:** Milestone 2.

| Correction | Training flows | Unseen flows (60–120 L/min) |
|---|---|---|
| None | 4.15 pp | 4.44 pp |
| Physics T + τ(flow)·dT/dt | 2.21 pp | 2.21 pp |
| Learned, data only | 1.56 pp | **2.49 pp** |
| Learned, physics-informed | **1.41 pp** | **1.99 pp** |

![ML trace](figures/fig31_ml_trace.png)
**Figure 31.** FiO₂ read by each correction over 8 s of a test run at 60–120 L/min, outside the training flows.

**What it shows:**
- **At the flows it was trained on,** the learned filter beats the physics correction (1.56 against 2.21 pp). It learns both the lag and how much to smooth the noisy slope.
- **At unseen flows,** the data-only model degrades to 2.49 pp, worse than the physics. Its weights add up to one effective τ = 3.4 s, but the bead's real τ ranges from 3.0 to 5.8 s depending on flow.
- **The physics-informed model** feeds the model τ(flow) from the cooling law. It keeps most of the gain and carries it to new flows (1.99 pp).

For a medical sensor that must be trusted at any flow, the physics stays in the loop. Learning is useful on top of it, not instead of it. All data here is simulated; a real model would be trained on bench data against a reference analyser.

---

## 9. Discussion: trade-offs and design justification

### 9.1 The trade-offs we found

1. **Timing precision against electronics cost.**
   - Cross-correlation already makes timing negligible (0.006 pp).
   - Higher frequency, longer paths, more averaging and more ADC bits improve a term that is 0.2 % of the variance.
   - Higher frequency also costs op-amp bandwidth and absorption.
   - Money spent on acoustics is wasted until the temperature error is fixed.
2. **Path length: flow resolution against size and SNR.** L does not affect the FiO₂ accuracy (Figure 3). Longer paths give a larger flow Δt, but lose SNR and make the part longer.
3. **Thermistor speed against robustness and self-heating.**
   - A smaller bead is faster, which matters most: lag is 71 % of our error.
   - But it is more fragile, and it heats more per milliwatt, since it has a lower dissipation constant.
   - Pulsed excitation (0.003 mW) removes the self-heating, so the clinical design takes the small bead.
4. **Lag compensation against noise.**
   - The correction T + τ·dT/dt removes most of the lag, but multiplies the readout noise by τ (Figure 26).
   - It works best on a bead that is already fast, with a low-noise readout.
   - The bead and the compensation are complements, not alternatives.
5. **Calibration simplicity against operating range.**
   - A single air calibration removes constant offsets: the R25 tolerance drops from ±1.2 K to 0.08 pp.
   - It cannot remove errors that change with temperature or flow: tube expansion, B tolerance, the flow profile.
   - Length compensation and k(Re) fix those in software at almost no hardware cost.
6. **Threshold timing against cross-correlation.** Threshold timing is cheaper and simpler, but one amplitude drop of a third gives a +60 pp error (Figure 19). For a ventilator that is not an acceptable failure mode.
7. **Local parts against imports.**
   - Egyptian stock reaches ±2.05 pp at best.
   - One imported part, a 150 EGP glass-bead thermistor, takes the recommended build to ±1.43 pp for 618 EGP.
8. **Learned against physical models.** Learning improves accuracy where it has data, but it must be built on the physical model to extrapolate (Section 8).

### 9.2 Design justification

| Decision | Justification from the studio |
|---|---|
| 40 kHz matched transducer pair | Timing is not the bottleneck at any frequency (Figures 8–9). 40 kHz keeps TL072 bandwidth margin and low absorption, and the parts are local and cheap. |
| Cross-correlation on an STM32 | 45× better than threshold timing, immune to cycle-skip (Figures 19–20). No extra chip. |
| L = 100 mm, 22 mm bore | FiO₂ accuracy is independent of L. 100 mm gives a 3 µs Δt at 30 L/min and 34 dB SNR. The flow stays laminar up to about 38 L/min, and 22 mm matches standard breathing-circuit fittings. |
| Thermistor: glass bead (clinical) | It is the one part that moves the error: lag is 71 % of the M2 variance (Figures 4, 10, 11), and τ ≈ 6 s still air is the line for ±2 pp. It is also the best value in the configurator (Figures 21–23). |
| Lag, length, humidity, argon and k(Re) compensation | Each removes a term the hardware cannot: lag (1.85 pp), PLA expansion (0.83 pp), humidity (up to 3.8 pp), argon (up to 8.9 pp), flow profile (up to 19 % of flow). All of it is software. |
| Air calibration at start-up | It cancels the R25 offset and sets L. |

**Verdict:**
- **The Milestone 2 prototype (±2.19 pp) meets the ±5 pp prototype target with margin.** That holds over the full operating range (1.8–3.2 pp) and in breathing conditions (1.0 pp breath-averaged).
- **The clinical target needs a better temperature measurement, not a better acoustic one.** With a glass-bead thermistor and software compensation, the same acoustic hardware reaches ±0.35 pp. The cheapest warning-free build under 1,500 EGP that meets ±2 pp costs 618 EGP.

### 9.3 Limitations of the model

- **Ultrasound:**
  - Absorption is approximated as 1.3 dB/m at 40 kHz, scaling as f^1.5.
  - SNR falls as 10·log₁₀(L/100 mm), which assumes partial guiding by the tube.
- **Timing:** jitter uses the Cramér–Rao bound for cross-correlation (checked against simulation within 25 %) and noise/slope estimates for the other methods.
- **Compensation residuals are assumptions:**
  - lag compensation, 15 %;
  - length compensation, 10 % α uncertainty;
  - RH sensor, ±3 %RH;
  - k(Re), 1 %.
- **Breath simulator:** a first-order thermal model of the gas at the sensor, with ventilator settings chosen to be representative. It does not model a patient.
- **Prices:** imported parts and some local mechanical parts are estimates, flagged in the parts library.
- **Validation:** none of this replaces bench validation against a reference oxygen analyser, which is the next milestone.

---

## Reproducing any figure

1. Open the studio and load a preset: Milestone 2, Clinical, or Low-cost Egypt.
2. Go to the page named in the caption and set the swept variable and range from the table in Section 2.
3. Press **Capture for report** for the PNG and **CSV** for the data.

The design is stored in the URL, so a link reproduces the exact view.
