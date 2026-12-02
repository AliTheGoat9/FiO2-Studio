import { KELVIN } from './constants'

/**
 * NTC thermistor: resistance law, convective cooling, time constant,
 * self-heating and lag compensation.
 */

const T25 = 298.15

/** B-parameter law R(T) = R25·exp(B(1/T − 1/T25)). */
export function ntcResistance(tempC: number, r25: number, B: number): number {
  return r25 * Math.exp(B * (1 / (tempC + KELVIN) - 1 / T25))
}

export function ntcTemperature(R: number, r25: number, B: number): number {
  return 1 / (1 / T25 + Math.log(R / r25) / B) - KELVIN
}

/**
 * Temperature error at T caused by a B-value error δB/B when the firmware
 * uses the nominal B. Zero at 25 °C, growing away from it.
 */
export function bToleranceError(tempC: number, bTol: number): number {
  const T = tempC + KELVIN
  // 1/T_read = 1/T25 + (1/T − 1/T25)(1 + δ) → δT ≈ −T²(1/T − 1/T25)δ
  return -T * T * (1 / T - 1 / T25) * bTol
}

/** Air thermal conductivity, W/(m·K), and kinematic viscosity, m²/s, near room temperature. */
const K_AIR = 0.026
const NU_AIR = 1.6e-5
const PR = 0.71

/**
 * Convective dissipation of a sphere in a gas stream (Ranz–Marshall):
 * Nu = 2 + 0.6·Re^½·Pr^⅓, G = h·A = Nu·k·π·d. W/K.
 */
export function convectiveDissipation(beadMm: number, v: number): number {
  const d = beadMm / 1000
  const re = (Math.abs(v) * d) / NU_AIR
  const nu = 2 + 0.6 * Math.sqrt(re) * PR ** (1 / 3)
  return nu * K_AIR * Math.PI * d
}

export interface ThermistorSpec {
  beadMm: number
  /** Datasheet dissipation constant in still air, mW/K. */
  dissStillMWperK: number
  /** Datasheet time constant in still air, s. */
  tauStillS: number
}

/**
 * Dissipation constant at gas velocity v, W/K. The datasheet still-air value
 * includes conduction through the leads; that part is held constant and the
 * convective part grows with flow.
 */
export function dissipationAt(spec: ThermistorSpec, v: number): number {
  const still = spec.dissStillMWperK / 1000
  const leads = Math.max(0, still - convectiveDissipation(spec.beadMm, 0))
  return leads + convectiveDissipation(spec.beadMm, v)
}

/** Heat capacity from the datasheet: C = τ·δ, J/K. */
export function heatCapacity(spec: ThermistorSpec): number {
  return spec.tauStillS * (spec.dissStillMWperK / 1000)
}

/** Time constant at gas velocity v, s. Faster in moving gas. */
export function tauAt(spec: ThermistorSpec, v: number): number {
  return heatCapacity(spec) / dissipationAt(spec, v)
}

/** Self-heating temperature rise P/δ, K. */
export function selfHeatingRise(spec: ThermistorSpec, powerMW: number, v: number): number {
  return powerMW / 1000 / dissipationAt(spec, v)
}

/** First-order sensor response to a sampled gas temperature, exact per step. */
export function lagResponse(gas: ArrayLike<number>, dt: number, tau: number, initial = gas[0]): Float64Array {
  const out = new Float64Array(gas.length)
  const a = Math.exp(-dt / tau)
  let y = initial
  for (let i = 0; i < gas.length; i++) {
    y = gas[i] + (y - gas[i]) * a
    out[i] = y
  }
  return out
}

/**
 * Lag compensation T_est = T_m + τ̂·dT_m/dt with a light low-pass on the
 * derivative (otherwise the readout noise is amplified).
 */
export function lagCompensate(meas: ArrayLike<number>, dt: number, tauEst: number, smoothS = 0.2): Float64Array {
  const out = new Float64Array(meas.length)
  const a = Math.exp(-dt / smoothS)
  let deriv = 0
  for (let i = 0; i < meas.length; i++) {
    const raw = i === 0 ? 0 : (meas[i] - meas[i - 1]) / dt
    deriv = raw + (deriv - raw) * a
    out[i] = meas[i] + tauEst * deriv
  }
  return out
}
