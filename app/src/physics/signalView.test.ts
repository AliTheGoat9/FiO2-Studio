import { describe, expect, it } from 'vitest'
import { M2 } from '../data/presets'
import { context } from './sensor'
import { burstView, correlationView, cycleSkipView, methodComparison } from './signalView'

const ctx = context(M2)

describe('signal page views', () => {
  it('the burst starts at the true arrival and the threshold fires after it', () => {
    const b = burstView(ctx)
    expect(b.thresholdUs).toBeGreaterThan(b.arrivalUs)
    // At Q 15 the envelope rises slowly: a 30 % threshold fires about 3 cycles in.
    expect(b.thresholdUs - b.arrivalUs).toBeGreaterThan(2 * b.periodUs)
    expect(b.thresholdUs - b.arrivalUs).toBeLessThan(4 * b.periodUs)
    expect(b.samplesPerCycle).toBeCloseTo(60, 0)
  })

  it('correlation finds Δt to well under a sample, with side peaks one period away', () => {
    const c = correlationView(ctx)
    expect(Math.abs(c.peakNs - c.trueNs)).toBeLessThan(c.sampleNs / 5)
    expect(c.sidePeak).toBeGreaterThan(0.5)
    expect(c.sidePeak).toBeLessThan(1)
  })

  it('a small amplitude drop does nothing; a big one skips one 25 µs period', () => {
    const small = cycleSkipView(ctx, 0.02)
    expect(small.skipped).toBe(false)
    const big = cycleSkipView(ctx, small.skipAtDrop * 1.1)
    expect(big.skipped).toBe(true)
    expect(big.cycles).toBe(1)
    expect(big.jumpUs).toBeGreaterThan(25)
    expect(big.jumpUs).toBeLessThan(25 * 1.25)
    // Cross-correlation sees the same two records as identical in time.
    expect(Math.abs(big.xcorrShiftNs)).toBeLessThan(1)
    // One skipped period is a gross error in both outputs.
    expect(Math.abs(big.fio2Pp)).toBeGreaterThan(50)
    expect(Math.abs(big.flowLpm - big.trueFlowLpm)).toBeGreaterThan(100)
    // A bigger drop skips more periods: the jump is always whole cycles.
    const bigger = cycleSkipView(ctx, 0.6)
    expect(bigger.cycles).toBeGreaterThan(1)
    expect(Math.abs(bigger.jumpUs - bigger.cycles * bigger.periodUs)).toBeLessThan(bigger.periodUs / 4)
  })

  it('threshold timing is the noisiest method and the only one with a skip warning', () => {
    const rows = methodComparison(M2)
    const th = rows.find((r) => r.method === 'threshold')!
    const xc = rows.find((r) => r.method === 'xcorr')!
    expect(th.sigmaNs).toBeGreaterThan(20 * xc.sigmaNs)
    expect(xc.skipRisk).toBe(false)
  })
})
