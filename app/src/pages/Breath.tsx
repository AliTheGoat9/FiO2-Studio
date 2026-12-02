import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { axisStyle, EChart, tooltipStyle, type Tokens } from '../components/charts/EChart'
import { Group, LocalSlider, Segmented, Toggle } from '../components/controls'
import { FigureCard } from '../components/FigureCard'
import { PRESETS } from '../data/presets'
import { describeDesign, toCsv } from '../lib/describe'
import { fmt, signed } from '../lib/format'
import { DEFAULT_BREATH, simulateBreath, stepResponse, type BreathSettings, type FlowPattern } from '../physics/breath'
import { useDesign } from '../state/design'

/** Every n-th sample is drawn (the run is sampled at 50 Hz). */
const DRAW_EVERY = 2

function Swatch({ className, dashed }: { className: string; dashed?: boolean }) {
  return (
    <span
      className={clsx('inline-block h-0.5 w-4 rounded-full', dashed ? 'border-t-2 border-dashed bg-transparent' : className)}
      style={dashed ? { borderColor: 'var(--faint)' } : undefined}
      aria-hidden
    />
  )
}

function Legend() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        <Swatch className="bg-fg" /> true value
      </span>
      <span className="flex items-center gap-1.5">
        <Swatch className="bg-series-2" /> sensor, raw thermistor
      </span>
      <span className="flex items-center gap-1.5">
        <Swatch className="bg-series-1" /> sensor, lag-compensated
      </span>
      <span className="flex items-center gap-1.5">
        <Swatch className="" dashed /> set FiO₂
      </span>
    </p>
  )
}

// ── monitor numerics at the playhead ─────────────────────────────────────

function Numeric({ label, value, unit, sub, tone }: { label: string; value: string; unit: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-panel px-3 py-2.5">
      <p className="font-mono text-[11px] tracking-wider text-faint uppercase">{label}</p>
      <p className={clsx('font-mono text-3xl leading-tight tabular', tone ?? 'text-fg')}>
        {value}
        <span className="ml-1 text-sm text-faint">{unit}</span>
      </p>
      {sub && <p className="truncate text-xs text-muted">{sub}</p>}
    </div>
  )
}

// ── page ─────────────────────────────────────────────────────────────────

export default function Breath() {
  const design = useDesign((s) => s.design)
  const presetId = useDesign((s) => s.presetId)
  const applyPreset = useDesign((s) => s.applyPreset)
  const setD = useDesign((s) => s.set)
  const [s, setS] = useState<BreathSettings>(DEFAULT_BREATH)
  const patch = (p: Partial<BreathSettings>) => setS((x) => ({ ...x, ...p }))
  const run = useMemo(() => simulateBreath(design, s), [design, s])
  const n = run.t.length

  // playhead: real time, monitor-style sweep
  const reduce = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [head, setHead] = useState(reduce ? n - 1 : 0)
  const [playing, setPlaying] = useState(!reduce)
  const headRef = useRef(head)
  headRef.current = head
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    let acc = headRef.current * s.dt
    let lastDraw = 0
    const tick = (now: number) => {
      acc += (now - last) / 1000
      last = now
      const i = Math.min(n - 1, Math.floor(acc / s.dt))
      if (now - lastDraw > 80 || i >= n - 1) {
        setHead(i)
        lastDraw = now
      }
      if (i >= n - 1) {
        setPlaying(false)
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, n, s.dt])
  // a new run starts from wherever the playhead was, clamped
  useEffect(() => setHead((h) => Math.min(h, n - 1)), [n])

  const h = Math.min(head, n - 1)
  const reading = design.lagComp ? run.fio2Comp : run.fio2Raw
  const name = presetId ? PRESETS.find((p) => p.id === presetId)!.name : 'Custom design'

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Breath</h1>
          <p className="mt-1 max-w-prose text-muted">
            A ventilator breath through the sensor in the inspiratory limb, in real time. Each breath warms and cools the gas; a
            slow thermistor lags behind, and the FiO₂ reading swings with it. Halfway through, the set FiO₂ changes.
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

      <div className="grid gap-4 lg:grid-cols-[300px_1fr] [&>*]:min-w-0">
        <aside className="self-start rounded-panel border border-line bg-panel lg:sticky lg:top-20">
          <Group title="Ventilator">
            <LocalSlider
              label="Breath rate"
              value={s.rrBpm}
              min={6}
              max={35}
              step={1}
              unit="/min"
              onChange={(v) => patch({ rrBpm: v })}
            />
            <LocalSlider label="I:E  1 :" value={s.ieRatio} min={1} max={4} step={0.5} onChange={(v) => patch({ ieRatio: v })} />
            <LocalSlider
              label="Peak flow"
              value={s.peakLpm}
              min={10}
              max={120}
              step={1}
              unit="L/min"
              onChange={(v) => patch({ peakLpm: v })}
            />
            <Segmented<FlowPattern>
              label="Flow pattern"
              value={s.pattern}
              onChange={(v) => patch({ pattern: v })}
              options={[
                { value: 'square', label: 'Square' },
                { value: 'decelerating', label: 'Ramp' },
                { value: 'sine', label: 'Sine' },
              ]}
            />
          </Group>
          <Group title="Oxygen step">
            <LocalSlider
              label="Set FiO₂ before"
              value={s.fio2From}
              min={0.21}
              max={1}
              step={0.01}
              scale={100}
              unit="%"
              onChange={(v) => patch({ fio2From: v })}
            />
            <LocalSlider
              label="Set FiO₂ after"
              value={s.fio2To}
              min={0.21}
              max={1}
              step={0.01}
              scale={100}
              unit="%"
              onChange={(v) => patch({ fio2To: v })}
            />
            <LocalSlider
              label="Step at"
              value={s.stepAtS}
              min={0}
              max={s.durationS}
              step={1}
              unit="s"
              onChange={(v) => patch({ stepAtS: v })}
            />
            <LocalSlider
              label="Circuit volume"
              value={s.circuitL}
              min={0.1}
              max={2}
              step={0.05}
              unit="L"
              hint="Gas between the blender and the sensor. A new FiO₂ only arrives as fresh gas washes this volume out."
              onChange={(v) => patch({ circuitL: v })}
            />
          </Group>
          <Group title="Gas temperature">
            <LocalSlider
              label="Fresh gas"
              value={s.tempInspC}
              min={18}
              max={40}
              step={0.5}
              unit="°C"
              onChange={(v) => patch({ tempInspC: v })}
            />
            <LocalSlider
              label="Between breaths"
              value={s.tempExpC}
              min={18}
              max={40}
              step={0.5}
              unit="°C"
              hint="With no flow the gas in the sensor drifts to the tubing temperature. The swing between the two is what the thermistor has to follow."
              onChange={(v) => patch({ tempExpC: v })}
            />
          </Group>
          <Group title="Sensor">
            <Toggle
              label="Lag compensation"
              hint="T + τ(flow)·dT/dt. Changes the shared design."
              checked={design.lagComp}
              onChange={(v) => setD('lagComp', v)}
            />
            <p className="pb-1 text-xs text-faint">
              {name} · thermistor τ {fmt(run.stats.tauMin, 1)}–{fmt(run.stats.tauMax, 1)} s over the breath
            </p>
          </Group>
        </aside>

        <div className="grid gap-4 [&>*]:min-w-0">
          <section aria-label="Monitor at the playhead" className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Numeric
              label="FiO₂ read"
              value={fmt(reading[h] * 100, 1)}
              unit="%"
              tone="text-oxygen"
              sub={`true ${fmt(run.fio2True[h] * 100, 1)} % · error ${signed((reading[h] - run.fio2True[h]) * 100, 1)} pp`}
            />
            <Numeric
              label="Flow read"
              value={fmt(run.flowRead[h], 0)}
              unit="L/min"
              tone="text-flow"
              sub={`true ${fmt(run.flowTrue[h], 0)} L/min`}
            />
            <Numeric
              label="Thermistor"
              value={fmt(run.tempTherm[h], 1)}
              unit="°C"
              tone="text-pressure"
              sub={`gas ${fmt(run.tempGas[h], 1)} °C · τ ${fmt(run.tau[h], 2)} s`}
            />
            <Numeric
              label="Time"
              value={fmt(run.t[h], 1)}
              unit="s"
              sub={`of ${fmt(s.durationS, 0)} s · ${s.rrBpm} breaths/min`}
            />
          </section>

          <RunFigure run={run} head={h} playing={playing} setPlaying={setPlaying} setHead={setHead} n={n} />

          <section
            aria-label="Run statistics"
            className="grid grid-cols-2 gap-3 rounded-panel border border-line bg-panel p-4 sm:grid-cols-4"
          >
            <Stat label="FiO₂ error, every reading (RMS)" a={run.stats.rmsRawPp} b={run.stats.rmsCompPp} />
            <Stat label="FiO₂ error, breath average (RMS)" a={run.stats.breathRawPp} b={run.stats.breathCompPp} />
            <div>
              <p className="text-[11px] text-faint">Breath-averaged reading within 2 pp of the new FiO₂</p>
              <p className="font-mono text-sm tabular text-fg">
                {run.stats.settleS === null ? 'not within the run' : `${fmt(run.stats.settleS, 1)} s after the step`}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-faint">Tidal volume, last breath</p>
              <p className="font-mono text-sm tabular text-fg">
                {fmt(run.stats.vtReadMl, 0)} mL read · {fmt(run.stats.vtTrueMl, 0)} true
              </p>
            </div>
          </section>

          <LagFigure />
        </div>
      </div>
    </div>
  )
}

function Stat({ label, a, b }: { label: string; a: number; b: number }) {
  return (
    <div>
      <p className="text-[11px] text-faint">{label}</p>
      <p className="font-mono text-sm tabular">
        <span className="text-series-2">{fmt(a, 2)}</span> <span className="text-faint">raw ·</span>{' '}
        <span className="text-series-1">{fmt(b, 2)}</span> <span className="text-faint">comp. pp</span>
      </p>
    </div>
  )
}

// ── the run ──────────────────────────────────────────────────────────────

interface RunFigureProps {
  run: ReturnType<typeof simulateBreath>
  head: number
  n: number
  playing: boolean
  setPlaying: (p: boolean) => void
  setHead: (h: number) => void
}

function RunFigure({ run, head, n, playing, setPlaying, setHead }: RunFigureProps) {
  const design = useDesign((s) => s.design)
  const build = useCallback(
    (t: Tokens) => {
      const pts = (ys: Float64Array, scale = 1) => {
        const out: (number[] | null)[] = []
        for (let i = 0; i <= head; i += DRAW_EVERY) out.push([run.t[i], ys[i] * scale])
        return out
      }
      const tMax = run.t[n - 1]
      const xAxis = (gi: number, last: boolean) => ({
        type: 'value' as const,
        gridIndex: gi,
        min: 0,
        max: tMax,
        ...axisStyle(t, last ? 'time (s)' : undefined),
        axisLabel: { ...axisStyle(t).axisLabel, show: last, formatter: (v: number) => fmt(v, 0) },
      })
      const yAxis = (gi: number, name: string, min?: number, max?: number) => ({
        type: 'value' as const,
        gridIndex: gi,
        min,
        max,
        scale: true,
        ...axisStyle(t, name),
        nameGap: 40,
        nameTextStyle: { ...axisStyle(t).nameTextStyle, fontSize: 11 },
      })
      const line = (name: string, gi: number, data: (number[] | null)[], color: string, width = 1.5, dashed = false) => ({
        name,
        type: 'line' as const,
        xAxisIndex: gi,
        yAxisIndex: gi,
        data,
        symbol: 'none',
        animation: false,
        lineStyle: { color, width, type: dashed ? ('dashed' as const) : ('solid' as const) },
      })
      // The playhead is always present and only hidden at the end of the run: ECharts crashes
      // ("reading 'coord'") when a merged markLine goes from no data back to one item (Replay).
      const playhead = {
        symbol: 'none',
        silent: true,
        animation: false,
        label: { show: false },
        lineStyle: { color: t.faint, width: 1, type: 'solid' as const, opacity: head < n - 1 ? 1 : 0 },
        data: [{ xAxis: run.t[Math.max(0, Math.min(head, n - 1))] }],
      }
      const temps = [...run.tempGas, ...run.tempTherm]
      const tLo = Math.floor(Math.min(...temps) - 0.5)
      const tHi = Math.ceil(Math.max(...temps) + 0.5)
      return {
        grid: [
          { left: 64, right: 20, top: 16, height: '22%' },
          { left: 64, right: 20, top: '34%', height: '22%' },
          { left: 64, right: 20, top: '64%', height: '26%' },
        ],
        tooltip: {
          trigger: 'axis',
          ...tooltipStyle(t),
          axisPointer: { link: [{ xAxisIndex: 'all' }] },
          valueFormatter: (v: number) => fmt(v, 2),
        },
        axisPointer: { link: [{ xAxisIndex: 'all' }] },
        xAxis: [xAxis(0, false), xAxis(1, false), xAxis(2, true)],
        yAxis: [yAxis(0, 'flow (L/min)', 0), yAxis(1, 'temp. (°C)', tLo, tHi), yAxis(2, 'FiO₂ (%)')],
        series: [
          { ...line('flow, true', 0, pts(run.flowTrue), t.fg, 1.5), markLine: playhead },
          line('flow, read', 0, pts(run.flowRead), t.s1, 1),
          { ...line('compensated', 1, pts(run.tempComp), t.s1, 1), markLine: playhead },
          line('thermistor', 1, pts(run.tempTherm), t.s2, 1.5),
          line('gas temperature', 1, pts(run.tempGas), t.fg, 1.5),
          { ...line('set FiO₂', 2, pts(run.fio2Set, 100), t.faint, 1, true), markLine: playhead },
          line('FiO₂ compensated', 2, pts(run.fio2Comp, 100), t.s1, 1),
          line('FiO₂ raw', 2, pts(run.fio2Raw, 100), t.s2, 1.5),
          line('true FiO₂', 2, pts(run.fio2True, 100), t.fg, 1.5),
        ],
      }
    },
    [run, head, n],
  )

  const csv = () =>
    toCsv(
      [
        't_s',
        'flow_true_lpm',
        'flow_read_lpm',
        'temp_gas_c',
        'temp_thermistor_c',
        'temp_comp_c',
        'tau_s',
        'fio2_set',
        'fio2_true',
        'fio2_raw',
        'fio2_comp',
      ],
      Array.from({ length: n }, (_, i) => [
        run.t[i].toFixed(3),
        run.flowTrue[i].toFixed(3),
        run.flowRead[i].toFixed(3),
        run.tempGas[i].toFixed(4),
        run.tempTherm[i].toFixed(4),
        run.tempComp[i].toFixed(4),
        run.tau[i].toFixed(4),
        run.fio2Set[i].toFixed(4),
        run.fio2True[i].toFixed(5),
        run.fio2Raw[i].toFixed(5),
        run.fio2Comp[i].toFixed(5),
      ]),
    )

  const done = head >= n - 1
  return (
    <FigureCard
      title="A run of breaths through the sensor"
      filename="breath_run"
      csv={csv}
      caption={`Ventilator breaths through the sensor in the inspiratory limb, sampled every ${DEFAULT_BREATH.dt * 1000} ms. Top: flow; middle: gas temperature and the thermistor (raw and lag-compensated); bottom: FiO₂. Neutral line: true value; amber: sensor with the raw thermistor; blue: sensor with lag compensation; dashed: set FiO₂. Static biases are on the Error budget page; here only lag, readout noise, timing jitter and the flow profile act. Design: ${describeDesign(design, ['fio2', 'flowLpm', 'tempC'])}.`}
      controls={
        <>
          <button
            onClick={() => {
              if (done) setHead(0)
              setPlaying(!playing)
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-fg transition-colors hover:border-faint"
          >
            {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
            {playing ? 'Pause' : done ? 'Replay' : 'Play'}
          </button>
          <button
            onClick={() => {
              setPlaying(false)
              setHead(n - 1)
            }}
            disabled={done}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-muted transition-colors hover:text-fg disabled:opacity-40"
          >
            Show whole run
          </button>
          <button
            onClick={() => {
              setHead(0)
              setPlaying(true)
            }}
            aria-label="Restart"
            className="grid size-9 place-items-center rounded-lg border border-line text-muted transition-colors hover:text-fg"
          >
            <RotateCcw className="size-3.5" aria-hidden />
          </button>
          <span className="hidden md:inline" data-html2canvas-ignore>
            <Legend />
          </span>
        </>
      }
    >
      <div className="mb-2 md:hidden">
        <Legend />
      </div>
      <EChart build={build} height={560} ariaLabel="Flow, temperature and FiO₂ over a run of ventilator breaths" />
    </FigureCard>
  )
}

// ── thermistor lag at two flows ─────────────────────────────────────────

const LAG_FLOWS = [5, 60]

function LagFigure() {
  const design = useDesign((s) => s.design)
  const runs = useMemo(() => LAG_FLOWS.map((q) => ({ q, ...stepResponse(design, q, 22, 30, 20) })), [design])
  const build = useCallback(
    (t: Tokens) => {
      const colours = [t.s2, t.s1]
      return {
        grid: { left: 56, right: 24, top: 28, bottom: 44 },
        tooltip: { trigger: 'axis', ...tooltipStyle(t), valueFormatter: (v: number) => `${fmt(v, 2)} °C` },
        xAxis: { type: 'value', min: -2, max: 20, ...axisStyle(t, 'time after the gas steps 22 → 30 °C (s)') },
        yAxis: { type: 'value', min: 21, max: 31, ...axisStyle(t, 'temperature (°C)'), nameGap: 36 },
        series: [
          {
            name: 'gas',
            type: 'line',
            symbol: 'none',
            data: [
              [-2, 22],
              [0, 22],
              [0, 30],
              [20, 30],
            ],
            lineStyle: { color: t.fg, width: 1.5 },
            markLine: {
              symbol: 'none',
              silent: true,
              lineStyle: { color: t.muted, type: 'dashed' as const, width: 1 },
              label: { color: t.muted, fontFamily: t.body, fontSize: 11, position: 'insideStartTop' as const },
              data: [{ yAxis: 22 + 8 * 0.632, label: { formatter: '63 % of the step' } }],
            },
          },
          ...runs.map((r, i) => ({
            name: `${r.q} L/min`,
            type: 'line',
            symbol: 'none',
            data: [[-2, 22], ...Array.from(r.t, (x, j) => [x, r.y[j]]).filter((_, j) => j % 5 === 0)],
            lineStyle: { color: colours[i], width: 2 },
            markPoint: {
              symbol: 'circle',
              symbolSize: 8,
              itemStyle: { color: colours[i], borderColor: t.panel, borderWidth: 2 },
              label: {
                show: true,
                position: i === 0 ? 'right' : 'left',
                color: t.fg,
                fontFamily: t.mono,
                fontSize: 11,
                formatter: `${r.q} L/min: τ = ${fmt(r.tau, 2)} s`,
              },
              data: [{ coord: [r.tau, 22 + 8 * 0.632] }],
            },
          })),
        ],
      }
    },
    [runs],
  )
  const csv = () =>
    toCsv(
      ['t_s', ...runs.map((r) => `therm_${r.q}lpm_c`)],
      Array.from(runs[0].t, (x, j) => [x.toFixed(3), ...runs.map((r) => r.y[j].toFixed(4))]),
    )
  return (
    <FigureCard
      title="The thermistor is faster when the gas moves"
      filename="thermistor_lag_two_flows"
      csv={csv}
      caption={`Thermistor response to a 22 → 30 °C gas step at ${LAG_FLOWS.join(' and ')} L/min. τ falls with flow because forced convection (Ranz–Marshall) carries heat to the bead faster: τ = C / G(v). Bead Ø${fmt(design.beadMm, 1)} mm, still-air τ ${fmt(design.tauStillS, 1)} s, ${fmt(design.dissStillMWperK, 1)} mW/K, bore ${fmt(design.boreMm, 0)} mm.`}
      controls={
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <Swatch className="bg-fg" /> gas
          </span>
          {runs.map((r, i) => (
            <span key={r.q} className="flex items-center gap-1.5">
              <Swatch className={i === 0 ? 'bg-series-2' : 'bg-series-1'} /> {r.q} L/min
            </span>
          ))}
        </p>
      }
    >
      <EChart build={build} height={300} ariaLabel="Thermistor step response at two flows" />
    </FigureCard>
  )
}
