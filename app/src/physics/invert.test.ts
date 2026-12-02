import { describe, expect, it } from 'vitest'
import { DRY_AIR, SOURCE, density, gasOf, speedOfSound, viscosity } from './gas'
import { fio2FromC, sensitivityPerRelC2 } from './invert'
import {
  deltaT,
  invertCV,
  meanVelocity,
  profileFactor,
  regimeOf,
  reynolds,
  transitTimes,
} from './tof'

const pureModel = { source: SOURCE.pure, xH2O: 0 }

describe('FiO2 inversion', () => {
  it('round trip: c(FiO2) → FiO2 to 1e-6 pp across 21–100 %', () => {
    for (const fio2 of [0.2095, 0.3, 0.5, 0.8, 1]) {
      const c = speedOfSound(gasOf({ fio2, source: 'pure', rh: 0, tempC: 30, pressureKPa: 101.325 }), 30)
      expect(Math.abs(fio2FromC(c, 30, pureModel).fio2 - fio2) * 100).toBeLessThan(1e-6)
    }
  })

  it('sensitivity: 1 % error in c² ≈ 7.5–8 pp of FiO2 (M2 used 10)', () => {
    // s is FiO2 (fraction) per unit δ(c²)/c², so 1 % → s × 0.01 × 100 pp = s pp.
    const s = sensitivityPerRelC2(0.5, 20, pureModel)
    expect(s).toBeGreaterThan(7.5)
    expect(s).toBeLessThan(8)
  })

  it('1 K temperature error ≈ 2.6 pp (M2 said 3.2)', () => {
    const c = speedOfSound(gasOf({ fio2: 0.5, source: 'pure', rh: 0, tempC: 20, pressureKPa: 101.325 }), 20)
    const err = (fio2FromC(c, 21, pureModel).fio2 - 0.5) * 100
    expect(Math.abs(err)).toBeGreaterThan(2.5)
    expect(Math.abs(err)).toBeLessThan(2.8)
  })

  it('concentrator gas read with a pure-O2 model reads high (argon looks like extra O2)', () => {
    const g = gasOf({ fio2: 0.9, source: 'concentrator', rh: 0, tempC: 20, pressureKPa: 101.325 })
    const read = fio2FromC(speedOfSound(g, 20), 20, pureModel).fio2
    expect(read).toBeGreaterThan(0.9)
    // argon-aware model removes the bias
    const fixed = fio2FromC(speedOfSound(g, 20), 20, { source: SOURCE.concentrator, xH2O: 0 }).fio2
    expect(fixed).toBeCloseTo(0.9, 9)
  })

  it('air reads 20.95 %', () => {
    expect(fio2FromC(speedOfSound(DRY_AIR, 25), 25, pureModel).fio2).toBeCloseTo(0.2095, 9)
  })
})

describe('time of flight', () => {
  it('c and v round trip exactly', () => {
    const { td, tu } = transitTimes(0.1, 340, 5.3)
    const { c, v } = invertCV(0.1, td, tu)
    expect(c).toBeCloseTo(340, 9)
    expect(v).toBeCloseTo(5.3, 9)
  })

  it('120 L/min in a 22 mm bore: v ≈ 5.3 m/s and Δt ≈ 9 µs over 100 mm', () => {
    const v = meanVelocity(120, 22)
    expect(v).toBeCloseTo(5.26, 2)
    const dt = deltaT(0.1, 343.2, v)
    expect(dt * 1e6).toBeGreaterThan(8.5)
    expect(dt * 1e6).toBeLessThan(9.5)
  })

  it('Reynolds: ≈ 320 (laminar) at 5 L/min, ≈ 7 700 (turbulent) at 120 L/min', () => {
    const rho = density(DRY_AIR, 20, 101.325)
    const mu = viscosity(DRY_AIR, 20)
    const reLo = reynolds(meanVelocity(5, 22), 22, rho, mu)
    const reHi = reynolds(meanVelocity(120, 22), 22, rho, mu)
    expect(reLo).toBeGreaterThan(290)
    expect(reLo).toBeLessThan(350)
    expect(reHi).toBeGreaterThan(7000)
    expect(reHi).toBeLessThan(8500)
    expect(regimeOf(reLo)).toBe('laminar')
    expect(regimeOf(reHi)).toBe('turbulent')
  })

  it('profile factor: 4/3 laminar, ≈ 1.07 turbulent, continuous through transition', () => {
    expect(profileFactor(500)).toBeCloseTo(4 / 3, 9)
    expect(profileFactor(20000)).toBeGreaterThan(1.05)
    expect(profileFactor(20000)).toBeLessThan(1.09)
    expect(Math.abs(profileFactor(2300.01) - profileFactor(2299.99))).toBeLessThan(1e-4)
    expect(Math.abs(profileFactor(3999.99) - profileFactor(4000.01))).toBeLessThan(1e-4)
  })
})
