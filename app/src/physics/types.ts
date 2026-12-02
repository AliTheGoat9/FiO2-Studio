/**
 * The full description of one sensor design and its operating point.
 * Every page reads and writes this one object. Units are in the names.
 */
export type TimingMethod = 'threshold' | 'xcorr' | 'tdc'
export type O2Source = 'pure' | 'concentrator'

export interface Design {
  // ── Gas and operating point ─────────────────────────────
  /** True dry O2 fraction delivered, 0.21–1. */
  fio2: number
  /** Where the O2 comes from: cylinder/wall (pure) or a concentrator (~93 % O2, ~4.5 % Ar). */
  source: O2Source
  /** Relative humidity of the gas in the sensor, 0–1. */
  rh: number
  /** Gas temperature in the sensor, °C. */
  tempC: number
  /** Absolute pressure, kPa. Speed of sound does not depend on it; density and Re do. */
  pressureKPa: number
  /** Volume flow, L/min. */
  flowLpm: number

  // ── Geometry ─────────────────────────────────────────────
  /** Tube bore, mm. */
  boreMm: number
  /** Acoustic path length between the transducer faces, mm. */
  pathMm: number
  /** Linear thermal expansion of the tube material, 1/K. */
  tubeAlphaPerK: number

  // ── Transducer and analogue front end ──────────────────
  freqKHz: number
  /** Mechanical quality factor of the transducer (sets ring-up time). */
  q: number
  /** Receiver SNR at the 100 mm reference path, dB (peak signal power / noise power). */
  snrRefDb: number
  /** Required analogue gain, dB (for the op-amp bandwidth check). */
  gainDb: number
  /** Gain-bandwidth product of the receiver op-amp, MHz. 0 = integrated AFE (no check). */
  ampGbwMHz: number

  // ── Timing electronics ───────────────────────────────────
  timing: TimingMethod
  /** ADC sample rate, MS/s (xcorr). */
  adcMsps: number
  adcBits: number
  /** Timer clock for threshold capture, MHz. */
  timerMHz: number
  /** TDC single-shot resolution, ps rms (tdc). */
  tdcResPs: number
  /** Number of up/down shot pairs averaged per reading. */
  averaging: number

  // ── Temperature measurement ─────────────────────────────
  /** Bead diameter, mm (sets convective cooling). */
  beadMm: number
  /** Dissipation constant in still air, mW/K. */
  dissStillMWperK: number
  /** Time constant in still air, s. */
  tauStillS: number
  /** R25 tolerance expressed as a temperature offset, K. */
  tempOffsetK: number
  /** B-value tolerance, fraction (0.01 = ±1 %). */
  bTol: number
  /** Readout error (ADC, reference, resistor drift), K, random. */
  readoutK: number
  /** Power dissipated in the thermistor by the excitation, mW. */
  selfHeatMW: number
  /** Rate at which gas temperature changes during use, K/s. */
  gasSlewKps: number
  /** Difference between gas temperature at the thermistor and the path average, K. */
  gradientK: number
  /** Software lag compensation T + τ·dT/dt. */
  lagComp: boolean

  // ── Calibration and compensation ────────────────────────
  /** Temperature at which the in-air zero calibration was done, °C. */
  calTempC: number
  /** Flow at which the flow profile factor was calibrated, L/min. */
  calFlowLpm: number
  /** Apply the profile factor k(Re) instead of the single calibrated k. */
  profileComp: boolean
  /** Correct L for thermal expansion of the tube. */
  lengthComp: boolean
  /** Correct the speed of sound for water vapour using an RH reading. */
  humidityComp: boolean
  /** Inversion knows the source is concentrator gas (argon-aware). */
  argonAware: boolean
}

export interface Contribution {
  id: string
  label: string
  /** Signed FiO2 error in percentage points. Random terms are 1σ. */
  pp: number
  kind: 'random' | 'bias'
  note: string
}

export type Severity = 'info' | 'warn' | 'fail'
export interface ValidityIssue {
  id: string
  severity: Severity
  message: string
}
