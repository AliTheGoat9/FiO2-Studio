import { describe, expect, it } from 'vitest'
import { CLINICAL, M2 } from '../data/presets'
import { DEFAULT_BREATH, inspFlow, simulateBreath, stepResponse } from './breath'

describe('breath simulator', () => {
  it('flow patterns start at the peak (square, decelerating) or zero (sine)', () => {
    expect(inspFlow('square', 50, 0.3, 1)).toBe(50)
    expect(inspFlow('decelerating', 50, 0, 1)).toBe(50)
    expect(inspFlow('decelerating', 50, 1, 1)).toBeCloseTo(15)
    expect(inspFlow('sine', 50, 0, 1)).toBeCloseTo(0)
  })

  it('true FiO2 reaches the new set value after the step', () => {
    const r = simulateBreath(M2, DEFAULT_BREATH)
    const n = r.t.length
    expect(r.fio2True[0]).toBeCloseTo(DEFAULT_BREATH.fio2From, 6)
    expect(Math.abs(r.fio2True[n - 1] - DEFAULT_BREATH.fio2To)).toBeLessThan(0.01)
  })

  it('tidal volume is the integral of the flow pattern', () => {
    const s = { ...DEFAULT_BREATH, pattern: 'square' as const, biasLpm: 0 }
    const r = simulateBreath(M2, s)
    const Ti = 60 / s.rrBpm / (1 + s.ieRatio)
    expect(Math.abs(r.stats.vtTrueMl / ((s.peakLpm / 60) * Ti * 1000) - 1)).toBeLessThan(0.02)
  })

  it('thermistor τ is shorter at high flow', () => {
    const lo = stepResponse(M2, 5, 22, 30, 10)
    const hi = stepResponse(M2, 60, 22, 30, 10)
    expect(hi.tau).toBeLessThan(lo.tau)
  })

  it('lag compensation and a fast bead cut the breath-to-breath FiO2 error', () => {
    const m2 = simulateBreath(M2, DEFAULT_BREATH).stats
    const cl = simulateBreath(CLINICAL, DEFAULT_BREATH).stats
    expect(m2.rmsCompPp).toBeLessThan(m2.rmsRawPp)
    expect(cl.rmsCompPp).toBeLessThan(m2.rmsCompPp)
    // averaging over a breath removes most of the in-breath swing
    expect(m2.breathRawPp).toBeLessThan(m2.rmsRawPp)
  })
})
