import { PARAM_BY_KEY, type NumericKey } from './params'
import { evaluate, type Evaluation } from './sensor'
import type { Design } from './types'

/** Named outputs a sweep can plot. */
export const METRICS = {
  totalPp: { label: 'FiO₂ error (RSS)', unit: 'pp', get: (e: Evaluation) => e.budget.totalPp },
  worstPp: { label: 'FiO₂ worst case', unit: 'pp', get: (e: Evaluation) => e.budget.worstPp },
  randomPp: { label: 'FiO₂ random (1σ)', unit: 'pp', get: (e: Evaluation) => e.budget.randomPp },
  biasPp: { label: 'FiO₂ bias', unit: 'pp', get: (e: Evaluation) => e.budget.biasPp },
  timingPp: {
    label: 'Timing contribution',
    unit: 'pp',
    get: (e: Evaluation) => Math.abs(e.budget.contributions.find((c) => c.id === 'timing')?.pp ?? 0),
  },
  lagPp: {
    label: 'Lag contribution',
    unit: 'pp',
    get: (e: Evaluation) => Math.abs(e.budget.contributions.find((c) => c.id === 'lag')?.pp ?? 0),
  },
  flowErrPct: {
    label: 'Flow error',
    unit: '%',
    get: (e: Evaluation) => (e.ctx.d.flowLpm > 0 ? (e.flow.errorLpm / e.ctx.d.flowLpm) * 100 : 0),
  },
  sigmaTns: { label: 'Timing σ per reading', unit: 'ns', get: (e: Evaluation) => e.ctx.sigmaTRead * 1e9 },
  snrDb: { label: 'Received SNR', unit: 'dB', get: (e: Evaluation) => e.ctx.snrDb },
  tauS: { label: 'Thermistor τ at this flow', unit: 's', get: (e: Evaluation) => e.ctx.tau },
  dtNs: { label: 'Up/down Δt', unit: 'ns', get: (e: Evaluation) => e.flow.dtNs },
} as const

export type MetricKey = keyof typeof METRICS

export function linspace(a: number, b: number, n: number): number[] {
  if (n < 2) return [a]
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1))
}

export interface SweepRow {
  x: number
  values: Record<MetricKey, number>
  /** Worst validity severity at this point. */
  severity: 'ok' | 'info' | 'warn' | 'fail'
}

function rowOf(x: number, e: Evaluation): SweepRow {
  const values = {} as Record<MetricKey, number>
  for (const k of Object.keys(METRICS) as MetricKey[]) values[k] = METRICS[k].get(e)
  const sev = e.issues.some((i) => i.severity === 'fail')
    ? 'fail'
    : e.issues.some((i) => i.severity === 'warn')
      ? 'warn'
      : e.issues.length
        ? 'info'
        : 'ok'
  return { x, values, severity: sev }
}

export function sweep1D(base: Design, key: NumericKey, xs: number[]): SweepRow[] {
  return xs.map((x) => rowOf(x, evaluate({ ...base, [key]: x })))
}

export interface Sweep2D {
  xs: number[]
  ys: number[]
  /** z[iy][ix] */
  z: number[][]
  fail: boolean[][]
}

export function sweep2D(base: Design, kx: NumericKey, xs: number[], ky: NumericKey, ys: number[], metric: MetricKey): Sweep2D {
  const z: number[][] = []
  const fail: boolean[][] = []
  for (const y of ys) {
    const zr: number[] = []
    const fr: boolean[] = []
    for (const x of xs) {
      const e = evaluate({ ...base, [kx]: x, [ky]: y })
      zr.push(METRICS[metric].get(e))
      fr.push(e.issues.some((i) => i.severity === 'fail'))
    }
    z.push(zr)
    fail.push(fr)
  }
  return { xs, ys, z, fail }
}

export interface TornadoBar {
  key: NumericKey
  label: string
  low: number
  high: number
  atLow: number
  atHigh: number
  /** The metric for the unchanged design (the tornado's zero line). */
  base: number
  /** |atHigh − atLow| */
  swing: number
}

/** Change in a metric when each parameter moves across its tornado range, largest first. */
export function tornado(base0: Design, metric: MetricKey = 'totalPp', keys?: NumericKey[]): TornadoBar[] {
  const ks = keys ?? (Object.keys(PARAM_BY_KEY) as NumericKey[]).filter((k) => PARAM_BY_KEY[k].tornado)
  const base = METRICS[metric].get(evaluate(base0))
  const bars = ks.map((key) => {
    const [low, high] = PARAM_BY_KEY[key].tornado ?? [PARAM_BY_KEY[key].min, PARAM_BY_KEY[key].max]
    const atLow = METRICS[metric].get(evaluate({ ...base0, [key]: low }))
    const atHigh = METRICS[metric].get(evaluate({ ...base0, [key]: high }))
    return { key, label: PARAM_BY_KEY[key].label, low, high, atLow, atHigh, base, swing: Math.abs(atHigh - atLow) }
  })
  return bars.sort((a, b) => b.swing - a.swing)
}
