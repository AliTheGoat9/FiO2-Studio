import { simulateBreath, type BreathRun, type BreathSettings, type FlowPattern, DEFAULT_BREATH } from './breath'
import { SOURCE } from './gas'
import { fio2FromC } from './invert'
import { mulberry32 } from './rng'
import { context } from './sensor'
import { tauAt } from './thermistor'
import { meanVelocity } from './tof'
import type { Design } from './types'

/**
 * A learned temperature correction for thermistor lag, against the physics
 * correction T + τ(flow)·dT/dt.
 *
 * The model is ridge regression (linear least squares with a small penalty)
 * from the recent history of the thermistor reading to the gap between the
 * gas temperature and the reading. Two feature sets:
 *
 *  - data only: the reading's last K slopes and the measured flow;
 *  - physics-informed: the same slopes, each also multiplied by τ̂(flow)
 *    from the bead's datasheet and the Ranz–Marshall cooling law.
 *
 * Training and testing data come from the breath simulator, with randomised
 * ventilator settings. Testing at flows outside the training range shows
 * which model extrapolates.
 */

export interface MlSettings {
  /** Peak inspiratory flow range of the training breaths, L/min. */
  trainLo: number
  trainHi: number
  /** Peak flow range of the out-of-range test breaths, L/min. */
  testLo: number
  testHi: number
  /** Number of 24 s training runs. */
  runs: number
  /** Number of past slopes used as features. */
  lags: number
  /** Ridge penalty, log10. */
  log10Lambda: number
  seed: number
}

export const DEFAULT_ML: MlSettings = {
  trainLo: 15,
  trainHi: 40,
  testLo: 60,
  testHi: 120,
  runs: 16,
  lags: 6,
  log10Lambda: -2,
  seed: 3,
}

export type Method = 'raw' | 'physics' | 'learned' | 'informed'
export const METHOD_LABEL: Record<Method, string> = {
  raw: 'No correction',
  physics: 'Physics: T + τ(flow)·dT/dt',
  learned: 'Learned, data only',
  informed: 'Learned, physics-informed',
}

export interface MlResult {
  /** RMS FiO₂ error, pp, on held-out runs at training flows and at higher flows. */
  rms: Record<'inRange' | 'outRange', Record<Method, number>>
  /** RMS temperature error, K, same split. */
  rmsK: Record<'inRange' | 'outRange', Record<Method, number>>
  /** Effective τ the data-only model learned (sum of slope weights), s. */
  learnedTau: number
  /** τ range seen in training and in the high-flow test, s. */
  tauTrain: [number, number]
  tauTest: [number, number]
  /** Weights: slope lags for the data-only model and the informed model. */
  weights: { learned: number[]; informed: number[] }
  /** One out-of-range test run for plotting: time, true FiO₂ and each method's reading. */
  trace: { t: number[]; truth: number[]; series: Record<Method, number[]> }
  samples: { train: number; test: number }
}

const DT = DEFAULT_BREATH.dt
/** Low-pass on the slopes before they enter any model (matches the physics correction). */
const SMOOTH_S = 0.2

function randomRun(rand: () => number, lo: number, hi: number, seed: number): BreathSettings {
  const patterns: FlowPattern[] = ['square', 'decelerating', 'sine']
  const tIn = 22 + rand() * 6
  const f = 0.3 + rand() * 0.6
  return {
    ...DEFAULT_BREATH,
    rrBpm: 10 + Math.round(rand() * 15),
    ieRatio: 1.5 + rand() * 1.5,
    peakLpm: lo + rand() * (hi - lo),
    pattern: patterns[Math.floor(rand() * 3)],
    fio2From: f,
    fio2To: f,
    stepAtS: 999,
    tempInspC: tIn,
    tempExpC: tIn + 2 + rand() * 3,
    durationS: 24,
    seed,
  }
}

/** Smoothed slopes of the measured temperature, K/s. */
function slopes(tm: Float64Array): Float64Array {
  const out = new Float64Array(tm.length)
  const a = Math.exp(-DT / SMOOTH_S)
  let d = 0
  for (let i = 1; i < tm.length; i++) {
    const raw = (tm[i] - tm[i - 1]) / DT
    d = raw + (d - raw) * a
    out[i] = d
  }
  return out
}

interface Prepared {
  run: BreathRun
  slope: Float64Array
  tauHat: Float64Array
}

function prepare(d: Design, run: BreathRun): Prepared {
  const spec = context(d).thermistor
  const tauHat = new Float64Array(run.t.length)
  // the firmware's τ̂ from the measured flow (k ≈ 1 assumed)
  for (let i = 0; i < run.t.length; i++) tauHat[i] = tauAt(spec, meanVelocity(Math.max(0, run.flowRead[i]), d.boreMm))
  return { run, slope: slopes(run.tempTherm), tauHat }
}

const SKIP = 50 // first second: initial conditions

function features(p: Prepared, i: number, lags: number, informed: boolean): number[] {
  const step = 5 // 100 ms between lags
  const f: number[] = [1]
  for (let k = 0; k < lags; k++) {
    const s = p.slope[Math.max(0, i - k * step)]
    f.push(informed ? s * p.tauHat[i] : s)
  }
  f.push(p.run.flowRead[i] / 60)
  return f
}

/** Solve (XᵀX + λI)w = Xᵀy by Gaussian elimination with partial pivoting. */
export function ridge(rows: number[][], y: number[], lambda: number): number[] {
  const m = rows[0].length
  const A = Array.from({ length: m }, () => new Float64Array(m + 1))
  for (let r = 0; r < rows.length; r++) {
    const x = rows[r]
    for (let i = 0; i < m; i++) {
      A[i][m] += x[i] * y[r]
      for (let j = i; j < m; j++) A[i][j] += x[i] * x[j]
    }
  }
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < i; j++) A[i][j] = A[j][i]
    if (i > 0) A[i][i] += lambda * rows.length // no penalty on the intercept
  }
  for (let c = 0; c < m; c++) {
    let piv = c
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r
    ;[A[c], A[piv]] = [A[piv], A[c]]
    const d = A[c][c] || 1e-12
    for (let r = 0; r < m; r++) {
      if (r === c) continue
      const f = A[r][c] / d
      if (f === 0) continue
      for (let k = c; k <= m; k++) A[r][k] -= f * A[c][k]
    }
  }
  return Array.from({ length: m }, (_, i) => A[i][m] / (A[i][i] || 1e-12))
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)

export function runMlExperiment(d: Design, s: MlSettings): MlResult {
  const rand = mulberry32(s.seed)
  const model = { source: d.argonAware ? SOURCE[d.source] : SOURCE.pure, xH2O: 0 }
  const make = (lo: number, hi: number, k: number) =>
    Array.from({ length: k }, (_, j) =>
      prepare(d, simulateBreath(d, randomRun(rand, lo, hi, s.seed * 1000 + j + Math.floor(lo)))),
    )
  const train = make(s.trainLo, s.trainHi, s.runs)
  const testIn = make(s.trainLo, s.trainHi, 4)
  const testOut = make(s.testLo, s.testHi, 4)

  const fit = (informed: boolean) => {
    const X: number[][] = []
    const y: number[] = []
    for (const p of train) {
      for (let i = SKIP; i < p.run.t.length; i += 2) {
        X.push(features(p, i, s.lags, informed))
        y.push(p.run.tempGas[i] - p.run.tempTherm[i])
      }
    }
    return { w: ridge(X, y, 10 ** s.log10Lambda), n: X.length }
  }
  const learned = fit(false)
  const informed = fit(true)

  const estimate = (p: Prepared, i: number, m: Method): number => {
    const tm = p.run.tempTherm[i]
    if (m === 'raw') return tm
    if (m === 'physics') return tm + p.tauHat[i] * p.slope[i]
    const w = m === 'learned' ? learned.w : informed.w
    return tm + dot(w, features(p, i, s.lags, m === 'informed'))
  }
  const methods: Method[] = ['raw', 'physics', 'learned', 'informed']
  const score = (set: Prepared[]) => {
    const pp = {} as Record<Method, number>
    const k = {} as Record<Method, number>
    for (const m of methods) {
      let se = 0
      let sk = 0
      let n = 0
      for (const p of set) {
        for (let i = SKIP; i < p.run.t.length; i += 3) {
          const tEst = estimate(p, i, m)
          const f = fio2FromC(p.run.cMeas[i], tEst, model).fio2
          se += ((f - p.run.fio2True[i]) * 100) ** 2
          sk += (tEst - p.run.tempGas[i]) ** 2
          n++
        }
      }
      pp[m] = Math.sqrt(se / n)
      k[m] = Math.sqrt(sk / n)
    }
    return { pp, k, n: set.reduce((a, p) => a + Math.floor((p.run.t.length - SKIP) / 3), 0) }
  }
  const sIn = score(testIn)
  const sOut = score(testOut)

  const range = (set: Prepared[]): [number, number] => {
    let lo = Infinity
    let hi = 0
    for (const p of set)
      for (const v of p.tauHat) {
        lo = Math.min(lo, v)
        hi = Math.max(hi, v)
      }
    return [lo, hi]
  }

  // trace: the first out-of-range run, every other sample over the last 8 s
  const p = testOut[0]
  const t: number[] = []
  const truth: number[] = []
  const series = { raw: [], physics: [], learned: [], informed: [] } as Record<Method, number[]>
  const n = p.run.t.length
  for (let i = n - Math.round(8 / DT); i < n; i += 2) {
    t.push(p.run.t[i])
    truth.push(p.run.fio2True[i] * 100)
    for (const m of methods) series[m].push(fio2FromC(p.run.cMeas[i], estimate(p, i, m), model).fio2 * 100)
  }

  const slopeW = (w: number[]) => w.slice(1, 1 + s.lags)
  return {
    rms: { inRange: sIn.pp, outRange: sOut.pp },
    rmsK: { inRange: sIn.k, outRange: sOut.k },
    learnedTau: slopeW(learned.w).reduce((a, b) => a + b, 0),
    tauTrain: range(train),
    tauTest: range(testOut),
    weights: { learned: slopeW(learned.w), informed: slopeW(informed.w) },
    trace: { t, truth, series },
    samples: { train: learned.n, test: sIn.n + sOut.n },
  }
}
