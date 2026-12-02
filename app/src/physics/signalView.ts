import { fio2FromC } from './invert'
import { evaluate, type Context } from './sensor'
import { cleanBurst, cycleSkipMargin, envelope, ringTime, simulateReceived, thresholdArrival, xcorrDelay } from './signal'
import { invertCV, transitTimes } from './tof'
import type { Design, TimingMethod } from './types'

/** Threshold used by the low-cost detector, as a fraction of the expected peak. */
export const THRESHOLD_FRAC = 0.3

// ── one received burst ───────────────────────────────────────────────────

export interface BurstView {
  /** Fine trace for drawing, µs since transmit. */
  t: number[]
  y: number[]
  /** ±envelope on the same axis. */
  env: number[]
  /** What the ADC actually records. */
  sampleT: number[]
  sampleY: number[]
  /** True arrival (downstream), µs. */
  arrivalUs: number
  /** Where a threshold detector fires on this noisy record, µs. */
  thresholdUs: number
  threshold: number
  periodUs: number
  samplesPerCycle: number
}

export function burstView(ctx: Context, seed = 3): BurstView {
  const d = ctx.d
  const f = d.freqKHz * 1000
  const { td } = transitTimes(ctx.L0, ctx.cTrue, ctx.vPath)
  const tauR = ringTime(f, d.q)
  const start = td - 12e-6
  const span = Math.min(tauR * 7, 600e-6) + 15e-6
  const fine = Math.max(40 * f, 2e6)
  const nF = Math.round(span * fine)
  const fsAdc = d.adcMsps * 1e6
  const nA = Math.round(span * fsAdc)
  // Same noise statistics for both, so the samples sit on the drawn trace.
  const yF = simulateReceived({ freqHz: f, q: d.q, fs: fine, n: nF, arrival: td - start, snrDb: ctx.snrDb, seed })
  const yA = simulateReceived({ freqHz: f, q: d.q, fs: fsAdc, n: nA, arrival: td - start, snrDb: ctx.snrDb, seed: seed + 100 })
  const t: number[] = []
  const env: number[] = []
  for (let i = 0; i < nF; i++) {
    const tt = start + i / fine
    t.push(tt * 1e6)
    env.push(envelope(tt - td, tauR))
  }
  const sampleT = Array.from({ length: nA }, (_, i) => (start + i / fsAdc) * 1e6)
  const thrAt = thresholdArrival(yF, fine, THRESHOLD_FRAC)
  return {
    t,
    y: Array.from(yF),
    env,
    sampleT,
    sampleY: Array.from(yA),
    arrivalUs: td * 1e6,
    thresholdUs: (start + thrAt) * 1e6,
    threshold: THRESHOLD_FRAC,
    periodUs: 1e6 / f,
    samplesPerCycle: fsAdc / f,
  }
}

// ── cross-correlation of the two directions ──────────────────────────────

export interface CorrelationView {
  /** Lag axis, ns (upstream minus downstream). */
  lagNs: number[]
  /** Correlation normalised to the peak. */
  corr: number[]
  /** Interpolated peak, ns, and the true Δt, ns. */
  peakNs: number
  trueNs: number
  /** Highest neighbouring peak about one period away, relative to the main peak. */
  sidePeak: number
  sampleNs: number
}

export function correlationView(ctx: Context, seed = 5): CorrelationView {
  const d = ctx.d
  const f = d.freqKHz * 1000
  const fs = d.adcMsps * 1e6
  const { td, tu } = transitTimes(ctx.L0, ctx.cTrue, ctx.vPath)
  const tauR = ringTime(f, d.q)
  const start = td - 12e-6
  const n = Math.round((Math.min(tauR * 7, 600e-6) + 15e-6 + (tu - td)) * fs)
  const common = { freqHz: f, q: d.q, fs, n, snrDb: ctx.snrDb }
  const down = simulateReceived({ ...common, arrival: td - start, seed })
  const up = simulateReceived({ ...common, arrival: tu - start, seed: seed + 1 })
  // Search ±2 periods so the neighbouring peaks show.
  const maxLag = Math.ceil((2.2 * fs) / f)
  const { delay, lags, corr } = xcorrDelay(down, up, fs, maxLag)
  const peak = Math.max(...corr)
  const norm = Array.from(corr, (c) => c / peak)
  // Side peak: the largest local maximum at least half a period from the main one.
  const half = fs / f / 2
  const iMain = norm.indexOf(1)
  let side = 0
  for (let i = 1; i < norm.length - 1; i++) {
    if (Math.abs(i - iMain) < half) continue
    if (norm[i] > norm[i - 1] && norm[i] >= norm[i + 1]) side = Math.max(side, norm[i])
  }
  return {
    lagNs: Array.from(lags, (l) => (l / fs) * 1e9),
    corr: norm,
    peakNs: delay * 1e9,
    trueNs: (tu - td) * 1e9,
    sidePeak: side,
    sampleNs: 1e9 / fs,
  }
}

// ── forced cycle-skip ────────────────────────────────────────────────────

export interface CycleSkipView {
  /** Rising edge of the burst at full and at reduced amplitude, µs. */
  t: number[]
  full: number[]
  reduced: number[]
  threshold: number
  /** Threshold crossings, µs. */
  t1: number
  t2: number
  jumpUs: number
  /** Whole periods skipped (the jump is this many periods plus a small shift). */
  cycles: number
  periodUs: number
  /** Amplitude drop at which this transducer starts to skip, as a fraction. */
  skipAtDrop: number
  skipped: boolean
  /** Cross-correlation on the same two records, ns: it does not jump. */
  xcorrShiftNs: number
  /** FiO₂ and flow read when the downstream transit is late by the jump. */
  fio2Pp: number
  flowLpm: number
  trueFlowLpm: number
}

export function cycleSkipView(ctx: Context, drop: number): CycleSkipView {
  const d = ctx.d
  const f = d.freqKHz * 1000
  const tauR = ringTime(f, d.q)
  const fs = Math.max(80 * f, 4e6)
  const pre = 10e-6
  const span = pre + Math.min(tauR * 4, 300e-6)
  const n = Math.round(span * fs)
  const base = { freqHz: f, q: d.q, fs, n, arrival: pre }
  const full = cleanBurst({ ...base, amplitude: 1 })
  const reduced = cleanBurst({ ...base, amplitude: 1 - drop })
  const a1 = thresholdArrival(full, fs, THRESHOLD_FRAC)
  const a2 = thresholdArrival(reduced, fs, THRESHOLD_FRAC)
  const jump = Number.isFinite(a2) ? a2 - a1 : NaN
  const period = 1 / f
  const skipped = jump > period / 2

  const { td, tu } = transitTimes(ctx.L0, ctx.cTrue, ctx.vPath)
  const late = Number.isFinite(jump) ? jump : 0
  const cv = invertCV(ctx.L0, td + late, tu)
  const fio2 = fio2FromC(cv.c, d.tempC, ctx.model).fio2
  const area = Math.PI * (d.boreMm / 2000) ** 2
  const flowLpm = (cv.v / ctx.k) * area * 60000

  const t0 = (ctx.transit - pre) * 1e6
  const step = Math.max(1, Math.round(n / 1500))
  const t: number[] = []
  const fullD: number[] = []
  const redD: number[] = []
  for (let i = 0; i < n; i += step) {
    t.push(t0 + (i / fs) * 1e6)
    fullD.push(full[i])
    redD.push(reduced[i])
  }
  const m = cycleSkipMargin(f, d.q, THRESHOLD_FRAC)
  return {
    t,
    full: fullD,
    reduced: redD,
    threshold: THRESHOLD_FRAC,
    t1: t0 + a1 * 1e6,
    t2: t0 + a2 * 1e6,
    jumpUs: jump * 1e6,
    cycles: Number.isFinite(jump) ? Math.round(jump / period) : 0,
    periodUs: period * 1e6,
    skipAtDrop: 1 - 1 / (1 + m),
    skipped,
    xcorrShiftNs: xcorrDelay(full, reduced, fs, Math.ceil(fs / f)).delay * 1e9,
    fio2Pp: (fio2 - d.fio2) * 100,
    flowLpm,
    trueFlowLpm: d.flowLpm,
  }
}

// ── the three timing methods side by side ────────────────────────────────

export interface MethodRow {
  method: TimingMethod
  sigmaNs: number
  fio2Pp: number
  skipRisk: boolean
}

export function methodComparison(d: Design): MethodRow[] {
  return (['threshold', 'tdc', 'xcorr'] as TimingMethod[]).map((method) => {
    const ev = evaluate({ ...d, timing: method })
    return {
      method,
      sigmaNs: ev.ctx.sigmaTRead * 1e9,
      fio2Pp: Math.abs(ev.budget.contributions.find((c) => c.id === 'timing')?.pp ?? 0),
      skipRisk: ev.issues.some((i) => i.id === 'cycleskip'),
    }
  })
}
