import { density, gasOf, speedOfSound, viscosity } from './gas'
import { fio2FromC } from './invert'
import { gaussian, mulberry32 } from './rng'
import { context } from './sensor'
import { tauAt } from './thermistor'
import { meanVelocity, profileFactor, reynolds } from './tof'
import { SOURCE } from './gas'
import type { Design } from './types'

/**
 * A ventilator breath through the sensor, sampled in time.
 *
 * The sensor sits in the inspiratory limb. During inspiration fresh gas from
 * the blender flows past at the set pattern and temperature; during
 * expiration only a small bias flow passes and the gas in the sensor drifts
 * towards the warmer tubing temperature. The thermistor follows the gas
 * through a first-order lag whose τ depends on the flow at that instant, so
 * every breath drags the temperature reading — and the FiO₂ — behind.
 *
 * A set-FiO₂ change reaches the sensor only as fresh gas washes through the
 * circuit volume upstream of it, so the true FiO₂ climbs in steps, one per
 * breath.
 */

export type FlowPattern = 'square' | 'decelerating' | 'sine'

export interface BreathSettings {
  /** Breaths per minute. */
  rrBpm: number
  /** Expiratory time over inspiratory time (I:E = 1:x). */
  ieRatio: number
  /** Peak inspiratory flow, L/min. */
  peakLpm: number
  pattern: FlowPattern
  /** Bias flow during expiration, L/min. */
  biasLpm: number
  /** Set FiO₂ before and after the step, fraction. */
  fio2From: number
  fio2To: number
  /** Time of the set-FiO₂ change, s. */
  stepAtS: number
  /** Circuit volume between blender and sensor, L. */
  circuitL: number
  /** Gas temperature while fresh gas flows, °C. */
  tempInspC: number
  /** Temperature the stagnant gas drifts to during expiration, °C. */
  tempExpC: number
  /** How fast the stagnant gas warms, s. */
  warmTauS: number
  durationS: number
  /** Sample step, s (one sensor reading per step). */
  dt: number
  seed?: number
}

export const DEFAULT_BREATH: BreathSettings = {
  rrBpm: 15,
  ieRatio: 2,
  peakLpm: 50,
  pattern: 'decelerating',
  biasLpm: 2,
  fio2From: 0.4,
  fio2To: 0.8,
  stepAtS: 8,
  circuitL: 0.6,
  tempInspC: 26,
  tempExpC: 29,
  warmTauS: 0.8,
  durationS: 24,
  dt: 0.02,
}

export interface BreathRun {
  t: Float64Array
  flowTrue: Float64Array
  flowRead: Float64Array
  fio2Set: Float64Array
  fio2True: Float64Array
  /** FiO₂ read with the raw thermistor temperature. */
  fio2Raw: Float64Array
  /** FiO₂ read with lag-compensated temperature T + τ(Q)·dT/dt. */
  fio2Comp: Float64Array
  tempGas: Float64Array
  tempTherm: Float64Array
  tempComp: Float64Array
  tau: Float64Array
  /** Measured speed of sound per reading, m/s (for re-inverting with another temperature). */
  cMeas: Float64Array
  /** Start of each breath, s. */
  breaths: number[]
  stats: BreathStats
}

export interface BreathStats {
  /** RMS FiO₂ error, pp, raw and compensated (whole run). */
  rmsRawPp: number
  rmsCompPp: number
  /** RMS of the breath-averaged reading error, pp (what a ventilator displays). */
  breathRawPp: number
  breathCompPp: number
  /** Largest |error|, pp. */
  maxRawPp: number
  maxCompPp: number
  /** Tidal volume of the last whole breath, mL, true and measured. */
  vtTrueMl: number
  vtReadMl: number
  /** Time after the step until every breath-averaged reading is within 2 pp of the new set FiO₂, s. */
  settleS: number | null
  /** Range of τ over the run, s. */
  tauMin: number
  tauMax: number
}

/** Inspiratory flow at time ti into an inspiration of length Ti, L/min. */
export function inspFlow(pattern: FlowPattern, peak: number, ti: number, Ti: number): number {
  const x = ti / Ti
  if (pattern === 'square') return peak
  if (pattern === 'decelerating') return peak * (1 - 0.7 * x)
  return peak * Math.sin(Math.PI * x)
}

/**
 * The budget's readout error is mostly slow (reference and resistor drift);
 * the white part left in each 20 ms reading after ADC averaging is taken as a
 * quarter of it.
 */
const NOISE_PER_READING = 0.25
/** Low-pass on dT/dt before lag compensation, s. */
const DERIV_SMOOTH_S = 0.2

/** First-order lag with a time-varying τ, one step. */
function lagStep(y: number, target: number, dt: number, tau: number): number {
  return target + (y - target) * Math.exp(-dt / Math.max(1e-3, tau))
}

/**
 * Run the breath simulation for one sensor design. Only the temperature lag,
 * the readout noise, the timing jitter and the flow profile factor act here;
 * the static biases (expansion, B tolerance) are shown on the Error budget.
 */
export function simulateBreath(d: Design, s: BreathSettings): BreathRun {
  const n = Math.max(2, Math.round(s.durationS / s.dt))
  const g = gaussian(mulberry32(s.seed ?? 11))
  const ctx = context(d)
  const period = 60 / s.rrBpm
  const Ti = period / (1 + s.ieRatio)
  const spec = ctx.thermistor
  const rho = density(ctx.gas, d.tempC, d.pressureKPa)
  const mu = viscosity(ctx.gas, d.tempC)
  const kCal = ctx.kCal
  const model = { source: d.argonAware ? SOURCE[d.source] : SOURCE.pure, xH2O: 0 }
  // timing noise on c per reading (same as the budget), and flow noise
  const L = ctx.L0
  const sigmaFlowLpm = ((Math.SQRT2 * ctx.sigmaTRead * ctx.cTrue ** 2) / (2 * L)) * (Math.PI * (d.boreMm / 2000) ** 2) * 60000

  const out: BreathRun = {
    t: new Float64Array(n),
    flowTrue: new Float64Array(n),
    flowRead: new Float64Array(n),
    fio2Set: new Float64Array(n),
    fio2True: new Float64Array(n),
    fio2Raw: new Float64Array(n),
    fio2Comp: new Float64Array(n),
    tempGas: new Float64Array(n),
    tempTherm: new Float64Array(n),
    tempComp: new Float64Array(n),
    tau: new Float64Array(n),
    cMeas: new Float64Array(n),
    breaths: [],
    stats: {
      rmsRawPp: 0,
      rmsCompPp: 0,
      breathRawPp: 0,
      breathCompPp: 0,
      maxRawPp: 0,
      maxCompPp: 0,
      vtTrueMl: 0,
      vtReadMl: 0,
      settleS: null,
      tauMin: Infinity,
      tauMax: 0,
    },
  }
  for (let b = 0; b * period < s.durationS; b++) out.breaths.push(b * period)

  let fio2 = s.fio2From
  let tGas = s.tempInspC
  let tTherm = s.tempInspC
  let deriv = 0
  const smoothA = Math.exp(-s.dt / DERIV_SMOOTH_S)
  let prevTm = tTherm
  // breath-by-breath tidal volumes
  const vt: { true: number; read: number }[] = []
  let vTrue = 0
  let vRead = 0
  let lastBreath = 0

  for (let i = 0; i < n; i++) {
    const t = i * s.dt
    const tb = t % period
    const inspiring = tb < Ti
    const q = inspiring ? Math.max(s.biasLpm, inspFlow(s.pattern, s.peakLpm, tb, Ti)) : s.biasLpm

    // composition: fresh gas washes the circuit volume
    const set = t >= s.stepAtS ? s.fio2To : s.fio2From
    const exchange = ((q / 60000) * s.dt) / (s.circuitL / 1000)
    fio2 += (set - fio2) * (1 - Math.exp(-exchange))

    // gas temperature: fresh gas is at tempInspC; stagnant gas warms
    const tTarget = q > s.biasLpm * 1.5 ? s.tempInspC : s.tempExpC
    const gasTau = q > s.biasLpm * 1.5 ? 0.08 : s.warmTauS
    tGas = lagStep(tGas, tTarget, s.dt, gasTau)

    // thermistor: τ depends on the local velocity
    const v = meanVelocity(q, d.boreMm)
    const re = reynolds(v, d.boreMm, rho, mu)
    const k = profileFactor(re)
    const tau = tauAt(spec, k * v)
    tTherm = lagStep(tTherm, tGas, s.dt, tau)
    const tMeas = tTherm + g() * d.readoutK * NOISE_PER_READING
    const raw = i === 0 ? 0 : (tMeas - prevTm) / s.dt
    deriv = raw + (deriv - raw) * smoothA
    prevTm = tMeas
    const tComp = tMeas + tau * deriv

    // speed of sound in the real gas, timing noise per reading
    const gas = gasOf({ fio2, source: d.source, rh: 0, tempC: tGas, pressureKPa: d.pressureKPa })
    const c = speedOfSound(gas, tGas)
    const transit = L / c
    const cMeas = c * (1 + (g() * ctx.sigmaTRead) / (Math.SQRT2 * transit))
    const fRaw = fio2FromC(cMeas, tMeas, model).fio2
    const fComp = fio2FromC(cMeas, tComp, model).fio2

    // flow reading: profile factor fixed at calibration unless compensated
    const kUsed = d.profileComp ? k : kCal
    const qRead = q * (k / kUsed) + g() * sigmaFlowLpm

    out.t[i] = t
    out.flowTrue[i] = q
    out.flowRead[i] = qRead
    out.fio2Set[i] = set
    out.fio2True[i] = fio2
    out.fio2Raw[i] = fRaw
    out.fio2Comp[i] = fComp
    out.tempGas[i] = tGas
    out.tempTherm[i] = tMeas
    out.tempComp[i] = tComp
    out.tau[i] = tau
    out.cMeas[i] = cMeas

    const b = Math.floor(t / period)
    if (b !== lastBreath) {
      vt.push({ true: vTrue, read: vRead })
      vTrue = 0
      vRead = 0
      lastBreath = b
    }
    vTrue += (q / 60) * s.dt * 1000
    vRead += (qRead / 60) * s.dt * 1000
  }

  // statistics after the first breath (initial conditions settle)
  const st = out.stats
  let sr = 0
  let sc = 0
  let m = 0
  for (let i = 0; i < n; i++) {
    if (out.t[i] < period) continue
    const er = (out.fio2Raw[i] - out.fio2True[i]) * 100
    const ec = (out.fio2Comp[i] - out.fio2True[i]) * 100
    sr += er * er
    sc += ec * ec
    m++
    st.maxRawPp = Math.max(st.maxRawPp, Math.abs(er))
    st.maxCompPp = Math.max(st.maxCompPp, Math.abs(ec))
    st.tauMin = Math.min(st.tauMin, out.tau[i])
    st.tauMax = Math.max(st.tauMax, out.tau[i])
  }
  // breath-averaged error, whole breaths after the first
  let br = 0
  let bc = 0
  let nb = 0
  for (let b = 1; b < out.breaths.length; b++) {
    const t0 = out.breaths[b]
    const t1 = t0 + period
    if (t1 > s.durationS) break
    let er = 0
    let ec = 0
    let k = 0
    for (let i = 0; i < n; i++) {
      if (out.t[i] < t0 || out.t[i] >= t1) continue
      er += out.fio2Raw[i] - out.fio2True[i]
      ec += out.fio2Comp[i] - out.fio2True[i]
      k++
    }
    if (!k) continue
    br += ((er / k) * 100) ** 2
    bc += ((ec / k) * 100) ** 2
    nb++
  }
  st.breathRawPp = Math.sqrt(br / Math.max(1, nb))
  st.breathCompPp = Math.sqrt(bc / Math.max(1, nb))
  st.rmsRawPp = Math.sqrt(sr / Math.max(1, m))
  st.rmsCompPp = Math.sqrt(sc / Math.max(1, m))
  const last = vt.at(-1)
  if (last) {
    st.vtTrueMl = last.true
    st.vtReadMl = last.read
  }
  // settle: first breath after the step from which every breath-averaged
  // reading stays within 2 pp of the new set value (what a monitor displays)
  const reading = d.lagComp ? out.fio2Comp : out.fio2Raw
  st.settleS = null
  if (s.stepAtS < s.durationS) {
    const means: { end: number; err: number }[] = []
    for (const t0 of out.breaths) {
      const t1 = t0 + period
      if (t1 > s.durationS + 1e-9 || t1 <= s.stepAtS) continue
      let sum = 0
      let k = 0
      for (let i = 0; i < n; i++) {
        if (out.t[i] >= t0 && out.t[i] < t1) {
          sum += reading[i]
          k++
        }
      }
      if (k) means.push({ end: t1, err: Math.abs(sum / k - s.fio2To) * 100 })
    }
    for (let j = 0; j < means.length; j++) {
      if (means.slice(j).every((m) => m.err <= 2)) {
        st.settleS = Math.max(0, means[j].end - s.stepAtS)
        break
      }
    }
  }
  return out
}

/**
 * Thermistor response to a gas-temperature step at a steady flow, for the
 * "lag depends on flow" figure.
 */
export function stepResponse(d: Design, flowLpm: number, fromC: number, toC: number, durationS: number, dt = 0.02) {
  const ctx = context({ ...d, flowLpm })
  const n = Math.round(durationS / dt)
  const t = new Float64Array(n)
  const y = new Float64Array(n)
  let v = fromC
  for (let i = 0; i < n; i++) {
    t[i] = i * dt
    v = i === 0 ? fromC : lagStep(v, toC, dt, ctx.tau)
    y[i] = v
  }
  return { t, y, tau: ctx.tau }
}
