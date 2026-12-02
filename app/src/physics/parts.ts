import { FIXED_COST_EGP, PART_BY_ID, SLOTS, partsFor, type Part, type Slot } from '../data/parts'
import { evaluate, type Evaluation } from './sensor'
import type { Design, TimingMethod } from './types'

/** One part id per slot. */
export type Build = Record<Slot, string>

export interface BuildResult {
  build: Build
  design: Design
  costEgp: number
  /** Any part is an estimated import price. */
  estimated: boolean
  egyptOnly: boolean
  errorPp: number
  timing: TimingMethod
  valid: boolean
  /** Why it is invalid (first failing check). */
  reason?: string
  evaluation: Evaluation
}

function timingFor(parts: Part[], freqKHz: number, adcMsps: number): TimingMethod {
  if (parts.some((p) => p.slot === 'tdc' && p.id !== 'notdc')) return 'tdc'
  return (adcMsps * 1000) / freqKHz >= 4 ? 'xcorr' : 'threshold'
}

/**
 * Turn a build into a design. Operating conditions (gas, flow, temperature)
 * and firmware choices (compensations) come from `base`; hardware comes from
 * the parts.
 */
export function applyBuild(base: Design, build: Build): Design {
  const parts = SLOTS.map(({ slot }) => PART_BY_ID[build[slot]])
  let d: Design = { ...base }
  for (const p of parts) {
    const patch = Object.fromEntries(Object.entries(p.patch).filter(([, v]) => v !== undefined))
    d = { ...d, ...patch }
  }
  const driver = PART_BY_ID[build.driver]
  d.snrRefDb += driver.snrDeltaDb ?? 0
  d.timing = timingFor(parts, d.freqKHz, d.adcMsps)
  return d
}

export function costOf(build: Build): number {
  return FIXED_COST_EGP + SLOTS.reduce((s, { slot }) => s + PART_BY_ID[build[slot]].priceEgp, 0)
}

export function evaluateBuild(base: Design, build: Build): BuildResult {
  const design = applyBuild(base, build)
  const evaluation = evaluate(design)
  const fail = evaluation.issues.find((i) => i.severity === 'fail')
  const parts = SLOTS.map(({ slot }) => PART_BY_ID[build[slot]])
  return {
    build,
    design,
    costEgp: costOf(build),
    estimated: parts.some((p) => p.estimated && p.availability === 'import'),
    egyptOnly: parts.every((p) => p.availability === 'egypt'),
    errorPp: evaluation.budget.totalPp,
    timing: design.timing,
    valid: !fail,
    reason: fail?.message,
    evaluation,
  }
}

/** Every combination of one part per slot. */
export function enumerateBuilds(egyptOnly = false): Build[] {
  let builds: Partial<Build>[] = [{}]
  for (const { slot } of SLOTS) {
    const next: Partial<Build>[] = []
    for (const b of builds) for (const p of partsFor(slot, egyptOnly)) next.push({ ...b, [slot]: p.id })
    builds = next
  }
  return builds as Build[]
}

/**
 * Lower cost and lower error both win. Returns the non-dominated set, sorted
 * by cost. A point only joins the front if it improves on the previous one by
 * at least `minGainPp`, so paying more for a 0.01 pp gain does not clutter it.
 */
export function paretoFront<T extends { costEgp: number; errorPp: number }>(points: T[], minGainPp = 0.02): T[] {
  const sorted = [...points].sort((a, b) => a.costEgp - b.costEgp || a.errorPp - b.errorPp)
  const front: T[] = []
  let best = Infinity
  for (const p of sorted) {
    if (p.errorPp < best - (front.length ? minGainPp : 0)) {
      front.push(p)
      best = p.errorPp
    }
  }
  return front
}

export type Priority = 'cheapest' | 'accurate'

type Rankable = { valid: boolean; costEgp: number; errorPp: number }

export interface Recommendation<T extends Rankable = BuildResult> {
  pick?: T
  /** Cheapest build that meets the accuracy target, ignoring the budget. */
  cheapestMeetingTarget?: T
  /** Most accurate build within the budget, ignoring the target. */
  bestWithinBudget?: T
}

export function recommend<T extends Rankable>(
  results: T[],
  budgetEgp: number,
  targetPp: number,
  priority: Priority = 'cheapest',
): Recommendation<T> {
  const valid = results.filter((r) => r.valid)
  const meets = valid.filter((r) => r.errorPp <= targetPp)
  const within = valid.filter((r) => r.costEgp <= budgetEgp)
  const both = meets.filter((r) => r.costEgp <= budgetEgp)
  const byCost = (a: T, b: T) => a.costEgp - b.costEgp || a.errorPp - b.errorPp
  const byErr = (a: T, b: T) => a.errorPp - b.errorPp || a.costEgp - b.costEgp
  return {
    pick: [...both].sort(priority === 'cheapest' ? byCost : byErr)[0],
    cheapestMeetingTarget: [...meets].sort(byCost)[0],
    bestWithinBudget: [...within].sort(byErr)[0],
  }
}

export interface UpgradeStep {
  slot: Slot
  from: string
  to: string
  deltaEgp: number
  deltaPp: number
  result: BuildResult
}

/**
 * Greedy upgrade path: from a starting build, repeatedly take the single part
 * swap with the best error reduction per pound, until no swap helps.
 */
export function upgradePath(base: Design, start: Build, egyptOnly = false, maxSteps = 8): UpgradeStep[] {
  const steps: UpgradeStep[] = []
  let current = evaluateBuild(base, start)
  for (let i = 0; i < maxSteps; i++) {
    let best: UpgradeStep | undefined
    let bestScore = 0
    for (const { slot } of SLOTS) {
      for (const p of partsFor(slot, egyptOnly)) {
        if (p.id === current.build[slot]) continue
        const r = evaluateBuild(base, { ...current.build, [slot]: p.id })
        if (!r.valid) continue
        const dPp = current.errorPp - r.errorPp
        const dEgp = r.costEgp - current.costEgp
        if (dPp <= 0.01) continue
        const score = dPp / Math.max(dEgp, 1)
        if (score > bestScore) {
          bestScore = score
          best = { slot, from: current.build[slot], to: p.id, deltaEgp: dEgp, deltaPp: -dPp, result: r }
        }
      }
    }
    if (!best) break
    steps.push(best)
    current = best.result
  }
  return steps
}

// ── slim results for the worker → page hand-off ──────────────────────────

export interface BuildSummary {
  build: Build
  costEgp: number
  errorPp: number
  worstPp: number
  valid: boolean
  reason?: string
  estimated: boolean
  egyptOnly: boolean
  timing: TimingMethod
  /** The three largest error sources, pp (magnitude). */
  top: { label: string; pp: number }[]
  /** Validity warnings (not failures), e.g. marginal SNR. */
  warnings: string[]
}

export function summarise(r: BuildResult): BuildSummary {
  const top = [...r.evaluation.budget.contributions]
    .sort((a, b) => Math.abs(b.pp) - Math.abs(a.pp))
    .slice(0, 3)
    .map((c) => ({ label: c.label, pp: Math.abs(c.pp) }))
  return {
    build: r.build,
    costEgp: r.costEgp,
    errorPp: r.errorPp,
    worstPp: r.evaluation.budget.worstPp,
    valid: r.valid,
    reason: r.reason,
    estimated: r.estimated,
    egyptOnly: r.egyptOnly,
    timing: r.timing,
    top,
    warnings: r.evaluation.issues.filter((i) => i.severity === 'warn').map((i) => i.message),
  }
}

/** Every build evaluated against the base design (operating point and firmware). */
export function scanBuilds(base: Design, egyptOnly = false): BuildSummary[] {
  return enumerateBuilds(egyptOnly).map((b) => summarise(evaluateBuild(base, b)))
}

export interface UpgradeSummary {
  start: BuildSummary
  steps: (Omit<UpgradeStep, 'result'> & { result: BuildSummary })[]
}

/** Upgrade path from the cheapest valid build, in slim form. */
export function upgradeFromCheapest(base: Design, egyptOnly = false): UpgradeSummary | null {
  const all = enumerateBuilds(egyptOnly)
    .map((b) => evaluateBuild(base, b))
    .filter((r) => r.valid)
  if (!all.length) return null
  all.sort((a, b) => a.costEgp - b.costEgp || a.errorPp - b.errorPp)
  const start = all[0]
  const steps = upgradePath(base, start.build, egyptOnly).map((s) => ({ ...s, result: summarise(s.result) }))
  return { start: summarise(start), steps }
}
