/**
 * Bidirectional transit-time relations and the flow profile.
 *
 * Downstream: t_d = L/(c + v), upstream: t_u = L/(c − v), where v is the gas
 * velocity averaged along the acoustic path. Summing the reciprocals cancels
 * v exactly, so the speed of sound (and FiO2) does not depend on flow.
 */
export function transitTimes(L: number, c: number, v: number): { td: number; tu: number } {
  return { td: L / (c + v), tu: L / (c - v) }
}

export function invertCV(L: number, td: number, tu: number): { c: number; v: number } {
  return {
    c: (L / 2) * (1 / td + 1 / tu),
    v: (L / 2) * (1 / td - 1 / tu),
  }
}

/** Δt = t_u − t_d ≈ 2Lv/c². */
export function deltaT(L: number, c: number, v: number): number {
  const { td, tu } = transitTimes(L, c, v)
  return tu - td
}

export function boreArea(boreMm: number): number {
  return Math.PI * (boreMm / 2000) ** 2
}

/** Mean (area-averaged) velocity, m/s, for a flow in L/min. */
export function meanVelocity(flowLpm: number, boreMm: number): number {
  return flowLpm / 60000 / boreArea(boreMm)
}

export function reynolds(v: number, boreMm: number, rho: number, mu: number): number {
  return (rho * Math.abs(v) * (boreMm / 1000)) / mu
}

export type Regime = 'laminar' | 'transitional' | 'turbulent'
export function regimeOf(re: number): Regime {
  if (re < 2300) return 'laminar'
  if (re < 4000) return 'transitional'
  return 'turbulent'
}

/** Power-law exponent of the turbulent profile, u/umax = (1 − r/R)^(1/n). */
export function powerLawN(re: number): number {
  return Math.max(6, 1.66 * Math.log10(Math.max(re, 4000)))
}

/**
 * Profile factor k = (path-average velocity) / (area-average velocity) for a
 * narrow beam across the diameter. Laminar (parabolic) k = 4/3; turbulent
 * power law k = (2n + 1)/(2n) ≈ 1.07. Transitional flow is blended linearly.
 * The meter calibrates k at one flow; any change of k is a flow error.
 */
export function profileFactor(re: number): number {
  const kLam = 4 / 3
  const n = powerLawN(re)
  const kTurb = (2 * n + 1) / (2 * n)
  if (re <= 2300) return kLam
  if (re >= 4000) return kTurb
  const w = (re - 2300) / (4000 - 2300)
  return kLam + (kTurb - kLam) * w
}
