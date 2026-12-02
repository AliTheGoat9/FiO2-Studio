import { describe, expect, it } from 'vitest'
import { AIR, GAS, speedOfSound } from './constants'

describe('speed of sound (Phase 0 smoke test)', () => {
  it('dry air at 20 °C is about 343.3 m/s', () => {
    expect(speedOfSound(AIR.gamma, AIR.M, 20)).toBeCloseTo(343.3, 0)
  })

  // Milestone 2 quoted 326.5 m/s, which assumes γ = 1.40 for O2. With the
  // tabulated γ = 1.395 the value is 326.0 m/s. A fixed offset like this is
  // removed by the two-gas calibration, but the model uses the better γ.
  it('pure O2 at 20 °C is about 326.0 m/s (γ = 1.395)', () => {
    expect(speedOfSound(GAS.O2.gamma, GAS.O2.M, 20)).toBeCloseTo(326.0, 0)
  })

  it('reproduces the Milestone 2 figure when γ = 1.40 is assumed', () => {
    expect(speedOfSound(1.4, GAS.O2.M, 20)).toBeCloseTo(326.5, 0)
  })

})
