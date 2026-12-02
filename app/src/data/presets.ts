import type { Design } from '../physics/types'

/**
 * Starting designs. Figures come from docs/datasheet-library.md.
 *
 * m2        — the Milestone 2 prototype: 40 kHz Manorshi pair, TL072 receiver,
 *             Black Pill F411 doing cross-correlation, MF52 epoxy NTC, PLA tube.
 * clinical  — the upgrade path: same acoustics, TDK glass-bead NTC with pulsed
 *             excitation and lag compensation, aluminium tube with L
 *             compensation, humidity and k(Re) compensation.
 * budget    — cheapest local build: HC-SR04 transducers, threshold timing on a
 *             Blue Pill F103, MF52 NTC.
 */

export const M2: Design = {
  fio2: 0.6,
  source: 'pure',
  rh: 0,
  tempC: 30,
  pressureKPa: 101.325,
  flowLpm: 30,

  boreMm: 22,
  pathMm: 100,
  tubeAlphaPerK: 68e-6, // PLA

  freqKHz: 40,
  q: 15, // Manorshi MSO-P1040H07T, Q ≈ 15–20
  snrRefDb: 34,
  gainDb: 30,
  ampGbwMHz: 3, // TL072

  timing: 'xcorr',
  adcMsps: 2.4, // STM32F411
  adcBits: 12,
  timerMHz: 100,
  tdcResPs: 55,
  averaging: 8,

  beadMm: 2.5, // MF52 epoxy bead
  dissStillMWperK: 2.0,
  tauStillS: 7,
  tempOffsetK: 1.2, // R25 ±5 % (J)
  bTol: 0.01,
  readoutK: 0.1,
  selfHeatMW: 0.27, // 3.3 V across a 10 k divider
  gasSlewKps: 0.2,
  gradientK: 0.3,
  lagComp: false,

  calTempC: 22,
  calFlowLpm: 30,
  profileComp: false,
  lengthComp: false,
  humidityComp: false,
  argonAware: false,
}

export const CLINICAL: Design = {
  ...M2,
  tubeAlphaPerK: 23e-6, // aluminium
  beadMm: 0.8, // TDK B57540G1103 glass bead
  dissStillMWperK: 0.4,
  tauStillS: 3,
  tempOffsetK: 0.24, // R25 ±1 %
  bTol: 0.01,
  readoutK: 0.03,
  selfHeatMW: 0.003, // pulsed excitation, 1 % duty
  gradientK: 0.1,
  lagComp: true,
  profileComp: true,
  lengthComp: true,
  humidityComp: true,
  argonAware: true,
  averaging: 16,
}

export const BUDGET: Design = {
  ...M2,
  snrRefDb: 28, // HC-SR04 transducers: separate TX/RX, not matched
  q: 20,
  timing: 'threshold',
  adcMsps: 1, // STM32F103
  timerMHz: 72,
  averaging: 4,
}

export interface Preset {
  id: 'm2' | 'clinical' | 'budget'
  name: string
  blurb: string
  design: Design
}

export const PRESETS: Preset[] = [
  { id: 'm2', name: 'Our Milestone 2 design', blurb: '40 kHz, cross-correlation on an F411, epoxy NTC.', design: M2 },
  { id: 'clinical', name: 'Clinical target', blurb: 'Glass-bead NTC, lag and length compensation.', design: CLINICAL },
  { id: 'budget', name: 'Low-cost Egypt build', blurb: 'HC-SR04 transducers, threshold timing on a Blue Pill.', design: BUDGET },
]
