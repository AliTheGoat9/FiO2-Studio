import { gasOf, SOURCE, speedOfSound } from './gas'
import { fio2FromC, sensitivityPerRelC2 } from './invert'
import { context, evaluate, monteCarlo, TIER_PP, type Budget } from './sensor'
import type { Contribution, Design } from './types'

// ── RSS waterfall ─────────────────────────────────────────────────────────

export interface WaterfallStep {
  id: string
  label: string
  kind: Contribution['kind']
  note: string
  /** The source's own error, pp (signed for a bias, 1σ for a random term). */
  pp: number
  /** Running RSS before and after this source is added, pp. */
  from: number
  to: number
  /** Share of the total variance (pp² / total²). */
  share: number
}

/**
 * Build the total up one source at a time, largest first. Errors add as a
 * root sum of squares, so each step shows how much that source raises the
 * running total: big sources dominate and small ones barely move it.
 */
export function rssWaterfall(b: Budget): WaterfallStep[] {
  const total2 = b.totalPp ** 2 || 1
  const sorted = [...b.contributions].sort((a, c) => Math.abs(c.pp) - Math.abs(a.pp))
  let acc2 = 0
  return sorted.map((c) => {
    const from = Math.sqrt(acc2)
    acc2 += c.pp ** 2
    return {
      id: c.id,
      label: c.label,
      kind: c.kind,
      note: c.note,
      pp: c.pp,
      from,
      to: Math.sqrt(acc2),
      share: c.pp ** 2 / total2,
    }
  })
}

// ── Monte Carlo summary (runs in the worker) ──────────────────────────────

export interface McSummary {
  n: number
  meanPp: number
  stdPp: number
  /** Histogram bin centres and counts, pp. */
  centres: number[]
  counts: number[]
  /** Fraction of readings within each tier's ± limit. */
  within: { prototype: number; clinical: number }
  /** RSS total from the analytic budget, for comparison. */
  analyticPp: number
}

export function mcSummary(d: Design, n = 20000, bins = 61): McSummary {
  const ctx = context(d)
  const { meanPp, stdPp, samples } = monteCarlo(ctx, n)
  const ev = evaluate(d)
  // Range covers the data and both tier limits so the lines are always visible.
  const span = Math.max(TIER_PP.prototype * 1.3, Math.abs(meanPp) + 4 * stdPp)
  const lo = -span
  const w = (2 * span) / bins
  const counts = new Array<number>(bins).fill(0)
  let inP = 0
  let inC = 0
  for (const s of samples) {
    const i = Math.floor((s - lo) / w)
    if (i >= 0 && i < bins) counts[i]++
    if (Math.abs(s) <= TIER_PP.prototype) inP++
    if (Math.abs(s) <= TIER_PP.clinical) inC++
  }
  return {
    n,
    meanPp,
    stdPp,
    centres: counts.map((_, i) => lo + (i + 0.5) * w),
    counts,
    within: { prototype: inP / n, clinical: inC / n },
    analyticPp: ev.budget.totalPp,
  }
}

// ── Milestone 2 factors, recomputed ───────────────────────────────────────

export interface FactorRow {
  quantity: string
  m2: string
  model: string
  why: string
}

/** Numbers Milestone 2 used, next to what the full model gives. */
export function correctedFactors(m2Design: Design): FactorRow[] {
  const pure = { source: SOURCE.pure, xH2O: 0 }
  const cO2 = speedOfSound(SOURCE.pure, 20)
  const s = sensitivityPerRelC2(0.5, 20, pure)
  const c50 = speedOfSound(gasOf({ fio2: 0.5, source: 'pure', rh: 0, tempC: 20, pressureKPa: 101.325 }), 20)
  const perK = Math.abs(fio2FromC(c50, 21, pure).fio2 - 0.5) * 100
  const tau30 = context({ ...m2Design, flowLpm: 30 }).tau
  return [
    { quantity: 'c in pure O₂, 20 °C', m2: '326.5 m/s', model: `${cO2.toFixed(1)} m/s`, why: 'M2 used γ = 1.40; O₂ is 1.395' },
    {
      quantity: 'FiO₂ per 1 % error in c²',
      m2: '10 pp',
      model: `${s.toFixed(1)} pp`,
      why: 'from the full inversion, not a linear blend',
    },
    {
      quantity: 'FiO₂ per 1 K temperature error',
      m2: '3.2 pp',
      model: `${perK.toFixed(1)} pp`,
      why: 'same inversion, at 50 % O₂',
    },
    {
      quantity: 'Thermistor τ at 30 L/min (MF52)',
      m2: '1 s',
      model: `${tau30.toFixed(1)} s`,
      why: `Ranz–Marshall cooling from the datasheet τ = ${m2Design.tauStillS} s in still air`,
    },
    { quantity: 'Constant thermistor offset', m2: 'counted in full', model: 'cancels', why: 'the air calibration absorbs it' },
  ]
}
