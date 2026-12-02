import { describe, expect, it } from 'vitest'
import { M2 } from '../data/presets'
import { PARTS } from '../data/parts'
import { PARAMS } from './params'
import {
  applyBuild,
  enumerateBuilds,
  evaluateBuild,
  paretoFront,
  recommend,
  scanBuilds,
  upgradeFromCheapest,
  upgradePath,
  type Build,
} from './parts'
import { linspace, sweep1D, sweep2D, tornado } from './sweep'

describe('sweeps', () => {
  it('slower thermistors give more error (monotonic)', () => {
    const rows = sweep1D(M2, 'tauStillS', linspace(0.5, 10, 8))
    for (let i = 1; i < rows.length; i++) expect(rows[i].values.lagPp).toBeGreaterThan(rows[i - 1].values.lagPp)
  })

  it('longer paths reduce the timing contribution', () => {
    const rows = sweep1D({ ...M2, timing: 'threshold' }, 'pathMm', linspace(50, 150, 5))
    for (let i = 1; i < rows.length; i++) expect(rows[i].values.timingPp).toBeLessThan(rows[i - 1].values.timingPp)
  })

  it('Δt is proportional to flow within one regime (laminar 5→20 L/min)', () => {
    const rows = sweep1D(M2, 'flowLpm', [5, 20])
    expect(rows[1].values.dtNs / rows[0].values.dtNs).toBeCloseTo(4, 2)
  })

  // 30 → 120 L/min crosses into turbulence: k falls from 4/3 to ≈ 1.07, so Δt
  // grows only ≈ 3.2×, not 4×. This is why single-point flow calibration fails.
  it('Δt grows less than 4× from 30 to 120 L/min because the profile flattens', () => {
    const rows = sweep1D(M2, 'flowLpm', [30, 120])
    const ratio = rows[1].values.dtNs / rows[0].values.dtNs
    expect(ratio).toBeGreaterThan(3)
    expect(ratio).toBeLessThan(3.5)
  })

  it('2-D sweep marks the LM358-style bandwidth failure at high frequency', () => {
    const g = sweep2D({ ...M2, ampGbwMHz: 3 }, 'freqKHz', [40, 200], 'pathMm', [80, 120], 'totalPp')
    expect(g.fail[0][0]).toBe(false)
    expect(g.fail[0][1]).toBe(true) // 30 dB at 200 kHz needs 6.3 MHz
  })

  // On the M2 design (no humidity compensation) uncorrected humidity and the
  // thermistor dominate; timing electronics barely register.
  it('tornado on the M2 design ranks humidity or a thermistor parameter first, timing last', () => {
    const bars = tornado(M2)
    expect(bars.length).toBeGreaterThan(5)
    for (let i = 1; i < bars.length; i++) expect(bars[i].swing).toBeLessThanOrEqual(bars[i - 1].swing)
    expect(['rh', 'tauStillS', 'gasSlewKps', 'beadMm', 'flowLpm', 'tempC']).toContain(bars[0].key)
    const adc = bars.find((b) => b.key === 'adcMsps')!
    expect(adc.swing).toBeLessThan(0.05)
  })

  it('every parameter range contains the M2 value', () => {
    for (const p of PARAMS) {
      const v = M2[p.key]
      expect(v, p.key).toBeGreaterThanOrEqual(p.min)
      expect(v, p.key).toBeLessThanOrEqual(p.max)
    }
  })
})

describe('parts and builds', () => {
  const m2Build: Build = {
    transducer: 'manorshi40',
    driver: 'l298n',
    amp: 'tl072',
    mcu: 'f411',
    tdc: 'notdc',
    thermistor: 'mf52',
    tube: 'pla',
  }

  it('the M2 parts reproduce the M2 hardware settings', () => {
    const d = applyBuild(M2, m2Build)
    expect(d.timing).toBe('xcorr')
    expect(d.freqKHz).toBe(40)
    expect(d.ampGbwMHz).toBe(3)
    expect(d.tauStillS).toBe(7)
  })

  it('a TDC chip switches timing to tdc; ≥ 4 samples per cycle allows xcorr', () => {
    expect(applyBuild(M2, { ...m2Build, tdc: 'tdc1000' }).timing).toBe('tdc')
    // 1 MS/s at 200 kHz is still 5 samples per cycle
    expect(applyBuild(M2, { ...m2Build, transducer: 'unictron200', mcu: 'f103' }).timing).toBe('xcorr')
    expect(applyBuild({ ...M2, adcMsps: 0.5 }, { ...m2Build, transducer: 'unictron200', mcu: 'f103' }).adcMsps).toBe(1)
  })

  it('LM358 builds are rejected with a bandwidth reason', () => {
    const r = evaluateBuild(M2, { ...m2Build, amp: 'lm358' })
    expect(r.valid).toBe(false)
    expect(r.reason).toMatch(/GBW/)
  })

  it('Egypt-only enumeration uses only local parts', () => {
    const local = enumerateBuilds(true)
    const ids = new Set(local.flatMap((b) => Object.values(b)))
    for (const id of ids) expect(PARTS.find((p) => p.id === id)!.availability).toBe('egypt')
    expect(enumerateBuilds(false).length).toBeGreaterThan(local.length)
  })

  it('the Pareto front is non-dominated and sorted by cost', () => {
    const results = enumerateBuilds(true)
      .map((b) => evaluateBuild(M2, b))
      .filter((r) => r.valid)
    const front = paretoFront(results)
    expect(front.length).toBeGreaterThan(1)
    for (let i = 1; i < front.length; i++) {
      expect(front[i].costEgp).toBeGreaterThanOrEqual(front[i - 1].costEgp)
      expect(front[i].errorPp).toBeLessThan(front[i - 1].errorPp)
    }
    for (const p of front) expect(results.some((r) => r.costEgp < p.costEgp && r.errorPp < p.errorPp)).toBe(false)
  })

  it('recommend picks the cheapest build meeting both lines, and reports the gap', () => {
    const results = enumerateBuilds(false).map((b) => evaluateBuild(M2, b))
    const rec = recommend(results, 1500, 2)
    if (rec.pick) {
      expect(rec.pick.costEgp).toBeLessThanOrEqual(1500)
      expect(rec.pick.errorPp).toBeLessThanOrEqual(2)
    }
    // the cheapest valid build is about 410 EGP, so 500 EGP has options but none hits 0.1 pp
    const impossible = recommend(results, 500, 0.1)
    expect(impossible.pick).toBeUndefined()
    expect(impossible.bestWithinBudget).toBeDefined()
  })

  it('the upgrade path only ever reduces error', () => {
    const cheapest: Build = { ...m2Build, transducer: 'hcsr04', mcu: 'f103', driver: 'gpio' }
    const steps = upgradePath(M2, cheapest, true)
    expect(steps.length).toBeGreaterThan(0)
    for (const s of steps) expect(s.deltaPp).toBeLessThan(0)
  })
})

describe('configurator scan', () => {
  it('slim scan matches the full evaluation and the upgrade path starts at the cheapest valid build', () => {
    const scan = scanBuilds(M2, true)
    expect(scan.length).toBe(enumerateBuilds(true).length)
    const valid = scan.filter((r) => r.valid)
    const cheapest = Math.min(...valid.map((r) => r.costEgp))
    const up = upgradeFromCheapest(M2, true)!
    expect(up.start.costEgp).toBe(cheapest)
    for (const s of up.steps) expect(s.deltaPp).toBeLessThan(0)
    for (const r of valid.slice(0, 5)) expect(r.top.length).toBe(3)
  })
})
