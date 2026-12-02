import { describe, expect, it } from 'vitest'
import { std } from './rng'
import {
  cycleSkipMargin,
  simulateReceived,
  thresholdArrival,
  timingSigma,
  xcorrDelay,
} from './signal'

const f = 40e3
const q = 15
const fs = 1e6
const n = 1200

describe('received burst and timing', () => {
  it('cross-correlation recovers a known delay to < 1 % of a sample at high SNR', () => {
    const a = simulateReceived({ freqHz: f, q, fs, n, arrival: 100e-6, snrDb: 80, seed: 1 })
    const b = simulateReceived({ freqHz: f, q, fs, n, arrival: 109.37e-6, snrDb: 80, seed: 2 })
    const { delay } = xcorrDelay(a, b, fs, 30)
    expect(Math.abs(delay - 9.37e-6)).toBeLessThan(0.01 / fs)
  })

  it('simulated xcorr jitter matches the analytic bound within 25 %', () => {
    const snrDb = 20
    const delays: number[] = []
    for (let i = 0; i < 200; i++) {
      const a = simulateReceived({ freqHz: f, q, fs, n, arrival: 100e-6, snrDb, seed: 10 + 2 * i })
      const b = simulateReceived({ freqHz: f, q, fs, n, arrival: 103e-6, snrDb, seed: 11 + 2 * i })
      delays.push(xcorrDelay(a, b, fs, 8).delay)
    }
    const simulated = std(delays) // std of a difference of two arrivals
    const analytic = timingSigma({
      method: 'xcorr',
      freqHz: f,
      q,
      snr: 10 ** (snrDb / 10),
      fs,
      adcBits: 24,
      timerHz: 1e9,
      tdcResS: 0,
    })
    const ratio = simulated / analytic
    expect(ratio).toBeGreaterThan(0.75)
    expect(ratio).toBeLessThan(1.25)
  })

  it('threshold timing is far noisier than cross-correlation at the same SNR', () => {
    const common = { freqHz: f, q, snr: 1000, fs: 2.4e6, adcBits: 12, timerHz: 100e6, tdcResS: 55e-12 }
    const th = timingSigma({ ...common, method: 'threshold' })
    const xc = timingSigma({ ...common, method: 'xcorr' })
    const tdc = timingSigma({ ...common, method: 'tdc' })
    expect(th).toBeGreaterThan(20 * xc)
    expect(tdc).toBeLessThan(th)
  })

  // The jump is one period plus a small shift: with a lower peak the crossing
  // also lands a little later on the new cycle's rising slope.
  it('a threshold detector jumps by one period (25 µs at 40 kHz) when amplitude drops', () => {
    const base = { freqHz: f, q, fs: 20e6, n: 24000, arrival: 100e-6, snrDb: 300 }
    const thr = 0.3
    const t1 = thresholdArrival(simulateReceived({ ...base, amplitude: 1 }), base.fs, thr)
    const margin = cycleSkipMargin(f, q, thr)
    const t2 = thresholdArrival(simulateReceived({ ...base, amplitude: 1 / (1 + margin * 1.5) }), base.fs, thr)
    expect(margin).toBeGreaterThan(0)
    const jump = t2 - t1
    expect(jump).toBeGreaterThan(25e-6)
    expect(jump).toBeLessThan(25e-6 + 25e-6 / 4)
  })

  it('higher Q leaves less amplitude margin before a cycle-skip', () => {
    expect(cycleSkipMargin(f, 30)).toBeLessThan(cycleSkipMargin(f, 8))
  })
})
