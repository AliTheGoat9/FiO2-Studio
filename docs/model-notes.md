# Physics model — assumptions and findings

The physics core lives in `app/src/physics/` and is covered by 56 Vitest tests (`npm test` in `app/`). This page records what the model assumes and what it found, for the Milestone 3 results and discussion.

## Measurement chain (`sensor.ts`)

1. **True gas:** dry air blended with the O₂ source (pure, or concentrator gas at 93 % O₂ / 4.5 % Ar / 2.5 % N₂), plus water vapour from RH (Magnus formula).
2. **Speed of sound:** c = √(γRT/M), with γ mixed through molar heat capacities rather than linearly.
3. **Calibration:** at start-up in dry air at `calTempC`, the sensor solves for L from the known c of air at the temperature it *reads*.
4. **Measurement:**
   - The thermistor reading carries offset, B-tolerance, self-heating, lag, gradient and readout errors.
   - The tube expands by α·ΔT.
   - c comes from the sum of reciprocal transit times, so flow cancels exactly.
5. **Inversion:** bisection on the source fraction, assuming dry air plus pure O₂. It can be made argon-aware and humidity-aware.

Each error source is a switch on this one chain. The error budget turns on one source at a time; the Monte Carlo turns them all on at once. The test suite checks that the two agree (σ within 7 %, mean within 0.1 pp).

**Totals:**
- Total = RSS of all contributions. This is the Milestone 2 method.
- Worst case = |Σ bias| + 2σ.

## Corrections to Milestone 2

| Quantity | Milestone 2 | Model | Why |
|---|---|---|---|
| c in O₂, 20 °C | 326.5 m/s | 326.0 m/s | M2 used γ = 1.40; O₂ is 1.395 |
| FiO₂ per 1 % error in c² | 10 pp | 7.5 pp | from the full inversion |
| FiO₂ per 1 K temperature error | 3.2 pp | 2.6 pp | same |
| Thermistor τ | 1 s | 3 s still air, 1.6 s at 30 L/min (glass bead); 3.7 s for the MF52 | Ranz–Marshall cooling, fitted to datasheet τ and δ |

## Findings

- **A constant thermistor offset cancels.** The air calibration absorbs it. With the MF52's ±1.2 K, only 0.08 pp is left when measuring 8 K away from the calibration temperature. What matters is error that *changes* between calibration and use: lag, B tolerance, gradients, self-heating vs flow, and tube expansion.
- **Thermistor lag dominates the M2 design:** 1.85 of its 2.19 pp. Cross-correlation timing contributes only 0.005 pp.
- **Uncorrected humidity is the single biggest sensitivity** in the tornado chart: 3.8 pp swing from 0 to 50 %RH at 30 °C. Water vapour is light, so it reads as less O₂.
- **Argon:** concentrator gas read with a pure-O₂ model reads high, because argon is heavy and looks like extra O₂. An argon-aware inversion removes this.
- **The PLA tube costs about 0.8 pp** at 8 K from the calibration temperature (α = 68 ppm/K). Aluminium, or L compensation, removes most of it.
- **Flow profile:**
  - At 30 L/min, Re ≈ 1 800: still laminar, k = 4/3.
  - At 120 L/min the flow is turbulent and k ≈ 1.07, so a single-point calibration under-reads by about 20 %, and Δt grows only 3.2× for a 4× flow increase.
  - A k(Re) correction fixes it.
- **Threshold timing** (low-cost build) is about 130× noisier than cross-correlation at the same SNR, and is exposed to 25 µs cycle-skips. With cross-correlation, the acoustics and MCU barely matter.
- **Configurator:**
  - Of the Egypt-only parts, the cheapest valid build is about 410 EGP at 2.2 pp. No local part fixes the temperature error, so the local upgrade path stops after PLA → aluminium.
  - The best value is the imported TDK glass-bead NTC: 558 EGP total for 1.44 pp.
- **LM358 is rejected.** It has 1 MHz GBW, against about 1.26 MHz needed for 30 dB at 40 kHz. The TL072 (3 MHz) passes.

## Approximations (state these in the report)

- Ultrasound absorption is approximately 1.3 dB/m at 40 kHz, scaling as f^1.5. SNR falls as 10·log10(L/100 mm), assuming partial guiding by the tube.
- Timing jitter uses the Cramér–Rao bound for cross-correlation, which the simulation confirms within 25 %. Threshold and TDC jitter use noise/slope estimates.
- Residuals assumed for compensations:
  - lag compensation: 15 % of the lag error (τ known to about 15 %);
  - length compensation: 10 % α uncertainty;
  - RH sensor: ±3 %RH;
  - k(Re) correction: 1 %.
- Imported part prices and some local mechanical prices are estimates, and are flagged in the parts library.
