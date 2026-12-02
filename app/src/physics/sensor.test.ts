import { describe, expect, it } from 'vitest'
import { BUDGET, CLINICAL, M2 } from '../data/presets'
import { context, evaluate, idealRead, monteCarlo, readFio2 } from './sensor'
import type { Design } from './types'

const at = (patch: Partial<Design>, base = M2) => ({ ...base, ...patch })

describe('measurement chain', () => {
  it('with every error source off, the sensor reads the truth', () => {
    for (const fio2 of [0.21, 0.5, 0.95]) {
      for (const flowLpm of [0, 5, 120]) {
        const ctx = context(at({ fio2, flowLpm, source: 'concentrator', rh: 0.6, argonAware: false }))
        expect(Math.abs(idealRead(ctx) - fio2)).toBeLessThan(1e-9)
      }
    }
  })

  it('FiO2 does not depend on flow (the reciprocal sum cancels v)', () => {
    const a = evaluate(at({ flowLpm: 5 })).readFio2
    const b = evaluate(at({ flowLpm: 120 })).readFio2
    // only self-heating and lag depend on flow (through cooling); timing does not
    const noThermal = (d: Design) => readFio2(context(d), { expansion: true, bTol: true })
    expect(Math.abs(noThermal(at({ flowLpm: 5 })) - noThermal(at({ flowLpm: 120 })))).toBeLessThan(1e-12)
    expect(Number.isFinite(a - b)).toBe(true)
  })

  it('a constant thermistor offset is almost cancelled by the air calibration', () => {
    const ctx = context(M2) // 1.2 K offset
    const withCal = Math.abs(readFio2(ctx, { offset: true }) - M2.fio2) * 100
    expect(withCal).toBeLessThan(0.15) // an uncalibrated 1.2 K would cost about 3 pp
    // and is exactly zero when measuring at the calibration temperature
    const same = context(at({ tempC: M2.calTempC }))
    expect(Math.abs(readFio2(same, { offset: true }) - M2.fio2)).toBeLessThan(1e-9)
  })

  it('argon reads high unless the inversion is argon-aware', () => {
    const plain = evaluate(at({ source: 'concentrator', fio2: 0.9 }))
    const aware = evaluate(at({ source: 'concentrator', fio2: 0.9, argonAware: true }))
    const argon = (e: typeof plain) => e.budget.contributions.find((c) => c.id === 'argon')!.pp
    expect(argon(plain)).toBeGreaterThan(1)
    expect(Math.abs(argon(aware))).toBeLessThan(1e-6)
  })

  it('uncorrected humidity reads low (water vapour is light)', () => {
    const e = evaluate(at({ rh: 0.8, tempC: 37 }))
    expect(e.budget.contributions.find((c) => c.id === 'humidity')!.pp).toBeLessThan(-1)
  })

  it('Monte Carlo agrees with the analytic budget', () => {
    const ctx = context(M2)
    const e = evaluate(M2)
    const mc = monteCarlo(ctx, 4000)
    expect(mc.stdPp / e.budget.randomPp).toBeGreaterThan(0.93)
    expect(mc.stdPp / e.budget.randomPp).toBeLessThan(1.07)
    expect(Math.abs(mc.meanPp - e.budget.biasPp)).toBeLessThan(0.1)
  })

  it('the clinical preset meets ±2 pp, the M2 design meets ±5 pp', () => {
    expect(evaluate(CLINICAL).pass.clinical).toBe(true)
    expect(evaluate(M2).pass.prototype).toBe(true)
  })

  it('threshold timing (budget build) has far more timing error than xcorr', () => {
    const t = (d: Design) => Math.abs(evaluate(d).budget.contributions.find((c) => c.id === 'timing')!.pp)
    expect(t(BUDGET)).toBeGreaterThan(10 * t(M2))
  })

  it('flags an LM358 (1 MHz GBW) as too slow for 30 dB at 40 kHz', () => {
    const issues = evaluate(at({ ampGbwMHz: 1 })).issues
    expect(issues.some((i) => i.id === 'gbw' && i.severity === 'fail')).toBe(true)
    expect(evaluate(M2).issues.some((i) => i.id === 'gbw' && i.severity === 'fail')).toBe(false)
  })
})

describe('flow', () => {
  it('reads correctly at the calibration flow', () => {
    expect(Math.abs(evaluate(M2).flow.biasPct)).toBeLessThan(1e-9)
  })

  // Calibrating at 30 L/min (Re ≈ 1 900, still laminar) and then measuring
  // turbulent flow at 120 L/min: k drops from 4/3 to ≈ 1.07, so the meter
  // under-reads by about 20 %.
  it('single-point calibration in laminar flow under-reads turbulent flow by ~20 %; k(Re) fixes it', () => {
    expect(evaluate(M2).flow.regime).toBe('laminar')
    const turb = evaluate(at({ flowLpm: 120 })).flow
    expect(turb.regime).toBe('turbulent')
    expect(turb.biasPct).toBeLessThan(-15)
    const fixed = evaluate(at({ flowLpm: 120, profileComp: true })).flow
    expect(Math.abs(fixed.biasPct)).toBeLessThan(1.5)
  })
})
