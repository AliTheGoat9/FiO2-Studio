import { GAS, KELVIN, R } from './constants'
import type { O2Source } from './types'

/** Mole fractions. They sum to 1. */
export interface Composition {
  O2: number
  N2: number
  Ar: number
  H2O: number
}

type Species = keyof Composition
const SPECIES: Species[] = ['O2', 'N2', 'Ar', 'H2O']

/** Dry air (CO2 folded into Ar for simplicity; 0.04 % changes c by < 0.01 %). */
export const DRY_AIR: Composition = { O2: 0.2095, N2: 0.7808, Ar: 0.0097, H2O: 0 }

/** Source gases. Concentrator output: 93 % O2 with argon enriched about 5×. */
export const SOURCE: Record<O2Source, Composition> = {
  pure: { O2: 1, N2: 0, Ar: 0, H2O: 0 },
  concentrator: { O2: 0.93, N2: 0.025, Ar: 0.045, H2O: 0 },
}

function lerp(a: Composition, b: Composition, f: number): Composition {
  const out = { O2: 0, N2: 0, Ar: 0, H2O: 0 }
  for (const s of SPECIES) out[s] = a[s] + (b[s] - a[s]) * f
  return out
}

/**
 * Mix dry air with a source gas. f = 0 is air, f = 1 is the source.
 * Values outside 0–1 are allowed so the inversion can extrapolate.
 */
export function blendDry(f: number, source: Composition): Composition {
  return lerp(DRY_AIR, source, f)
}

/** Source fraction f that gives a target dry O2 fraction. */
export function fractionForFio2(fio2: number, source: Composition): number {
  return (fio2 - DRY_AIR.O2) / (source.O2 - DRY_AIR.O2)
}

/** Saturation vapour pressure of water, kPa (Magnus–Tetens over water). */
export function saturationVapourKPa(tempC: number): number {
  return 0.61094 * Math.exp((17.625 * tempC) / (tempC + 243.04))
}

/** Water vapour mole fraction for a relative humidity at T and p. */
export function waterFraction(rh: number, tempC: number, pressureKPa: number): number {
  return Math.min(1, (rh * saturationVapourKPa(tempC)) / pressureKPa)
}

/** Add water vapour to a dry mixture, keeping the dry ratios. */
export function humidify(dry: Composition, xH2O: number): Composition {
  const k = 1 - xH2O
  return { O2: dry.O2 * k, N2: dry.N2 * k, Ar: dry.Ar * k, H2O: xH2O }
}

/** O2 fraction on a dry basis (how FiO2 is defined and reported). */
export function dryO2(c: Composition): number {
  return c.O2 / (1 - c.H2O)
}

/**
 * Mixture molar mass and heat-capacity ratio.
 * γ is mixed through molar heat capacities (cv,i = R/(γi − 1)), not linearly.
 */
export function mixture(c: Composition): { M: number; gamma: number } {
  let M = 0
  let cv = 0
  for (const s of SPECIES) {
    M += c[s] * GAS[s].M
    cv += c[s] / (GAS[s].gamma - 1)
  }
  return { M, gamma: 1 + 1 / cv }
}

/** Ideal-gas speed of sound c = √(γRT/M), m/s. */
export function speedOfSound(c: Composition, tempC: number): number {
  const { M, gamma } = mixture(c)
  return Math.sqrt((gamma * R * (tempC + KELVIN)) / M)
}

/** Gas density ρ = pM/(RT), kg/m³. */
export function density(c: Composition, tempC: number, pressureKPa: number): number {
  return (pressureKPa * 1000 * mixture(c).M) / (R * (tempC + KELVIN))
}

/**
 * Dynamic viscosity, Pa·s. Linear blend of air and O2 by the O2 excess,
 * scaled with temperature as (T/293)^0.7. Good to a few percent, which is
 * all the Reynolds number needs.
 */
export function viscosity(c: Composition, tempC: number): number {
  const muAir = 1.81e-5
  const muO2 = 2.04e-5
  const f = Math.max(0, Math.min(1, (dryO2(c) - DRY_AIR.O2) / (1 - DRY_AIR.O2)))
  return (muAir + (muO2 - muAir) * f) * ((tempC + KELVIN) / 293.15) ** 0.7
}

/** The composition the sensor actually sees for a design's gas settings. */
export function gasOf(d: {
  fio2: number
  source: O2Source
  rh: number
  tempC: number
  pressureKPa: number
}): Composition {
  const src = SOURCE[d.source]
  const f = Math.min(1, Math.max(0, fractionForFio2(d.fio2, src)))
  return humidify(blendDry(f, src), waterFraction(d.rh, d.tempC, d.pressureKPa))
}
