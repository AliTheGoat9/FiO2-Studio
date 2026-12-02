/**
 * Physical constants and gas data. Pure TypeScript, no React.
 * Molar masses in kg/mol; gamma = cp/cv at room temperature.
 */
export const R = 8.314462618 // J/(mol·K)
export const KELVIN = 273.15

export interface GasData {
  M: number
  gamma: number
}

export const GAS = {
  O2: { M: 31.998e-3, gamma: 1.395 },
  N2: { M: 28.014e-3, gamma: 1.4 },
  Ar: { M: 39.948e-3, gamma: 1.667 },
  H2O: { M: 18.015e-3, gamma: 1.33 },
} as const satisfies Record<string, GasData>

/** Dry air treated as a single pseudo-gas (O2 + N2 + Ar). */
export const AIR: GasData = { M: 28.965e-3, gamma: 1.4 }

/** c = sqrt(γRT/M) for an ideal gas. */
export function speedOfSound(gamma: number, M: number, tempC: number): number {
  return Math.sqrt((gamma * R * (tempC + KELVIN)) / M)
}
