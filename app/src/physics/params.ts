import type { Design } from './types'

/**
 * Metadata for every numeric design parameter. The Lab sliders, the sweep
 * pickers and the tornado chart all read from this list, so ranges and units
 * are defined once.
 *
 * `scale` converts the stored value to the displayed one (e.g. 0.6 → 60 %).
 */
export type NumericKey = {
  [K in keyof Design]: Design[K] extends number ? K : never
}[keyof Design]

export type Group = 'gas' | 'geometry' | 'acoustics' | 'electronics' | 'temperature' | 'calibration'

export interface ParamMeta {
  key: NumericKey
  label: string
  unit: string
  group: Group
  min: number
  max: number
  step: number
  scale?: number
  /** Shown in Basic mode. */
  basic?: boolean
  /** One line for the tooltip: why this setting matters. */
  why: string
  /** Default sweep range (stored units) and tornado low/high, if different from min/max. */
  sweep?: [number, number]
  tornado?: [number, number]
}

export const PARAMS: ParamMeta[] = [
  { key: 'fio2', label: 'Oxygen (FiO₂)', unit: '%', group: 'gas', min: 0.21, max: 1, step: 0.01, scale: 100, basic: true,
    why: 'More oxygen means heavier gas, so sound travels slower.', tornado: [0.3, 0.9] },
  { key: 'flowLpm', label: 'Flow', unit: 'L/min', group: 'gas', min: 0, max: 120, step: 1, basic: true,
    why: 'Flow sets the up/down time difference and changes how fast the thermistor cools.', tornado: [5, 120] },
  { key: 'tempC', label: 'Gas temperature', unit: '°C', group: 'gas', min: 10, max: 45, step: 0.5,
    why: 'Sound speed goes with √T: 1 K of error is about 2.6 pp of FiO₂.', tornado: [22, 40] },
  { key: 'rh', label: 'Humidity', unit: '%RH', group: 'gas', min: 0, max: 1, step: 0.01, scale: 100,
    why: 'Water vapour is light; uncorrected it reads as less oxygen.', tornado: [0, 0.5] },

  { key: 'pathMm', label: 'Path length L', unit: 'mm', group: 'geometry', min: 40, max: 200, step: 1, basic: true,
    why: 'Longer paths make timing errors relatively smaller but cost signal and size.', sweep: [50, 150], tornado: [60, 150] },
  { key: 'boreMm', label: 'Bore', unit: 'mm', group: 'geometry', min: 10, max: 30, step: 0.5,
    why: 'A narrower bore means faster gas: larger Δt but higher Reynolds number.', tornado: [15, 25] },
  { key: 'tubeAlphaPerK', label: 'Tube expansion α', unit: 'ppm/K', group: 'geometry', min: 10e-6, max: 120e-6, step: 1e-6, scale: 1e6,
    why: 'The tube grows with temperature; an uncorrected 1 % change in L² looks like 7.5 pp.', tornado: [23e-6, 68e-6] },

  { key: 'freqKHz', label: 'Frequency', unit: 'kHz', group: 'acoustics', min: 25, max: 250, step: 1, basic: true,
    why: 'Higher frequency sharpens timing but is absorbed faster and needs a faster amplifier.', sweep: [25, 220], tornado: [40, 200] },
  { key: 'q', label: 'Transducer Q', unit: '', group: 'acoustics', min: 3, max: 40, step: 1,
    why: 'High Q rings longer: more energy to correlate but less margin against cycle-skips.', tornado: [8, 25] },
  { key: 'snrRefDb', label: 'SNR at 100 mm', unit: 'dB', group: 'acoustics', min: 5, max: 60, step: 1, basic: true,
    why: 'Signal-to-noise at the receiver; set by drive voltage, transducer and amplifier.', tornado: [20, 45] },
  { key: 'gainDb', label: 'Receiver gain', unit: 'dB', group: 'electronics', min: 0, max: 60, step: 1,
    why: 'Each stage needs GBW ≥ gain × frequency, or the amplifier rolls off.', tornado: [20, 40] },
  { key: 'ampGbwMHz', label: 'Op-amp GBW', unit: 'MHz', group: 'electronics', min: 0, max: 50, step: 0.1,
    why: 'TL072 has 3 MHz; LM358 only 1 MHz.' },

  { key: 'adcMsps', label: 'ADC rate', unit: 'MS/s', group: 'electronics', min: 0.5, max: 5, step: 0.1,
    why: 'More samples per cycle sharpen the cross-correlation peak.', tornado: [1, 4] },
  { key: 'adcBits', label: 'ADC bits', unit: 'bit', group: 'electronics', min: 8, max: 16, step: 1,
    why: 'Quantisation sets a floor on the SNR.', tornado: [10, 12] },
  { key: 'averaging', label: 'Shots averaged', unit: '×', group: 'electronics', min: 1, max: 64, step: 1, basic: true,
    why: 'Averaging N shots divides random timing error by √N but slows the reading.', tornado: [1, 32] },

  { key: 'tauStillS', label: 'Thermistor τ (still air)', unit: 's', group: 'temperature', min: 0.1, max: 15, step: 0.1, basic: true,
    why: 'A slow thermistor lags the gas; lag is the largest error in the M2 design.', sweep: [0.3, 10], tornado: [3, 7] },
  { key: 'beadMm', label: 'Bead diameter', unit: 'mm', group: 'temperature', min: 0.1, max: 5, step: 0.1,
    why: 'Smaller beads cool faster in moving gas.', tornado: [0.8, 2.5] },
  { key: 'readoutK', label: 'Readout noise', unit: 'K', group: 'temperature', min: 0, max: 0.5, step: 0.01,
    why: 'ADC, reference and resistor errors in the temperature reading.', tornado: [0.03, 0.1] },
  { key: 'gradientK', label: 'Temperature gradient', unit: 'K', group: 'temperature', min: 0, max: 1, step: 0.01,
    why: 'The thermistor sees one point; sound averages the whole path.', tornado: [0.1, 0.3] },
  { key: 'gasSlewKps', label: 'Gas temperature slew', unit: 'K/s', group: 'temperature', min: 0, max: 2, step: 0.05,
    why: 'How fast the gas temperature changes; lag error = τ × slew.', tornado: [0.05, 0.5] },
  { key: 'selfHeatMW', label: 'Self-heating power', unit: 'mW', group: 'temperature', min: 0, max: 1, step: 0.001,
    why: 'Excitation warms the bead; the rise changes with flow.', tornado: [0.003, 0.27] },
  { key: 'bTol', label: 'B tolerance', unit: '%', group: 'temperature', min: 0, max: 0.05, step: 0.001, scale: 100,
    why: 'An error in B makes the temperature wrong away from 25 °C.' },
  { key: 'tempOffsetK', label: 'R25 tolerance', unit: 'K', group: 'temperature', min: 0, max: 3, step: 0.01,
    why: 'A constant offset, almost fully removed by the air calibration.' },

  { key: 'calTempC', label: 'Calibration temperature', unit: '°C', group: 'calibration', min: 10, max: 40, step: 0.5,
    why: 'Errors that drift with temperature grow with distance from this point.' },
  { key: 'calFlowLpm', label: 'Calibration flow', unit: 'L/min', group: 'calibration', min: 1, max: 120, step: 1,
    why: 'The flow profile factor is set here; other regimes read wrong unless k(Re) is applied.' },
]

export const PARAM_BY_KEY = Object.fromEntries(PARAMS.map((p) => [p.key, p])) as Record<NumericKey, ParamMeta>

export function displayValue(key: NumericKey, stored: number): number {
  return stored * (PARAM_BY_KEY[key].scale ?? 1)
}
