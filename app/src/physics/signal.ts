import { gaussian, mulberry32 } from './rng'
import type { TimingMethod } from './types'

/**
 * Received ultrasonic burst and the three ways of timing it.
 *
 * The transducer is a resonator: its received envelope rises and decays with
 * time constant τr = Q/(πf). A gamma envelope (t/τr)²·e^(−t/τr), normalised
 * to a peak of 1, captures that shape. SNR is defined as peak signal power
 * (A²/2) over noise variance.
 */

const ENV_PEAK = 4 * Math.exp(-2) // max of x²e^(−x), at x = 2
/** ∫(x²e^(−x)/ENV_PEAK)² dx = (4!/2⁵)/ENV_PEAK² — the burst's energy in units of τr. */
const ENERGY_TAU = 0.75 / (ENV_PEAK * ENV_PEAK)

export function ringTime(freqHz: number, q: number): number {
  return q / (Math.PI * freqHz)
}

/** Normalised envelope at time s after arrival. */
export function envelope(s: number, tauR: number): number {
  if (s <= 0) return 0
  const x = s / tauR
  return (x * x * Math.exp(-x)) / ENV_PEAK
}

export interface BurstOptions {
  freqHz: number
  q: number
  fs: number
  n: number
  /** Arrival time of the burst within the record, s. */
  arrival: number
  snrDb: number
  amplitude?: number
  seed?: number
}

/** One received record: burst plus white Gaussian noise. */
export function simulateReceived(o: BurstOptions): Float64Array {
  const A = o.amplitude ?? 1
  const tauR = ringTime(o.freqHz, o.q)
  const sigma = A / Math.sqrt(2 * 10 ** (o.snrDb / 10))
  const g = gaussian(mulberry32(o.seed ?? 1))
  const out = new Float64Array(o.n)
  for (let i = 0; i < o.n; i++) {
    const s = i / o.fs - o.arrival
    const sig = s > 0 ? A * envelope(s, tauR) * Math.sin(2 * Math.PI * o.freqHz * s) : 0
    out[i] = sig + sigma * g()
  }
  return out
}

/** Clean burst (no noise) — used as the reference template and for plots. */
export function cleanBurst(o: Omit<BurstOptions, 'snrDb' | 'seed'>): Float64Array {
  return simulateReceived({ ...o, snrDb: 300 })
}

/**
 * Delay of b relative to a by cross-correlation over ±maxLag samples, with
 * parabolic interpolation of the peak. Returns seconds and the correlation
 * curve (for the Signal page).
 */
export function xcorrDelay(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  fs: number,
  maxLag: number,
  centreLag = 0,
): { delay: number; lags: Int32Array; corr: Float64Array } {
  const n = Math.min(a.length, b.length)
  const count = 2 * maxLag + 1
  const lags = new Int32Array(count)
  const corr = new Float64Array(count)
  let best = 0
  for (let k = 0; k < count; k++) {
    const lag = centreLag - maxLag + k
    lags[k] = lag
    let s = 0
    const i0 = Math.max(0, -lag)
    const i1 = Math.min(n, n - lag)
    for (let i = i0; i < i1; i++) s += a[i] * b[i + lag]
    corr[k] = s
    if (s > corr[best]) best = k
  }
  let frac = 0
  if (best > 0 && best < count - 1) {
    const y0 = corr[best - 1]
    const y1 = corr[best]
    const y2 = corr[best + 1]
    const den = y0 - 2 * y1 + y2
    if (den !== 0) frac = (0.5 * (y0 - y2)) / den
  }
  return { delay: (lags[best] + frac) / fs, lags, corr }
}

/** First crossing of an absolute threshold, linearly interpolated, s. */
export function thresholdArrival(x: ArrayLike<number>, fs: number, threshold: number): number {
  for (let i = 1; i < x.length; i++) {
    if (x[i - 1] < threshold && x[i] >= threshold) {
      const frac = (threshold - x[i - 1]) / (x[i] - x[i - 1])
      return (i - 1 + frac) / fs
    }
  }
  return NaN
}

// ── Analytic timing jitter (what the error budget uses) ─────────────────

export interface TimingInputs {
  method: TimingMethod
  freqHz: number
  q: number
  /** Received SNR, linear power ratio. */
  snr: number
  fs: number
  adcBits: number
  timerHz: number
  tdcResS: number
  /** Threshold as a fraction of the peak amplitude. */
  thresholdFrac?: number
}

/** ADC quantisation as an SNR limit, peak at 80 % of half full scale. */
export function quantisationSnr(bits: number): number {
  const A = 0.8 * 2 ** (bits - 1) // in LSB
  return (A * A) / 2 / (1 / 12)
}

/** Combine independent noise sources expressed as SNRs. */
export function combineSnr(...snrs: number[]): number {
  return 1 / snrs.reduce((s, x) => s + 1 / x, 0)
}

/**
 * 1σ single-shot timing error of one transit time, s.
 *
 * xcorr: Cramér–Rao bound for a narrowband pulse, σ² = σn²/((2πf)²·Σs²),
 *   doubled because both records are noisy. Σs² = fs·(A²/2)·E·τr.
 * threshold: σ = σn / slope at the crossing, slope ≈ 2πf·(thr·A), plus the
 *   capture timer's quantisation 1/(f_timer√12).
 * tdc: like threshold but on zero crossings near the peak (slope 2πf·0.8A),
 *   averaged over 5 stops, plus the TDC's own resolution.
 */
export function timingSigma(t: TimingInputs): number {
  const w = 2 * Math.PI * t.freqHz
  const tauR = ringTime(t.freqHz, t.q)
  if (t.method === 'xcorr') {
    const snr = combineSnr(t.snr, quantisationSnr(t.adcBits))
    const sumS2overNoise = snr * t.fs * ENERGY_TAU * tauR
    return Math.sqrt(2 / sumS2overNoise) / w
  }
  if (t.method === 'threshold') {
    const thr = t.thresholdFrac ?? 0.3
    const noise = 1 / (w * thr * Math.sqrt(2 * t.snr))
    const quant = 1 / (t.timerHz * Math.sqrt(12))
    return Math.hypot(noise, quant)
  }
  const stops = 5
  const noise = 1 / (w * 0.8 * Math.sqrt(2 * t.snr)) / Math.sqrt(stops)
  return Math.hypot(noise, t.tdcResS)
}

/**
 * How much the received amplitude may change before a threshold detector
 * jumps to the neighbouring cycle (a 1/f "cycle-skip"), as a fraction.
 * Found from the envelope growth over one period at the crossing point.
 */
export function cycleSkipMargin(freqHz: number, q: number, thresholdFrac = 0.3): number {
  const tauR = ringTime(freqHz, q)
  const T = 1 / freqHz
  // time on the rising edge where the envelope equals the threshold
  let s = 0
  while (envelope(s, tauR) < thresholdFrac && s < 2 * tauR) s += T / 200
  const growth = envelope(s + T, tauR) / envelope(s, tauR)
  return Math.min(growth, 1 / (envelope(Math.max(s - T, 1e-12), tauR) / envelope(s, tauR))) - 1
}
