import { blendDry, dryO2, humidify, speedOfSound, type Composition } from './gas'

export interface InversionModel {
  /** What the firmware believes the O2 source is. */
  source: Composition
  /** Water vapour fraction the firmware assumes (0 if it ignores humidity). */
  xH2O: number
}

const F_MIN = -0.25
const F_MAX = 1.25

/**
 * Invert a measured speed of sound and temperature into FiO2.
 *
 * The firmware model is "dry air blended with a known source gas, plus an
 * assumed amount of water vapour". c falls monotonically as the source
 * fraction f rises, so a bisection on f is robust. The result may lie a
 * little outside 21–100 % when the inputs are wrong — that is the error we
 * want to see, so it is not clamped beyond the search range.
 */
export function fio2FromC(
  cMeas: number,
  tempMeasC: number,
  model: InversionModel,
): { fio2: number; f: number; clipped: boolean } {
  const cOf = (f: number) => speedOfSound(humidify(blendDry(f, model.source), model.xH2O), tempMeasC)
  let lo = F_MIN
  let hi = F_MAX
  const cLo = cOf(lo)
  const cHi = cOf(hi)
  if (cMeas >= cLo) return { fio2: dryO2(blendDry(lo, model.source)), f: lo, clipped: true }
  if (cMeas <= cHi) return { fio2: dryO2(blendDry(hi, model.source)), f: hi, clipped: true }
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (cOf(mid) > cMeas) lo = mid
    else hi = mid
  }
  const f = (lo + hi) / 2
  return { fio2: blendDry(f, model.source).O2, f, clipped: false }
}

/**
 * Sensitivity of the FiO2 reading to a relative error in c², in FiO2
 * (fraction) per unit δ(c²)/c². Because c² ∝ γT/M, a relative error in T,
 * or 2× a relative error in L or t, enters the same way.
 */
export function sensitivityPerRelC2(fio2: number, tempC: number, model: InversionModel): number {
  const f = (fio2 - 0.2095) / (model.source.O2 - 0.2095)
  const c = speedOfSound(humidify(blendDry(f, model.source), model.xH2O), tempC)
  const eps = 1e-5
  const up = fio2FromC(c * Math.sqrt(1 + eps), tempC, model).fio2
  const dn = fio2FromC(c * Math.sqrt(1 - eps), tempC, model).fio2
  return Math.abs(up - dn) / (2 * eps)
}
