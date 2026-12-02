import { KELVIN } from './constants'
import {
  SOURCE,
  density,
  gasOf,
  speedOfSound,
  viscosity,
  waterFraction,
  type Composition,
} from './gas'
import { fio2FromC, type InversionModel } from './invert'
import { gaussian, mean, mulberry32, std } from './rng'
import { cycleSkipMargin, ringTime, timingSigma } from './signal'
import { bToleranceError, selfHeatingRise, tauAt, type ThermistorSpec } from './thermistor'
import { boreArea, deltaT, meanVelocity, profileFactor, regimeOf, reynolds, type Regime } from './tof'
import type { Contribution, Design, ValidityIssue } from './types'

/**
 * The whole measurement chain, from the true gas to the number the sensor
 * reports. Every error source is a switch on this one chain, so the error
 * budget, the Monte Carlo and the sweeps all agree by construction.
 */

/** Absorption of ultrasound in air, dB/m — about 1.3 dB/m at 40 kHz, rising ~f^1.5 (approximate). */
export function absorptionDbPerM(freqKHz: number): number {
  return 1.3 * (freqKHz / 40) ** 1.5
}

/** RH sensor accuracy assumed when humidity compensation is on (±3 %RH, 1σ). */
const RH_SENSOR_SIGMA = 0.03
/** Residual of software lag compensation (τ known to about 15 %). */
const LAG_COMP_RESIDUAL = 0.15
/** Uncertainty of the tube's expansion coefficient when L is compensated. */
const ALPHA_UNCERTAINTY = 0.1
/** Residual error of a k(Re) profile correction. */
const PROFILE_COMP_RESIDUAL = 0.01

export interface Context {
  d: Design
  gas: Composition
  cTrue: number
  L0: number
  transit: number
  vMean: number
  re: number
  regime: Regime
  k: number
  kCal: number
  vPath: number
  dtFlow: number
  snrDb: number
  sigmaTShot: number
  sigmaTRead: number
  tau: number
  thermistor: ThermistorSpec
  model: InversionModel
}

export function context(d: Design): Context {
  const gas = gasOf(d)
  const cTrue = speedOfSound(gas, d.tempC)
  const L0 = d.pathMm / 1000
  const vMean = meanVelocity(d.flowLpm, d.boreMm)
  const rho = density(gas, d.tempC, d.pressureKPa)
  const mu = viscosity(gas, d.tempC)
  const re = reynolds(vMean, d.boreMm, rho, mu)
  const k = profileFactor(re)
  const reCal = reynolds(meanVelocity(d.calFlowLpm, d.boreMm), d.boreMm, rho, mu)
  const kCal = profileFactor(reCal)
  const vPath = k * vMean
  const snrDb = d.snrRefDb - 10 * Math.log10(d.pathMm / 100) - absorptionDbPerM(d.freqKHz) * L0
  const sigmaTShot = timingSigma({
    method: d.timing,
    freqHz: d.freqKHz * 1000,
    q: d.q,
    snr: 10 ** (snrDb / 10),
    fs: d.adcMsps * 1e6,
    adcBits: d.adcBits,
    timerHz: d.timerMHz * 1e6,
    tdcResS: d.tdcResPs * 1e-12,
  })
  const thermistor = { beadMm: d.beadMm, dissStillMWperK: d.dissStillMWperK, tauStillS: d.tauStillS }
  const model: InversionModel = {
    source: d.argonAware ? SOURCE[d.source] : SOURCE.pure,
    xH2O: d.humidityComp ? waterFraction(d.rh, d.tempC, d.pressureKPa) : 0,
  }
  return {
    d,
    gas,
    cTrue,
    L0,
    transit: L0 / cTrue,
    vMean,
    re,
    regime: regimeOf(re),
    k,
    kCal,
    vPath,
    dtFlow: deltaT(L0, cTrue, vPath),
    snrDb,
    sigmaTShot,
    sigmaTRead: sigmaTShot / Math.sqrt(Math.max(1, d.averaging)),
    tau: tauAt(thermistor, vPath),
    thermistor,
    model,
  }
}

/** Which error sources are switched on, and the random draws (standard normal). */
export interface Effects {
  timing?: number
  readout?: number
  lag?: number
  gradient?: number
  rhSensor?: number
  offset?: boolean
  bTol?: boolean
  selfHeat?: boolean
  expansion?: boolean
  humidity?: boolean
  argon?: boolean
}

export const ALL_BIASES: Effects = {
  offset: true,
  bTol: true,
  selfHeat: true,
  expansion: true,
  humidity: true,
  argon: true,
}

/**
 * Simulate one FiO2 reading with the chosen effects.
 *
 * Calibration: at start-up the sensor sits in dry air at calTempC and
 * calFlowLpm, and solves for the path length from the known speed of sound in
 * air at the temperature it *reads*. That absorbs any constant thermistor
 * offset; what is left is anything that changes between calibration and use.
 */
export function readFio2(ctx: Context, e: Effects): number {
  const { d } = ctx
  const vCal = meanVelocity(d.calFlowLpm, d.boreMm) * ctx.kCal

  const staticErr = (tC: number) =>
    (e.offset ? d.tempOffsetK : 0) + (e.bTol ? bToleranceError(tC, d.bTol) : 0)
  const selfHeat = (v: number) => (e.selfHeat ? selfHeatingRise(ctx.thermistor, d.selfHeatMW, v) : 0)

  // ── calibration in air (its true c cancels in the ratio) ──
  const tCalRead = d.calTempC + staticErr(d.calTempC) + selfHeat(vCal)
  const LCal = ctx.L0 * Math.sqrt((tCalRead + KELVIN) / (d.calTempC + KELVIN))

  // ── measurement ──────────────────────────────────────
  const lagErr = (e.lag ?? 0) * ctx.tau * d.gasSlewKps * (d.lagComp ? LAG_COMP_RESIDUAL : 1)
  const tRead =
    d.tempC +
    staticErr(d.tempC) +
    selfHeat(ctx.vPath) +
    lagErr +
    (e.gradient ?? 0) * d.gradientK +
    (e.readout ?? 0) * d.readoutK

  // Tube expansion. Without compensation the tube grows by α·ΔT and the
  // firmware ignores it. With compensation the firmware scales L by its own
  // α estimate times the *measured* temperature change; the expansion error
  // is then only the α uncertainty. Switching the effect off means the
  // firmware's α is exact, so only temperature errors remain.
  const dT = d.tempC - d.calTempC
  let LTrue: number
  let LAssumed: number
  if (d.lengthComp) {
    const alphaEst = d.tubeAlphaPerK * (e.expansion ? 1 - ALPHA_UNCERTAINTY : 1)
    LTrue = ctx.L0 * (1 + d.tubeAlphaPerK * dT)
    LAssumed = LCal * (1 + alphaEst * (tRead - tCalRead))
  } else {
    LTrue = ctx.L0 * (1 + (e.expansion ? d.tubeAlphaPerK * dT : 0))
    LAssumed = LCal
  }

  // The gas in the tube: humidity and argon are only present when their
  // effect is switched on, so each one can be measured on its own.
  const gas = gasOf({ ...d, rh: e.humidity ? d.rh : 0, source: e.argon ? d.source : 'pure' })
  const cGas = speedOfSound(gas, d.tempC)

  // speed of sound from the sum of reciprocal transit times; flow cancels
  const t = LTrue / cGas
  const sigmaC = ctx.sigmaTRead / (Math.SQRT2 * t) // relative, from two transit times
  const cMeas = (LAssumed / t) * (1 + (e.timing ?? 0) * sigmaC)

  // ── firmware inversion model ─────────────────────────
  const rhEst = Math.max(0, d.rh + (e.rhSensor ?? 0) * RH_SENSOR_SIGMA)
  const model: InversionModel = {
    source: e.argon && d.argonAware ? SOURCE[d.source] : SOURCE.pure,
    xH2O: e.humidity && d.humidityComp ? waterFraction(rhEst, d.tempC, d.pressureKPa) : 0,
  }
  return fio2FromC(cMeas, tRead, model).fio2
}

/** The reported FiO2 when no error source is on. Equals the true FiO2. */
export function idealRead(ctx: Context): number {
  return readFio2(ctx, {})
}

export interface Budget {
  contributions: Contribution[]
  randomPp: number
  biasPp: number
  /** RSS of all contributions (the Milestone 2 method). */
  totalPp: number
  /** |Σ bias| + 2σ — a stricter worst-case view. */
  worstPp: number
}

export function budget(ctx: Context): Budget {
  const { d } = ctx
  const truth = d.fio2
  const pp = (e: Effects) => (readFio2(ctx, e) - truth) * 100
  const sym = (key: keyof Effects) => (pp({ [key]: 1 }) - pp({ [key]: -1 })) / 2

  const c: Contribution[] = [
    {
      id: 'timing',
      label: 'Timing jitter',
      kind: 'random',
      pp: sym('timing'),
      note: `${d.timing} timing, σt = ${(ctx.sigmaTRead * 1e9).toFixed(2)} ns per reading (${d.averaging} averaged)`,
    },
    {
      id: 'readout',
      label: 'Temperature readout noise',
      kind: 'random',
      pp: sym('readout'),
      note: `ADC, reference and resistor drift, ±${d.readoutK} K`,
    },
    {
      id: 'lag',
      label: 'Thermistor lag',
      kind: 'random',
      pp: sym('lag'),
      note: `τ = ${ctx.tau.toFixed(2)} s at this flow × ${d.gasSlewKps} K/s${d.lagComp ? ', compensated' : ''}`,
    },
    {
      id: 'gradient',
      label: 'Temperature gradient',
      kind: 'random',
      pp: sym('gradient'),
      note: `thermistor vs path-average gas, ${d.gradientK} K`,
    },
    {
      id: 'offset',
      label: 'Thermistor tolerance (R25)',
      kind: 'bias',
      pp: pp({ offset: true }),
      note: `±${d.tempOffsetK} K offset, cancelled by the air calibration`,
    },
    {
      id: 'bTol',
      label: 'Thermistor B tolerance',
      kind: 'bias',
      pp: pp({ bTol: true }),
      note: `±${(d.bTol * 100).toFixed(1)} % B, error grows away from ${d.calTempC} °C`,
    },
    {
      id: 'selfHeat',
      label: 'Self-heating',
      kind: 'bias',
      pp: pp({ selfHeat: true }),
      note: `${d.selfHeatMW} mW, cooling changes with flow`,
    },
    {
      id: 'expansion',
      label: 'Tube expansion',
      kind: 'bias',
      pp: pp({ expansion: true }),
      note: `α = ${(d.tubeAlphaPerK * 1e6).toFixed(0)} ppm/K, ${(d.tempC - d.calTempC).toFixed(0)} K from calibration${d.lengthComp ? ', compensated' : ''}`,
    },
  ]
  if (d.rh > 0) {
    c.push(
      d.humidityComp
        ? {
            id: 'humidity',
            label: 'Humidity (compensated)',
            kind: 'random',
            pp: (pp({ humidity: true, rhSensor: 1 }) - pp({ humidity: true, rhSensor: -1 })) / 2,
            note: `RH sensor ±${RH_SENSOR_SIGMA * 100} %RH`,
          }
        : {
            id: 'humidity',
            label: 'Humidity (uncorrected)',
            kind: 'bias',
            pp: pp({ humidity: true }),
            note: `${(d.rh * 100).toFixed(0)} %RH read as dry gas`,
          },
    )
  }
  if (d.source === 'concentrator') {
    c.push({
      id: 'argon',
      label: d.argonAware ? 'Argon (compensated)' : 'Argon in concentrator O₂',
      kind: 'bias',
      pp: pp({ argon: true }),
      note: d.argonAware ? 'inversion uses the concentrator composition' : '4.5 % Ar read as if it were O₂',
    })
  }

  const randomPp = Math.hypot(...c.filter((x) => x.kind === 'random').map((x) => x.pp))
  const biases = c.filter((x) => x.kind === 'bias').map((x) => x.pp)
  const biasSum = biases.reduce((s, x) => s + x, 0)
  return {
    contributions: c,
    randomPp,
    biasPp: biasSum,
    totalPp: Math.hypot(randomPp, ...biases),
    worstPp: Math.abs(biasSum) + 2 * randomPp,
  }
}

/** Full-chain Monte Carlo: all biases on, random terms drawn each run. */
export function monteCarlo(ctx: Context, n: number, seed = 7): { meanPp: number; stdPp: number; samples: Float64Array } {
  const g = gaussian(mulberry32(seed))
  const samples = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    samples[i] =
      (readFio2(ctx, {
        ...ALL_BIASES,
        timing: g(),
        readout: g(),
        lag: g(),
        gradient: g(),
        rhSensor: g(),
      }) -
        ctx.d.fio2) *
      100
  }
  return { meanPp: mean(samples), stdPp: std(samples), samples }
}

export interface FlowResult {
  vMean: number
  re: number
  regime: Regime
  k: number
  kCal: number
  readLpm: number
  biasPct: number
  sigmaLpm: number
  /** RSS of bias and 1σ noise, L/min. */
  errorLpm: number
  dtNs: number
}

export function flow(ctx: Context): FlowResult {
  const { d } = ctx
  const A = boreArea(d.boreMm)
  // With k(Re) compensation the firmware uses the profile factor for the
  // current flow; the correlation itself is good to about 1 %.
  const kUsed = d.profileComp ? ctx.k * (1 + PROFILE_COMP_RESIDUAL) : ctx.kCal
  const readLpm = (ctx.vPath / kUsed) * A * 60000
  const sigmaDt = Math.SQRT2 * ctx.sigmaTRead
  const sigmaV = (sigmaDt * ctx.cTrue ** 2) / (2 * ctx.L0) / kUsed
  const sigmaLpm = sigmaV * A * 60000
  const bias = readLpm - d.flowLpm
  return {
    vMean: ctx.vMean,
    re: ctx.re,
    regime: ctx.regime,
    k: ctx.k,
    kCal: ctx.kCal,
    readLpm,
    biasPct: d.flowLpm > 0 ? (bias / d.flowLpm) * 100 : 0,
    sigmaLpm,
    errorLpm: Math.hypot(bias, sigmaLpm),
    dtNs: ctx.dtFlow * 1e9,
  }
}

export function validity(ctx: Context): ValidityIssue[] {
  const { d } = ctx
  const out: ValidityIssue[] = []
  const f = d.freqKHz * 1000
  if (d.timing === 'xcorr') {
    const perCycle = (d.adcMsps * 1e6) / f
    if (perCycle < 2)
      out.push({ id: 'nyquist', severity: 'fail', message: `ADC at ${d.adcMsps} MS/s is below Nyquist for ${d.freqKHz} kHz.` })
    else if (perCycle < 4)
      out.push({ id: 'nyquist', severity: 'warn', message: `Only ${perCycle.toFixed(1)} samples per cycle; aim for at least 4.` })
  }
  if (d.ampGbwMHz > 0) {
    const need = (10 ** (d.gainDb / 20) * f) / 1e6
    if (d.ampGbwMHz < need)
      out.push({
        id: 'gbw',
        severity: 'fail',
        message: `Op-amp GBW ${d.ampGbwMHz} MHz < ${need.toFixed(2)} MHz needed for ${d.gainDb} dB at ${d.freqKHz} kHz.`,
      })
    else if (d.ampGbwMHz < 2 * need)
      out.push({ id: 'gbw', severity: 'warn', message: `Op-amp GBW has less than 2× margin (${need.toFixed(2)} MHz needed).` })
  }
  if (ctx.snrDb < 10) out.push({ id: 'snr', severity: 'fail', message: `Received SNR ${ctx.snrDb.toFixed(0)} dB is too low to time reliably.` })
  else if (ctx.snrDb < 20) out.push({ id: 'snr', severity: 'warn', message: `Received SNR ${ctx.snrDb.toFixed(0)} dB is marginal.` })
  if (d.timing !== 'xcorr') {
    const m = cycleSkipMargin(f, d.q)
    if (m < 0.25)
      out.push({
        id: 'cycleskip',
        severity: 'warn',
        message: `Cycle-skip risk: a ${(m * 100).toFixed(0)} % amplitude change shifts the reading by ${(1e6 / f).toFixed(1)} µs.`,
      })
  }
  if (d.timing === 'xcorr' && d.q > 20 && ctx.snrDb < 25)
    out.push({ id: 'sidepeak', severity: 'warn', message: 'High Q at modest SNR: the correlation may lock onto a side peak one period away.' })
  if (ctx.regime === 'transitional')
    out.push({ id: 'regime', severity: 'warn', message: `Re = ${ctx.re.toFixed(0)} is transitional; the flow profile factor is unstable here.` })
  if (d.source === 'concentrator' && d.fio2 > SOURCE.concentrator.O2)
    out.push({ id: 'purity', severity: 'warn', message: 'A concentrator cannot deliver more than about 93 % O₂.' })
  const ringUs = ringTime(f, d.q) * 6e6
  if (ringUs > (ctx.transit * 1e6) / 2)
    out.push({ id: 'ring', severity: 'info', message: `The burst rings for about ${ringUs.toFixed(0)} µs, long against the ${(ctx.transit * 1e6).toFixed(0)} µs transit; keep the shot rate low enough for echoes to die.` })
  return out
}

export type Tier = 'prototype' | 'clinical'
export const TIER_PP: Record<Tier, number> = { prototype: 5, clinical: 2 }

export interface Evaluation {
  ctx: Context
  budget: Budget
  flow: FlowResult
  issues: ValidityIssue[]
  /** FiO2 read with every bias on and no random error. */
  readFio2: number
  pass: Record<Tier, boolean>
}

export function evaluate(d: Design): Evaluation {
  const ctx = context(d)
  const b = budget(ctx)
  return {
    ctx,
    budget: b,
    flow: flow(ctx),
    issues: validity(ctx),
    readFio2: readFio2(ctx, ALL_BIASES),
    pass: { prototype: b.totalPp <= TIER_PP.prototype, clinical: b.totalPp <= TIER_PP.clinical },
  }
}
