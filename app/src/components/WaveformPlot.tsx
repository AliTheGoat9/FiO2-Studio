import { useEffect, useMemo, useRef, useState } from 'react'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import { fmt } from '../lib/format'
import type { Context } from '../physics/sensor'
import { ringTime, simulateReceived } from '../physics/signal'
import { transitTimes } from '../physics/tof'
import { useUI } from '../state/store'

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/** Downstream and upstream received bursts on one time axis (µs). */
function buildData(ctx: Context): { data: uPlot.AlignedData; td: number; tu: number } {
  const d = ctx.d
  const f = d.freqKHz * 1000
  const { td, tu } = transitTimes(ctx.L0, ctx.cTrue, ctx.vPath)
  const fs = Math.max(20 * f, 1e6)
  const start = td - 15e-6
  const span = Math.min(ringTime(f, d.q) * 6, 900e-6) + (tu - td) + 30e-6
  const n = Math.round(span * fs)
  const common = { freqHz: f, q: d.q, fs, n, snrDb: ctx.snrDb }
  const down = simulateReceived({ ...common, arrival: td - start, seed: 3 })
  const up = simulateReceived({ ...common, arrival: tu - start, seed: 4 })
  const t = new Float64Array(n)
  for (let i = 0; i < n; i++) t[i] = (start + i / fs) * 1e6
  return { data: [t, down, up], td, tu }
}

export function WaveformPlot({ ctx, height = 180 }: { ctx: Context; height?: number }) {
  const host = useRef<HTMLDivElement>(null)
  const plot = useRef<uPlot | null>(null)
  const theme = useUI((s) => s.theme)
  const [cursorUs, setCursorUs] = useState<number | null>(null)
  const { data, td, tu } = useMemo(() => buildData(ctx), [ctx])

  // create (and re-create when the theme changes, so colours follow tokens)
  useEffect(() => {
    const el = host.current
    if (!el) return
    const grid = { stroke: cssVar('--line'), width: 1 }
    const axis = { stroke: cssVar('--faint'), grid, ticks: { show: false }, font: '11px Martian Mono, monospace' }
    const opts: uPlot.Options = {
      width: el.clientWidth,
      height,
      legend: { show: false },
      cursor: { y: false, points: { show: false } },
      scales: { x: { time: false }, y: { range: [-1.15, 1.15] } },
      axes: [
        { ...axis, label: 'time since transmit (µs)', labelFont: '11px Figtree, sans-serif', labelSize: 18, size: 36 },
        { ...axis, show: false },
      ],
      series: [
        {},
        { label: 'Downstream', stroke: cssVar('--series-1'), width: 2 },
        { label: 'Upstream', stroke: cssVar('--series-2'), width: 2 },
      ],
      hooks: {
        setCursor: [
          (u) => {
            const idx = u.cursor.idx
            setCursorUs(idx == null ? null : (u.data[0][idx] as number))
          },
        ],
      },
    }
    plot.current = new uPlot(opts, data, el)
    const ro = new ResizeObserver(() => plot.current?.setSize({ width: el.clientWidth, height }))
    ro.observe(el)
    return () => {
      ro.disconnect()
      plot.current?.destroy()
      plot.current = null
    }
    // data is pushed by the effect below; only rebuild on theme/height
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, height])

  useEffect(() => {
    plot.current?.setData(data, true)
  }, [data])

  return (
    <figure className="rounded-panel border border-line bg-panel p-4">
      <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-muted">
            <span className="h-0.5 w-4 rounded bg-series-1" aria-hidden /> downstream (with flow)
            <span className="font-mono text-fg">{fmt(td * 1e6, 2)} µs</span>
          </span>
          <span className="flex items-center gap-1.5 text-muted">
            <span className="h-0.5 w-4 rounded bg-series-2" aria-hidden /> upstream (against flow)
            <span className="font-mono text-fg">{fmt(tu * 1e6, 2)} µs</span>
          </span>
        </span>
        <span className="font-mono text-faint">
          {cursorUs != null ? `t = ${fmt(cursorUs, 1)} µs · ` : ''}Δt = {fmt((tu - td) * 1e9, 0)} ns · SNR {fmt(ctx.snrDb, 0)} dB
        </span>
      </figcaption>
      <div ref={host} className="w-full" role="img" aria-label={`Received bursts: downstream arrives at ${fmt(td * 1e6, 2)} µs, upstream at ${fmt(tu * 1e6, 2)} µs.`} />
    </figure>
  )
}
