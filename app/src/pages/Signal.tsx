import { useCallback, useEffect, useMemo, useState } from 'react'
import { clsx } from 'clsx'
import { TriangleAlert } from 'lucide-react'
import { axisStyle, EChart, tooltipStyle, type Tokens } from '../components/charts/EChart'
import { ParamSlider } from '../components/controls'
import { FigureCard } from '../components/FigureCard'
import { PRESETS } from '../data/presets'
import { describeDesign, toCsv } from '../lib/describe'
import { fmt, signed } from '../lib/format'
import { context } from '../physics/sensor'
import { burstView, correlationView, cycleSkipView, methodComparison, THRESHOLD_FRAC } from '../physics/signalView'
import type { TimingMethod } from '../physics/types'
import { useDesign } from '../state/design'

const METHOD_LABEL: Record<TimingMethod, string> = {
  threshold: 'Threshold (comparator + timer)',
  tdc: 'TDC chip (zero crossings)',
  xcorr: 'Cross-correlation (ADC + MCU)',
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'alarm' | 'ok' }) {
  return (
    <div>
      <p className="text-[11px] text-faint">{label}</p>
      <p className={clsx('font-mono text-sm tabular', tone === 'alarm' ? 'text-alarm' : tone === 'ok' ? 'text-flow' : 'text-fg')}>
        {value}
      </p>
    </div>
  )
}

const markV = (_t: Tokens, x: number, color: string, text: string, type: 'solid' | 'dashed' = 'dashed') => ({
  xAxis: x,
  lineStyle: { color, type, width: 1.5 },
  label: { formatter: text, color, fontFamily: '"Figtree", sans-serif', fontSize: 11, position: 'end' as const },
})

// ── received burst ───────────────────────────────────────────────────────

function BurstFigure() {
  const design = useDesign((s) => s.design)
  const ctx = useMemo(() => context(design), [design])
  const b = useMemo(() => burstView(ctx), [ctx])
  const lateCycles = (b.thresholdUs - b.arrivalUs) / b.periodUs

  const build = useCallback(
    (t: Tokens) => ({
      grid: { left: 48, right: 24, top: 34, bottom: 44 },
      tooltip: { trigger: 'axis', ...tooltipStyle(t), valueFormatter: (v: number) => fmt(v, 3) },
      xAxis: {
        type: 'value',
        min: b.t[0],
        max: b.t.at(-1),
        ...axisStyle(t, 'time since transmit (µs)'),
        axisLabel: { ...axisStyle(t).axisLabel, formatter: (v: number) => fmt(v, 0), showMinLabel: false, showMaxLabel: false },
      },
      yAxis: {
        type: 'value',
        min: -1.25,
        max: 1.25,
        ...axisStyle(t, 'amplitude (peak = 1)'),
        nameGap: 32,
        axisLabel: { ...axisStyle(t).axisLabel, formatter: (v: number) => fmt(v, 1) },
      },
      series: [
        {
          name: 'received',
          type: 'line',
          symbol: 'none',
          data: b.t.map((x, i) => [x, b.y[i]]),
          lineStyle: { color: t.s1, width: 1.2 },
          markLine: {
            symbol: 'none',
            silent: true,
            data: [
              markV(t, b.arrivalUs, t.muted, 'true arrival'),
              markV(t, b.thresholdUs, t.s2, `threshold fires (+${fmt(lateCycles, 1)} cycles)`, 'solid'),
              { yAxis: b.threshold, lineStyle: { color: t.s2, type: 'dashed', width: 1 }, label: { show: false } },
            ],
          },
        },
        {
          name: 'envelope',
          type: 'line',
          symbol: 'none',
          data: b.t.map((x, i) => [x, b.env[i]]),
          lineStyle: { color: t.faint, type: 'dashed', width: 1 },
        },
        {
          name: '−envelope',
          type: 'line',
          symbol: 'none',
          data: b.t.map((x, i) => [x, -b.env[i]]),
          lineStyle: { color: t.faint, type: 'dashed', width: 1 },
          tooltip: { show: false },
        },
        {
          name: 'ADC samples',
          type: 'scatter',
          symbolSize: 3,
          data: b.sampleT.map((x, i) => [x, b.sampleY[i]]),
          itemStyle: { color: t.fg, opacity: 0.55 },
        },
      ],
    }),
    [b, lateCycles],
  )

  const csv = () =>
    toCsv(
      ['t_us', 'received', 'envelope'],
      b.t.map((x, i) => [x.toFixed(4), b.y[i].toFixed(5), b.env[i].toFixed(5)]),
    )

  return (
    <FigureCard
      title="The received burst"
      filename="signal_received_burst"
      csv={csv}
      caption={`Downstream burst as the receiver sees it: ${design.freqKHz} kHz, Q ${design.q} (ring time τr = ${fmt((design.q / (Math.PI * design.freqKHz * 1000)) * 1e6, 0)} µs), received SNR ${fmt(ctx.snrDb, 0)} dB. Dots: ADC samples at ${design.adcMsps} MS/s (${fmt(b.samplesPerCycle, 0)} per cycle). Dashed: envelope and the ${THRESHOLD_FRAC * 100} % threshold. Design: ${describeDesign(design)}.`}
      controls={
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-series-1" aria-hidden /> received
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-fg/60" aria-hidden /> ADC samples
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-series-2" aria-hidden /> threshold
          </span>
        </p>
      }
    >
      <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="transit (downstream)" value={`${fmt(b.arrivalUs, 2)} µs`} />
        <Stat label="one period" value={`${fmt(b.periodUs, 1)} µs`} />
        <Stat label="threshold fires after" value={`${fmt(b.thresholdUs - b.arrivalUs, 1)} µs`} />
        <Stat label="samples per cycle" value={fmt(b.samplesPerCycle, 1)} tone={b.samplesPerCycle < 4 ? 'alarm' : undefined} />
      </div>
      <EChart build={build} height={300} ariaLabel="Received ultrasonic burst with envelope, ADC samples and threshold" />
    </FigureCard>
  )
}

// ── correlation ──────────────────────────────────────────────────────────

function CorrelationFigure() {
  const design = useDesign((s) => s.design)
  const ctx = useMemo(() => context(design), [design])
  const c = useMemo(() => correlationView(ctx), [ctx])
  const errNs = c.peakNs - c.trueNs

  const build = useCallback(
    (t: Tokens) => ({
      grid: { left: 52, right: 24, top: 34, bottom: 44 },
      tooltip: {
        trigger: 'axis',
        ...tooltipStyle(t),
        formatter: (ps: { data: [number, number] }[]) => `lag ${fmt(ps[0].data[0], 0)} ns<br/><b>${fmt(ps[0].data[1], 3)}</b>`,
      },
      xAxis: {
        type: 'value',
        min: c.lagNs[0],
        max: c.lagNs.at(-1),
        ...axisStyle(t, 'lag, upstream − downstream (ns)'),
        axisLabel: {
          ...axisStyle(t).axisLabel,
          formatter: (v: number) => fmt(v / 1000, 0) + ' µs',
          showMinLabel: false,
          showMaxLabel: false,
        },
      },
      yAxis: {
        type: 'value',
        min: -1.05,
        max: 1.05,
        ...axisStyle(t, 'correlation (peak = 1)'),
        nameGap: 34,
        axisLabel: { ...axisStyle(t).axisLabel, formatter: (v: number) => fmt(v, 1) },
      },
      series: [
        {
          name: 'correlation',
          type: 'line',
          symbol: 'circle',
          symbolSize: 3,
          showSymbol: c.lagNs.length < 400,
          data: c.lagNs.map((x, i) => [x, c.corr[i]]),
          lineStyle: { color: t.s1, width: 1.5 },
          itemStyle: { color: t.s1 },
          markLine: {
            symbol: 'none',
            silent: true,
            data: [
              {
                ...markV(t, c.trueNs, t.muted, 'true Δt'),
                label: { formatter: 'true Δt', color: t.muted, fontSize: 11, position: 'start' as const },
              },
              markV(t, c.peakNs, t.s2, 'peak found', 'solid'),
              {
                yAxis: c.sidePeak,
                lineStyle: { color: t.faint, type: 'dotted', width: 1 },
                label: { formatter: `side peak ${fmt(c.sidePeak, 2)}`, color: t.faint, fontSize: 10, position: 'insideStartTop' },
              },
            ],
          },
        },
      ],
    }),
    [c],
  )

  const csv = () =>
    toCsv(
      ['lag_ns', 'correlation'],
      c.lagNs.map((x, i) => [x.toFixed(2), c.corr[i].toFixed(5)]),
    )

  return (
    <FigureCard
      title="Cross-correlation finds Δt"
      filename="signal_cross_correlation"
      csv={csv}
      caption={`Correlation of the upstream record against the downstream record, ±2 periods of lag. The peak, refined by a parabola through the three highest samples, gives the flow-induced Δt. Neighbouring peaks sit one period (${fmt(1000 / design.freqKHz, 1)} µs) away; at low SNR and high Q the detector can lock onto one of them. Design: ${describeDesign(design)}.`}
    >
      <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="true Δt" value={`${fmt(c.trueNs, 1)} ns`} />
        <Stat label="found" value={`${fmt(c.peakNs, 1)} ns`} />
        <Stat label="error (one shot)" value={`${signed(errNs, 2)} ns`} />
        <Stat label="sample spacing" value={`${fmt(c.sampleNs, 0)} ns`} />
        <Stat
          label="peak margin over neighbour"
          value={`${fmt((1 - c.sidePeak) * 100, 1)} %`}
          tone={Math.abs(errNs) > 500 / design.freqKHz ? 'alarm' : undefined}
        />
      </div>
      <EChart build={build} height={280} ariaLabel="Cross-correlation of upstream and downstream records" />
    </FigureCard>
  )
}

// ── forced cycle-skip ────────────────────────────────────────────────────

function CycleSkipFigure() {
  const design = useDesign((s) => s.design)
  const ctx = useMemo(() => context(design), [design])
  const skipAt = useMemo(() => cycleSkipView(ctx, 0).skipAtDrop, [ctx])
  const [drop, setDrop] = useState(() => Math.min(0.6, Math.ceil(skipAt * 100 + 2) / 100))
  // When the transducer changes, start again just past its skip point.
  useEffect(() => setDrop(Math.min(0.6, Math.ceil(skipAt * 100 + 2) / 100)), [skipAt])
  const v = useMemo(() => cycleSkipView(ctx, drop), [ctx, drop])

  const build = useCallback(
    (t: Tokens) => {
      const lo = v.t1 - 2.5 * v.periodUs
      const hi = (Number.isFinite(v.t2) ? Math.max(v.t1, v.t2) : v.t1) + 2 * v.periodUs
      const clip = (ys: number[]) => v.t.map((x, i) => [x, ys[i]]).filter(([x]) => x >= lo && x <= hi)
      return {
        grid: { left: 48, right: 24, top: 34, bottom: 44 },
        tooltip: { trigger: 'axis', ...tooltipStyle(t), valueFormatter: (x: number) => fmt(x, 3) },
        xAxis: {
          type: 'value',
          min: lo,
          max: hi,
          ...axisStyle(t, 'time since transmit (µs)'),
          axisLabel: { ...axisStyle(t).axisLabel, formatter: (x: number) => fmt(x, 0), showMinLabel: false, showMaxLabel: false },
        },
        yAxis: {
          type: 'value',
          min: -1,
          max: 1,
          ...axisStyle(t, 'amplitude'),
          nameGap: 32,
          axisLabel: { ...axisStyle(t).axisLabel, formatter: (x: number) => fmt(x, 1) },
        },
        series: [
          {
            name: 'full amplitude',
            type: 'line',
            symbol: 'none',
            data: clip(v.full),
            lineStyle: { color: t.s1, width: 1.8 },
            markLine: {
              symbol: 'none',
              silent: true,
              data: [
                {
                  yAxis: v.threshold,
                  lineStyle: { color: t.muted, type: 'dashed', width: 1 },
                  label: { formatter: 'threshold', color: t.muted, fontSize: 10, position: 'insideStartTop' },
                },
                markV(t, v.t1, t.s1, 'fires here', 'solid'),
                ...(Number.isFinite(v.t2) && v.skipped ? [markV(t, v.t2, t.s2, `+${fmt(v.jumpUs, 1)} µs`, 'solid')] : []),
              ],
            },
            markArea: v.skipped
              ? { silent: true, itemStyle: { color: t.alarm, opacity: 0.08 }, data: [[{ xAxis: v.t1 }, { xAxis: v.t2 }]] }
              : undefined,
          },
          {
            name: `amplitude −${fmt(drop * 100, 0)} %`,
            type: 'line',
            symbol: 'none',
            data: clip(v.reduced),
            lineStyle: { color: t.s2, width: 1.8 },
          },
        ],
      }
    },
    [v, drop],
  )

  const csv = () =>
    toCsv(
      ['t_us', 'full', 'reduced'],
      v.t.map((x, i) => [x.toFixed(4), v.full[i].toFixed(5), v.reduced[i].toFixed(5)]),
    )
  const flowErr = v.flowLpm - v.trueFlowLpm

  return (
    <FigureCard
      title="Forced cycle-skip"
      filename={`signal_cycle_skip_${Math.round(drop * 100)}pct`}
      csv={csv}
      caption={`Rising edge of the same burst at full amplitude and ${fmt(drop * 100, 0)} % weaker, noise-free, with a ${THRESHOLD_FRAC * 100} % fixed threshold. ${design.freqKHz} kHz, Q ${design.q}: a drop of more than ${fmt(v.skipAtDrop * 100, 1)} % moves the first crossing to a later cycle. ${v.skipped ? `Here it jumps ${fmt(v.jumpUs, 1)} µs (${v.cycles} period${v.cycles > 1 ? 's' : ''} of ${fmt(v.periodUs, 1)} µs); read on the downstream path that gives an FiO₂ error of ${signed(v.fio2Pp, 0)} pp and a flow error of ${signed(flowErr, 0)} L/min. ` : ''}Cross-correlation on the same two records moves by ${fmt(Math.abs(v.xcorrShiftNs), 2)} ns. Design: ${describeDesign(design)}.`}
      controls={
        <label data-tour="cycle-skip" className="flex flex-wrap items-center gap-3 text-xs text-muted">
          Amplitude drop
          <span className="relative h-6 w-40 sm:w-56">
            <span
              className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-line"
              aria-hidden
            >
              <span className="block h-full rounded-full bg-sound/70" style={{ width: `${(drop / 0.6) * 100}%` }} />
            </span>
            <span
              className="pointer-events-none absolute top-1/2 h-3 w-px -translate-y-1/2 bg-alarm"
              style={{ left: `${(v.skipAtDrop / 0.6) * 100}%` }}
              title="cycle-skip point"
              aria-hidden
            />
            <input
              type="range"
              min={0}
              max={0.6}
              step={0.01}
              value={drop}
              onChange={(e) => setDrop(Number(e.target.value))}
              className="param-range absolute inset-0 w-full cursor-pointer appearance-none bg-transparent"
              aria-valuetext={`${fmt(drop * 100, 0)} percent`}
            />
          </span>
          <output className="w-10 font-mono text-fg tabular">{fmt(drop * 100, 0)} %</output>
          <span className="text-faint">skips above {fmt(v.skipAtDrop * 100, 1)} %</span>
        </label>
      }
    >
      <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat
          label="threshold jump"
          value={v.skipped ? `${fmt(v.jumpUs, 2)} µs` : `${fmt(v.jumpUs * 1000, 0)} ns`}
          tone={v.skipped ? 'alarm' : 'ok'}
        />
        <Stat label="periods skipped" value={String(v.cycles)} tone={v.cycles ? 'alarm' : 'ok'} />
        <Stat
          label="FiO₂ read error"
          value={`${signed(v.fio2Pp, v.skipped ? 0 : 2)} pp`}
          tone={Math.abs(v.fio2Pp) > 5 ? 'alarm' : undefined}
        />
        <Stat
          label="flow read"
          value={`${fmt(v.flowLpm, 0)} L/min (true ${fmt(v.trueFlowLpm, 0)})`}
          tone={Math.abs(flowErr) > 3 ? 'alarm' : undefined}
        />
        <Stat label="cross-correlation shift" value={`${fmt(Math.abs(v.xcorrShiftNs), 2)} ns`} tone="ok" />
      </div>
      <EChart
        build={build}
        height={280}
        ariaLabel="Rising edge at two amplitudes, showing the threshold crossing jump by one period"
      />
      <div className="mt-3 grid gap-3 rounded-xl border border-line bg-panel-2 p-3 text-sm text-muted sm:grid-cols-2">
        <p>
          <span className="font-medium text-fg">Why exactly one period.</span> A threshold detector fires on the first crest that
          reaches the threshold. Weaken the signal and that crest falls short, so the detector fires on the next one, which comes
          exactly 1/f = {fmt(v.periodUs, 1)} µs later. The jump is whole cycles, never a small drift.
        </p>
        <p>
          <span className="font-medium text-fg">Why it matters.</span> The transit is only {fmt(ctx.transit * 1e6, 0)} µs, so one
          period is {fmt((v.periodUs / (ctx.transit * 1e6)) * 100, 1)} % of it. That is a gross FiO₂ and flow error, not noise.
          Gas temperature, humidity, tube condensation and transducer ageing all change the amplitude. Cross-correlation compares
          the whole waveform shape, so a change in amplitude does not move it.
        </p>
      </div>
    </FigureCard>
  )
}

// ── timing methods ───────────────────────────────────────────────────────

function MethodsFigure() {
  const design = useDesign((s) => s.design)
  const setParam = useDesign((s) => s.set)
  const rows = useMemo(() => methodComparison(design), [design])
  const maxLog = Math.log10(Math.max(...rows.map((r) => r.sigmaNs)) * 2)
  const minLog = Math.log10(Math.min(...rows.map((r) => r.sigmaNs)) / 2)
  const csv = () =>
    toCsv(
      ['method', 'sigma_t_ns', 'fio2_pp', 'cycle_skip_risk'],
      rows.map((r) => [r.method, r.sigmaNs.toFixed(4), r.fio2Pp.toFixed(4), String(r.skipRisk)]),
    )
  return (
    <FigureCard
      title="Three ways to time the burst"
      filename="signal_timing_methods"
      csv={csv}
      caption={`Timing error per reading (1σ, after averaging ${design.averaging} shots) and the FiO₂ error it causes, for each timing method on the same acoustics. Bar length is logarithmic. Design: ${describeDesign(design, ['timing'])}.`}
    >
      <div className="grid gap-2">
        {rows.map((r) => {
          const w = ((Math.log10(r.sigmaNs) - minLog) / (maxLog - minLog)) * 100
          const active = design.timing === r.method
          return (
            <button
              key={r.method}
              onClick={() => setParam('timing', r.method)}
              aria-pressed={active}
              className={clsx(
                'grid items-center gap-x-4 gap-y-1 rounded-xl border px-3 py-2.5 text-left transition-colors sm:grid-cols-[15rem_1fr_7rem_7rem]',
                active ? 'border-sound/60 bg-sound/10' : 'border-line hover:border-faint',
              )}
            >
              <span className="text-sm text-fg">
                {METHOD_LABEL[r.method]}
                {active && <span className="ml-2 text-xs text-sound">in use</span>}
              </span>
              <span className="h-2 rounded-full bg-line" aria-hidden>
                <span className="block h-full rounded-full bg-series-1" style={{ width: `${Math.max(2, w)}%` }} />
              </span>
              <span className="font-mono text-sm tabular text-fg">
                σt {r.sigmaNs >= 10 ? fmt(r.sigmaNs, 0) : fmt(r.sigmaNs, 2)} ns
              </span>
              <span className="flex items-center gap-1.5 font-mono text-sm tabular text-muted">
                {fmt(r.fio2Pp, 2)} pp
                {r.skipRisk && <TriangleAlert className="size-3.5 text-pressure" aria-label="cycle-skip risk" />}
              </span>
            </button>
          )
        })}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-faint">
        {rows.some((r) => r.skipRisk) && (
          <>
            <TriangleAlert className="size-3.5 text-pressure" aria-hidden /> exposed to cycle-skips at this Q.
          </>
        )}{' '}
        Click a row to use that method.
      </p>
    </FigureCard>
  )
}

// ── page ─────────────────────────────────────────────────────────────────

export default function Signal() {
  const presetId = useDesign((s) => s.presetId)
  const applyPreset = useDesign((s) => s.applyPreset)
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Signal</h1>
          <p className="mt-1 max-w-prose text-muted">
            What the receiver actually sees, how the arrival time is found, and how a simple detector can be fooled by a whole
            cycle.
          </p>
        </div>
        <div role="group" aria-label="Load a preset" className="flex gap-1 rounded-xl border border-line bg-panel p-1">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => applyPreset(p.id)}
              aria-pressed={presetId === p.id}
              className={clsx(
                'min-h-9 rounded-lg px-3 text-xs transition-colors duration-150',
                presetId === p.id ? 'bg-panel-2 text-fg' : 'text-muted hover:text-fg',
              )}
            >
              {p.name}
            </button>
          ))}
        </div>
      </header>
      <section
        aria-label="Signal settings"
        className="mb-4 grid gap-x-6 rounded-panel border border-line bg-panel px-4 py-1 sm:grid-cols-2 lg:grid-cols-4"
      >
        <ParamSlider k="freqKHz" />
        <ParamSlider k="q" />
        <ParamSlider k="snrRefDb" />
        <ParamSlider k="adcMsps" />
      </section>
      <div className="grid gap-4 [&>*]:min-w-0">
        <BurstFigure />
        <CorrelationFigure />
        <CycleSkipFigure />
        <MethodsFigure />
      </div>
    </div>
  )
}
