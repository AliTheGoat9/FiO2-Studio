import { describe, expect, it } from 'vitest'
import { M2 } from '../data/presets'
import { DEFAULT_ML, ridge, runMlExperiment } from './mlLag'

describe('learned lag correction', () => {
  it('ridge recovers a known linear map', () => {
    const rows: number[][] = []
    const y: number[] = []
    for (let i = 0; i < 200; i++) {
      const a = Math.sin(i)
      const b = Math.cos(3 * i)
      rows.push([1, a, b])
      y.push(0.5 + 2 * a - 3 * b)
    }
    const w = ridge(rows, y, 0)
    expect(w[0]).toBeCloseTo(0.5, 6)
    expect(w[1]).toBeCloseTo(2, 6)
    expect(w[2]).toBeCloseTo(-3, 6)
  })

  it('both learned models beat no correction at the training flows', () => {
    const r = runMlExperiment(M2, DEFAULT_ML)
    expect(r.rms.inRange.learned).toBeLessThan(r.rms.inRange.raw)
    expect(r.rms.inRange.informed).toBeLessThan(r.rms.inRange.raw)
  })

  it('outside the training flows the physics-informed model extrapolates better than the data-only one', () => {
    const r = runMlExperiment(M2, DEFAULT_ML)
    expect(r.rms.outRange.informed).toBeLessThan(r.rms.outRange.learned)
    // the learned τ is in the range of the bead's real τ
    expect(r.learnedTau).toBeGreaterThan(1)
    expect(r.learnedTau).toBeLessThan(8)
  })
})
