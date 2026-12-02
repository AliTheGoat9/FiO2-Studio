import { fmt } from './format'
import type { Design } from '../physics/types'

const TIMING = { threshold: 'threshold timing', xcorr: 'cross-correlation', tdc: 'TDC chip' } as const

/**
 * One-line description of the fixed design, for figure captions, so every
 * exported figure states the conditions it was made under.
 */
export function describeDesign(d: Design, omit: (keyof Design)[] = []): string {
  const parts: [keyof Design, string][] = [
    ['fio2', `FiO₂ ${fmt(d.fio2 * 100, 0)} %`],
    ['flowLpm', `${fmt(d.flowLpm, 0)} L/min`],
    ['tempC', `${fmt(d.tempC, 1)} °C`],
    ['rh', `${fmt(d.rh * 100, 0)} %RH`],
    ['pathMm', `L = ${fmt(d.pathMm, 0)} mm`],
    ['boreMm', `bore ${fmt(d.boreMm, 1)} mm`],
    ['freqKHz', `${fmt(d.freqKHz, 0)} kHz`],
    ['q', `Q ${fmt(d.q, 0)}`],
    ['snrRefDb', `SNR ${fmt(d.snrRefDb, 0)} dB`],
    ['timing', `${TIMING[d.timing]} ×${d.averaging}`],
    ['tauStillS', `NTC τ ${fmt(d.tauStillS, 1)} s (Ø${fmt(d.beadMm, 1)} mm)`],
    ['tubeAlphaPerK', `tube α ${fmt(d.tubeAlphaPerK * 1e6, 0)} ppm/K`],
  ]
  const comps = [
    d.lagComp && 'lag',
    d.lengthComp && 'length',
    d.humidityComp && 'humidity',
    d.argonAware && 'argon',
    d.profileComp && 'k(Re)',
  ].filter(Boolean)
  const text = parts.filter(([k]) => !omit.includes(k)).map(([, s]) => s)
  text.push(comps.length ? `compensation: ${comps.join(', ')}` : 'no compensation')
  if (d.source === 'concentrator') text.push('concentrator O₂')
  return text.join(' · ')
}

export function toCsv(header: string[], rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\n')
}

export function download(filename: string, blob: Blob | string, type = 'text/csv') {
  const b = typeof blob === 'string' ? new Blob([blob], { type }) : blob
  // Dev only: send figures to docs/figures when the capture script asks for it.
  const w = window as unknown as { __figureSink?: boolean; __figureName?: string }
  if (import.meta.env.DEV && w.__figureSink) {
    const ext = filename.slice(filename.lastIndexOf('.'))
    const name = w.__figureName ? `${w.__figureName}${ext}` : filename
    void fetch(`/__figure?name=${encodeURIComponent(name)}`, { method: 'POST', body: b })
    return
  }
  const url = URL.createObjectURL(b)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
