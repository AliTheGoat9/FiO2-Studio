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

export interface Recommendation {
  pick?: BuildResult
  /** Cheapest build that meets the accuracy target, ignoring the budget. */
  cheapestMeetingTarget?: BuildResult
  /** Most accurate build within the budget, ignoring the target. */
  bestWithinBudget?: BuildResult
}

export function recommend(results: BuildResult[], budgetEgp: number, targetPp: number, priority: Priority = 'cheapest'): Recommendation {
  const valid = results.filter((r) => r.valid)
  const meets = valid.filter((r) => r.errorPp <= targetPp)
  const within = valid.filter((r) => r.costEgp <= budgetEgp)
  const both = meets.filter((r) => r.costEgp <= budgetEgp)
  const byCost = (a: BuildResult, b: BuildResult) => a.costEgp - b.costEgp || a.errorPp - b.errorPp
  const byErr = (a: BuildResult, b: BuildResult) => a.errorPp - b.errorPp || a.costEgp - b.costEgp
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
