import { describe, expect, it } from 'vitest'
import {
  bToleranceError,
  lagCompensate,
  lagResponse,
  ntcResistance,
  ntcTemperature,
  selfHeatingRise,
  tauAt,
  type ThermistorSpec,
} from './thermistor'

/** TDK B57540G1103 glass bead (datasheet: Ø0.8 mm, 0.4 mW/K, τ ≈ 3 s). */
const glassBead: ThermistorSpec = { beadMm: 0.8, dissStillMWperK: 0.4, tauStillS: 3 }

describe('thermistor', () => {
  it('R(T) and T(R) round trip; R(25 °C) = R25', () => {
    expect(ntcResistance(25, 10000, 3625)).toBeCloseTo(10000, 6)
    expect(ntcTemperature(ntcResistance(37, 10000, 3625), 10000, 3625)).toBeCloseTo(37, 9)
  })

  it('B tolerance error is zero at 25 °C and ≈ 0.13 K at 37 °C for ±1 %', () => {
    expect(bToleranceError(25, 0.01)).toBeCloseTo(0, 12)
    expect(Math.abs(bToleranceError(37, 0.01))).toBeGreaterThan(0.11)
    expect(Math.abs(bToleranceError(37, 0.01))).toBeLessThan(0.14)
  })

  it('self-heating: 0.1 mW in still air (0.4 mW/K) → 0.25 K', () => {
    expect(selfHeatingRise(glassBead, 0.1, 0)).toBeCloseTo(0.25, 6)
  })

  it('τ equals the datasheet value in still air and falls with flow', () => {
    expect(tauAt(glassBead, 0)).toBeCloseTo(3, 9)
    const t1 = tauAt(glassBead, 1)
    const t5 = tauAt(glassBead, 5)
    expect(t1).toBeLessThan(3)
    expect(t5).toBeLessThan(t1)
    // M2 assumed τ ≈ 1 s; the model only reaches that at high flow.
    expect(t5).toBeGreaterThan(0.8)
    expect(t5).toBeLessThan(2)
  })

  it('first-order step reaches 63.2 % at t = τ', () => {
    const dt = 0.001
    const n = 3001
    const gas = new Float64Array(n).fill(1)
    const y = lagResponse(gas, dt, 1, 0)
    expect(y[999]).toBeCloseTo(1 - Math.exp(-1), 3)
  })

  it('lag compensation removes most of the ramp error', () => {
    const dt = 0.01
    const n = 2000
    const gas = Float64Array.from({ length: n }, (_, i) => 20 + 0.5 * i * dt) // 0.5 K/s ramp
    const meas = lagResponse(gas, dt, 2, 20)
    const comp = lagCompensate(meas, dt, 2)
    const rawErr = Math.abs(meas[n - 1] - gas[n - 1])
    const compErr = Math.abs(comp[n - 1] - gas[n - 1])
    expect(rawErr).toBeCloseTo(1, 1) // τ × slew = 2 s × 0.5 K/s
    expect(compErr).toBeLessThan(0.1 * rawErr)
  })
})
