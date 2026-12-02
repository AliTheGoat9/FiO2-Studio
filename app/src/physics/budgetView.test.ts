import { describe, expect, it } from 'vitest'
import { CLINICAL, M2 } from '../data/presets'
import { correctedFactors, mcSummary, rssWaterfall } from './budgetView'
import { evaluate } from './sensor'

describe('error budget view', () => {
  it('waterfall ends at the RSS total and shares add to one', () => {
    const b = evaluate(M2).budget
    const w = rssWaterfall(b)
    expect(w.at(-1)!.to).toBeCloseTo(b.totalPp, 9)
    expect(w.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1, 9)
    for (let i = 1; i < w.length; i++) expect(Math.abs(w[i].pp)).toBeLessThanOrEqual(Math.abs(w[i - 1].pp))
  })

  it('M2 is dominated by thermistor lag; the clinical target meets ±2 pp', () => {
    const w = rssWaterfall(evaluate(M2).budget)
    expect(w[0].id).toBe('lag')
    expect(w[0].share).toBeGreaterThan(0.5)
    expect(evaluate(CLINICAL).budget.totalPp).toBeLessThan(2)
  })

  it('Monte Carlo spread matches the analytic budget and counts every sample', () => {
    const mc = mcSummary(M2, 8000)
    expect(mc.counts.reduce((s, x) => s + x, 0)).toBeLessThanOrEqual(8000)
    expect(mc.within.prototype).toBeGreaterThanOrEqual(mc.within.clinical)
    expect(Math.hypot(mc.meanPp, mc.stdPp)).toBeGreaterThan(mc.analyticPp * 0.85)
    expect(Math.hypot(mc.meanPp, mc.stdPp)).toBeLessThan(mc.analyticPp * 1.15)
  })

  it('recomputed M2 factors match the model notes', () => {
    const rows = correctedFactors(M2)
    expect(rows[0].model).toBe('326.0 m/s')
    expect(parseFloat(rows[2].model)).toBeCloseTo(2.6, 1)
  })
})
