import { describe, expect, it } from 'vitest'
import {
  DRY_AIR,
  SOURCE,
  blendDry,
  density,
  dryO2,
  gasOf,
  mixture,
  saturationVapourKPa,
  speedOfSound,
} from './gas'

describe('gas mixture model', () => {
  it('dry air: M = 28.96 g/mol, γ = 1.40, c(20 °C) = 343.2 ± 0.3 m/s', () => {
    const m = mixture(DRY_AIR)
    expect(m.M * 1000).toBeCloseTo(28.96, 1)
    expect(m.gamma).toBeCloseTo(1.4, 2)
    expect(Math.abs(speedOfSound(DRY_AIR, 20) - 343.2)).toBeLessThan(0.3)
  })

  it('pure O2 at 20 °C is 326.0 m/s', () => {
    expect(speedOfSound(SOURCE.pure, 20)).toBeCloseTo(326.0, 0)
  })

  it('c scales with √T', () => {
    const ratio = speedOfSound(DRY_AIR, 40) / speedOfSound(DRY_AIR, 0)
    expect(ratio).toBeCloseTo(Math.sqrt(313.15 / 273.15), 9)
  })

  it('concentrator O2 (4.5 % Ar) is slower than pure O2 — argon is heavy', () => {
    expect(speedOfSound(SOURCE.concentrator, 20)).toBeLessThan(speedOfSound(SOURCE.pure, 20))
  })

  it('water vapour speeds sound up (it is light)', () => {
    const wet = gasOf({ fio2: 0.5, source: 'pure', rh: 1, tempC: 37, pressureKPa: 101.325 })
    const dry = gasOf({ fio2: 0.5, source: 'pure', rh: 0, tempC: 37, pressureKPa: 101.325 })
    expect(speedOfSound(wet, 37)).toBeGreaterThan(speedOfSound(dry, 37))
    expect(dryO2(wet)).toBeCloseTo(0.5, 9)
  })

  it('saturation vapour pressure: 2.34 kPa at 20 °C, 6.28 kPa at 37 °C', () => {
    expect(saturationVapourKPa(20)).toBeCloseTo(2.34, 1)
    expect(saturationVapourKPa(37)).toBeCloseTo(6.28, 1)
  })

  it('blend hits the requested FiO2', () => {
    const g = gasOf({ fio2: 0.6, source: 'concentrator', rh: 0, tempC: 20, pressureKPa: 101.325 })
    expect(g.O2).toBeCloseTo(0.6, 9)
    expect(blendDry(0, SOURCE.pure)).toEqual(DRY_AIR)
  })

  it('air density at 20 °C, 1 atm is 1.204 kg/m³', () => {
    expect(density(DRY_AIR, 20, 101.325)).toBeCloseTo(1.204, 2)
  })
})
