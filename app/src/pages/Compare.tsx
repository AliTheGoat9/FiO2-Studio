import { useCallback, useMemo } from 'react'
import { clsx } from 'clsx'
import { ArrowDownRight, ArrowUpRight, CircleCheck, CircleX, Equal, Snowflake } from 'lucide-react'
import { create } from 'zustand'
import { compareOption, compareRows } from '../components/charts/budgetCompare'
import { axisStyle, EChart, tooltipStyle, type Tokens } from '../components/charts/EChart'
import { FigureCard } from '../components/FigureCard'
import { PRESETS, type Preset } from '../data/presets'
import { compute, useAsyncJob } from '../lib/compute'
import { describeDesign, toCsv } from '../lib/describe'
import { fmt, signed } from '../lib/format'
import { PARAMS } from '../physics/params'
import { context, evaluate, readFio2, TIER_PP, type Evaluation } from '../physics/sensor'
import { linspace, type SweepRow } from '../physics/sweep'
import type { Design } from '../physics/types'
import { useDesign } from '../state/design'

// ── slots ────────────────────────────────────────────────────────────────

type Source = 'current' | Preset['id'] | 'frozen'
interface Slot {
  source: Source
  frozen: Design | null
}

const STORE_KEY = 'fio2-studio.compare'

function loadSlots(): { a: Slot; b: Slot } {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const v = JSON.parse(raw) as { a: Slot; b: Slot }
      if (v?.a?.source && v?.b?.source) return v
    }
  } catch {
    /* storage unavailable */
  }
  return { a: { source: 'm2', frozen: null }, b: { source: 'clinical', frozen: null } }
}

interface CompareState {
  a: Slot
  b: Slot
  setSlot: (which: 'a' | 'b', s: Slot) => void
}

const useCompare = create<CompareState>((set, get) => ({
  ...loadSlots(),
  setSlot: (which, s) => {
    set({ [which]: s } as Pick<CompareState, 'a'>)
    try {
      const { a, b } = get()
      localStorage.setItem(STORE_KEY, JSON.stringify({ a, b }))
    } catch {
      /* storage unavailable */
    }
  },
}))

const selectCls =
  'min-h-9 min-w-0 rounded-lg border border-line bg-panel-2 px-2.5 text-sm text-fg focus-visible:outline-2 focus-visible:outline-sound'

function nameOf(slot: Slot): string {
  if (slot.source === 'current') return 'Current design'
  if (slot.source === 'frozen') return 'Frozen design'
  return PRESETS.find((p) => p.id === slot.source)!.name
}

function designOf(slot: Slot, current: Design): Design {
  if (slot.source === 'current') return current
  if (slot.source === 'frozen') return slot.frozen ?? current
  return PRESETS.find((p) => p.id === slot.source)!.design
}

function SlotCard({ which, slot, design }: { which: 'a' | 'b'; slot: Slot; design: Design }) {
  const current = useDesign((s) => s.design)
  const replace = useDesign((s) => s.replace)
  const setSlot = useCompare((s) => s.setSlot)
  const colour = which === 'a' ? 'bg-series-1' : 'bg-series-2'
  return (
    <section className="min-w-0 rounded-panel border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={clsx('inline-block size-3 rounded-sm', colour)} aria-hidden />
        <span className="font-mono text-[11px] tracking-wider text-faint uppercase">Design {which.toUpperCase()}</span>
        <select
          aria-label={`Design ${which.toUpperCase()}`}
          value={slot.source}
          onChange={(e) => setSlot(which, { ...slot, source: e.target.value as Source })}
          className={clsx(selectCls, 'ml-auto')}
        >
          <option value="current">Current design (live)</option>
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {slot.frozen && <option value="frozen">Frozen design</option>}
        </select>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted">{describeDesign(design)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={() => setSlot(which, { source: 'frozen', frozen: current })}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-fg transition-colors hover:border-faint"
        >
          <Snowflake className="size-3.5" aria-hidden /> Freeze the current design here
        </button>
        {slot.source !== 'current' && (
          <button
            onClick={() => replace(design)}
            className="inline-flex min-h-9 items-center rounded-lg px-3 text-xs text-muted transition-colors hover:text-fg"
          >
            Load into the Lab
          </button>
        )}
      </div>
    </section>
  )
}

// ── verdict table ────────────────────────────────────────────────────────

interface Metric {
  label: string
  unit: string
  digits: number
  get: (e: Evaluation) => number
  /** Lower is better (errors), higher is better (SNR) or neither. */
  better: 'lower' | 'higher' | 'none'
}

const METRICS: Metric[] = [
  { label: 'FiO₂ error, RSS', unit: 'pp', digits: 2, get: (e) => e.budget.totalPp, better: 'lower' },
  { label: 'FiO₂ worst case', unit: 'pp', digits: 2, get: (e) => e.budget.worstPp, better: 'lower' },
  { label: 'Random part (1σ)', unit: 'pp', digits: 2, get: (e) => e.budget.randomPp, better: 'lower' },
  { label: 'Bias part', unit: 'pp', digits: 2, get: (e) => Math.abs(e.budget.biasPp), better: 'lower' },
  { label: 'Flow error', unit: 'L/min', digits: 2, get: (e) => e.flow.errorLpm, better: 'lower' },
  { label: 'Received SNR', unit: 'dB', digits: 1, get: (e) => e.ctx.snrDb, better: 'higher' },
  { label: 'Timing σ per reading', unit: 'ns', digits: 2, get: (e) => e.ctx.sigmaTRead * 1e9, better: 'lower' },
  { label: 'Thermistor τ at this flow', unit: 's', digits: 2, get: (e) => e.ctx.tau, better: 'lower' },
]

function Delta({ a, b, m }: { a: number; b: number; m: Metric }) {
  const d = b - a
  const rel = Math.abs(a) > 1e-9 ? d / Math.abs(a) : 0
  if (Math.abs(rel) < 0.01 || m.better === 'none')
    return (
      <span className="inline-flex items-center gap-1 text-faint">
        <Equal className="size-3.5" aria-hidden /> same
      </span>
    )
  const good = m.better === 'lower' ? d < 0 : d > 0
  const Icon = d < 0 ? ArrowDownRight : ArrowUpRight
  return (
    <span className={clsx('inline-flex items-center gap-1', good ? 'text-flow' : 'text-alarm')}>
      <Icon className="size-3.5" aria-hidden />
      {signed(d, m.digits)} {m.unit} · {good ? 'better' : 'worse'}
    </span>
  )
}

function VerdictTable({ evA, evB, nameA, nameB }: { evA: Evaluation; evB: Evaluation; nameA: string; nameB: string }) {
  const pass = (ok: boolean) =>
    ok ? (
      <span className="inline-flex items-center gap-1 text-flow">
        <CircleCheck className="size-3.5" aria-hidden /> meets
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-alarm">
        <CircleX className="size-3.5" aria-hidden /> misses
      </span>
    )
  return (
    <section className="overflow-x-auto rounded-panel border border-line bg-panel p-4">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-faint">
            <th className="py-2 pr-3 font-normal">Result</th>
            <th className="py-2 pr-3 text-right font-normal">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-sm bg-series-1" aria-hidden /> {nameA}
              </span>
            </th>
            <th className="py-2 pr-3 text-right font-normal">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-sm bg-series-2" aria-hidden /> {nameB}
              </span>
            </th>
            <th className="py-2 font-normal">B against A</th>
          </tr>
        </thead>
        <tbody>
          {METRICS.map((m) => (
            <tr key={m.label} className="border-b border-line/60">
              <td className="py-2 pr-3 text-fg">{m.label}</td>
              <td className="py-2 pr-3 text-right font-mono whitespace-nowrap tabular text-fg">
                {fmt(m.get(evA), m.digits)} <span className="text-xs text-faint">{m.unit}</span>
              </td>
              <td className="py-2 pr-3 text-right font-mono whitespace-nowrap tabular text-fg">
                {fmt(m.get(evB), m.digits)} <span className="text-xs text-faint">{m.unit}</span>
              </td>
              <td className="py-2 text-xs whitespace-nowrap">
                <Delta a={m.get(evA)} b={m.get(evB)} m={m} />
              </td>
            </tr>
          ))}
          {(['prototype', 'clinical'] as const).map((tier) => (
            <tr key={tier} className="border-b border-line/60 last:border-0">
              <td className="py-2 pr-3 text-fg capitalize">
                {tier} target ±{TIER_PP[tier]} pp
              </td>
              <td className="py-2 pr-3 text-right text-xs">{pass(evA.pass[tier])}</td>
              <td className="py-2 pr-3 text-right text-xs">{pass(evB.pass[tier])}</td>
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

// ── what differs ─────────────────────────────────────────────────────────

const FLAGS: { key: keyof Design; label: string }[] = [
  { key: 'timing', label: 'Timing method' },
  { key: 'source', label: 'Oxygen source' },
  { key: 'lagComp', label: 'Lag compensation' },
  { key: 'lengthComp', label: 'Length compensation' },
  { key: 'humidityComp', label: 'Humidity compensation' },
  { key: 'argonAware', label: 'Argon-aware inversion' },
  { key: 'profileComp', label: 'k(Re) flow correction' },
]

function Differences({ a, b }: { a: Design; b: Design }) {
  const rows = useMemo(() => {
    const out: { label: string; a: string; b: string }[] = []
    for (const p of PARAMS) {
      if (Math.abs(a[p.key] - b[p.key]) < 1e-12) continue
      const s = p.scale ?? 1
      const dec = p.step * s >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(p.step * s)))
      out.push({ label: p.label, a: `${fmt(a[p.key] * s, dec)} ${p.unit}`, b: `${fmt(b[p.key] * s, dec)} ${p.unit}` })
    }
    for (const f of FLAGS) {
      if (a[f.key] === b[f.key]) continue
      const show = (v: Design[keyof Design]) => (typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v))
      out.push({ label: f.label, a: show(a[f.key]), b: show(b[f.key]) })
    }
    const extra = [
      { key: 'dissStillMWperK' as const, label: 'Thermistor dissipation (still air)', unit: 'mW/K' },
      { key: 'timerMHz' as const, label: 'Timer clock', unit: 'MHz' },
      { key: 'tdcResPs' as const, label: 'TDC resolution', unit: 'ps' },
    ]
    for (const x of extra) {
      if (a[x.key] !== b[x.key]) out.push({ label: x.label, a: `${a[x.key]} ${x.unit}`, b: `${b[x.key]} ${x.unit}` })
    }
    return out
  }, [a, b])
  return (
    <section className="rounded-panel border border-line bg-panel p-4">
      <h2 className="font-display text-lg font-semibold tracking-tight">What is different</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">The two designs are identical.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-sm">
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-b border-line/60 last:border-0">
                  <td className="py-1.5 pr-3 text-muted">{r.label}</td>
                  <td className="py-1.5 pr-3 text-right font-mono tabular text-series-1">{r.a}</td>
                  <td className="py-1.5 text-right font-mono tabular text-series-2">{r.b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// ── small multiples: error against the operating point ──────────────────

const OPS = [
  { key: 'fio2' as const, label: 'FiO₂', unit: '%', scale: 100, xs: linspace(0.21, 1, 32) },
  { key: 'flowLpm' as const, label: 'flow', unit: 'L/min', scale: 1, xs: linspace(1, 120, 32) },
  { key: 'tempC' as const, label: 'gas temperature', unit: '°C', scale: 1, xs: linspace(15, 42, 28) },
]

function OperatingFigure({ a, b, nameA, nameB }: { a: Design; b: Design; nameA: string; nameB: string }) {
  const { data, busy } = useAsyncJob(
    () => Promise.all(OPS.flatMap((o) => [compute().sweep1D(a, o.key, o.xs), compute().sweep1D(b, o.key, o.xs)])),
    [a, b],
    200,
  )
  const builders = useMemo(
    () =>
      OPS.map((o, i) => (t: Tokens) => {
        if (!data) return {}
        const ra = data[2 * i] as SweepRow[]
        const rb = data[2 * i + 1] as SweepRow[]
        const yMax = Math.max(TIER_PP.prototype * 1.15, ...ra.map((r) => r.values.totalPp), ...rb.map((r) => r.values.totalPp))
        const line = (rows: SweepRow[], name: string, color: string) => ({
          name,
          type: 'line',
          symbol: 'none',
          data: rows.map((r) => [r.x * o.scale, r.values.totalPp]),
          lineStyle: { color, width: 2 },
        })
        return {
          grid: { left: 44, right: 12, top: 16, bottom: 42 },
          tooltip: { trigger: 'axis', ...tooltipStyle(t), valueFormatter: (v: number) => `${fmt(v, 2)} pp` },
          xAxis: {
            type: 'value',
            min: o.xs[0] * o.scale,
            max: o.xs.at(-1)! * o.scale,
            ...axisStyle(t, `${o.label} (${o.unit})`),
            axisLabel: { ...axisStyle(t).axisLabel, formatter: (v: number) => fmt(v, 0) },
          },
          yAxis: { type: 'value', min: 0, max: Math.ceil(yMax), ...axisStyle(t, 'FiO₂ error (pp)'), nameGap: 28 },
          series: [
            {
              ...line(ra, nameA, t.s1),
              markLine: {
                symbol: 'none',
                silent: true,
                lineStyle: { color: t.muted, type: 'dashed' as const, width: 1 },
                label: { color: t.muted, fontFamily: t.body, fontSize: 10, position: 'insideEndTop' as const },
                data: [
                  { yAxis: TIER_PP.clinical, label: { formatter: `±${TIER_PP.clinical}` } },
                  { yAxis: TIER_PP.prototype, label: { formatter: `±${TIER_PP.prototype}` } },
                ],
              },
            },
            line(rb, nameB, t.s2),
          ],
        }
      }),
    [data, nameA, nameB],
  )
  const csv = () => {
    if (!data) return ''
    const rows: (string | number)[][] = []
    OPS.forEach((o, i) => {
      const ra = data[2 * i] as SweepRow[]
      const rb = data[2 * i + 1] as SweepRow[]
      ra.forEach((r, j) =>
        rows.push([o.key, (r.x * o.scale).toFixed(3), r.values.totalPp.toFixed(4), rb[j].values.totalPp.toFixed(4)]),
      )
    })
    return toCsv(['variable', 'x', `${nameA}_pp`, `${nameB}_pp`], rows)
  }
  return (
    <FigureCard
      title="Error across the operating range"
      filename="compare_operating_range"
      csv={csv}
      busy={busy}
      caption={`Total FiO₂ error (RSS) for two designs as one operating condition varies and everything else is held at each design's own setting: FiO₂ 21–100 %, flow 1–120 L/min, gas temperature 15–42 °C. Blue: ${nameA}; amber: ${nameB}. Dashed: ±${TIER_PP.clinical} and ±${TIER_PP.prototype} pp targets.`}
    >
      <div className="grid gap-2 md:grid-cols-3">
        {builders.map((b, i) => (
          <EChart key={OPS[i].key} build={b} height={240} ariaLabel={`Error against ${OPS[i].label} for both designs`} />
        ))}
      </div>
    </FigureCard>
  )
}

function SourcesFigure({ evA, evB, nameA, nameB }: { evA: Evaluation; evB: Evaluation; nameA: string; nameB: string }) {
  const rows = useMemo(() => compareRows(evA, evB), [evA, evB])
  const build = useCallback((t: Tokens) => compareOption(t, rows, evA, evB, nameA, nameB), [rows, evA, evB, nameA, nameB])
  const csv = () =>
    toCsv(
      ['source', `${nameA}_pp`, `${nameB}_pp`],
      [
        ...rows.map((r) => [r.label, r.a.toFixed(4), r.b.toFixed(4)]),
        ['Total (RSS)', evA.budget.totalPp.toFixed(4), evB.budget.totalPp.toFixed(4)],
      ],
    )
  return (
    <FigureCard
      title="Error sources, side by side"
      filename="compare_sources"
      csv={csv}
      caption={`Size of each error source for the two designs, largest first, with the RSS total. Blue: ${nameA} (${describeDesign(evA.ctx.d)}). Amber: ${nameB} (${describeDesign(evB.ctx.d)}).`}
    >
      <EChart build={build} height={Math.max(300, (rows.length + 1) * 36 + 80)} ariaLabel="Error sources of both designs" />
    </FigureCard>
  )
}

// ── gas source: cylinder vs concentrator ─────────────────────────────────

function ArgonFigure() {
  const base = useDesign((s) => s.design)
  const xs = useMemo(() => linspace(0.21, 0.93, 37), [])
  const series = useMemo(() => {
    const err = (d: Design, x: number) => {
      const dd = { ...d, fio2: x }
      return (readFio2(context(dd), { argon: true }) - x) * 100
    }
    return {
      pure: xs.map((x) => err({ ...base, source: 'pure' }, x)),
      naive: xs.map((x) => err({ ...base, source: 'concentrator', argonAware: false }, x)),
      aware: xs.map((x) => err({ ...base, source: 'concentrator', argonAware: true }, x)),
    }
  }, [base, xs])
  const build = useCallback(
    (t: Tokens) => {
      const line = (name: string, ys: number[], color: string, dashed = false, labelled = true) => ({
        name,
        type: 'line',
        symbol: 'none',
        data: xs.map((x, i) => [x * 100, ys[i]]),
        lineStyle: { color, width: 2, type: dashed ? ('dashed' as const) : ('solid' as const) },
        endLabel: { show: labelled, color: t.muted, fontFamily: t.body, fontSize: 11, formatter: name },
      })
      return {
        grid: { left: 56, right: 250, top: 20, bottom: 44 },
        tooltip: { trigger: 'axis', ...tooltipStyle(t), valueFormatter: (v: number) => `${signed(v, 2)} pp` },
        xAxis: { type: 'value', min: 21, max: 93, ...axisStyle(t, 'true FiO₂ (%)') },
        yAxis: { type: 'value', ...axisStyle(t, 'reading error from argon (pp)'), nameGap: 40 },
        series: [
          line('cylinder O₂', series.pure, t.faint, true, false),
          line('concentrator, firmware assumes pure O₂', series.naive, t.s2),
          line('concentrator, argon-aware (and cylinder O₂, dashed)', series.aware, t.s1),
        ],
      }
    },
    [series, xs],
  )
  const worst = series.naive.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0)
  const csv = () =>
    toCsv(
      ['fio2_true_pct', 'cylinder_pp', 'concentrator_naive_pp', 'concentrator_aware_pp'],
      xs.map((x, i) => [(x * 100).toFixed(2), series.pure[i].toFixed(4), series.naive[i].toFixed(4), series.aware[i].toFixed(4)]),
    )
  return (
    <FigureCard
      title="Same sensor, two oxygen sources"
      filename="argon_bias"
      csv={csv}
      caption={`Reading error caused by argon alone. Concentrator oxygen is about 93 % O₂ with 4.5 % argon. Argon (M = 39.95 g/mol) is heavier than O₂, so sound slows more than the oxygen alone explains, and a firmware that assumes pure O₂ reads high; the worst case here is ${signed(worst, 1)} pp. An argon-aware inversion that knows the source removes it. All other error sources off; ${fmt(base.tempC, 0)} °C, dry gas.`}
    >
      <EChart build={build} height={300} ariaLabel="Argon bias for concentrator oxygen" />
    </FigureCard>
  )
}

// ── page ─────────────────────────────────────────────────────────────────

export default function Compare() {
  const current = useDesign((s) => s.design)
  const slotA = useCompare((s) => s.a)
  const slotB = useCompare((s) => s.b)
  const a = designOf(slotA, current)
  const b = designOf(slotB, current)
  const evA = useMemo(() => evaluate(a), [a])
  const evB = useMemo(() => evaluate(b), [b])
  const [nameA, nameB] = [nameOf(slotA), nameOf(slotB)]
  const labelA = nameA === nameB ? `${nameA} (A)` : nameA
  const labelB = nameA === nameB ? `${nameB} (B)` : nameB

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-5">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Compare</h1>
        <p className="mt-1 max-w-prose text-muted">
          Two designs side by side. Pick a preset, follow the live design from the Lab, or freeze the current design to keep it
          while you change the Lab.
        </p>
      </header>
      <div className="grid gap-4 [&>*]:min-w-0">
        <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <SlotCard which="a" slot={slotA} design={a} />
          <SlotCard which="b" slot={slotB} design={b} />
        </div>
        <VerdictTable evA={evA} evB={evB} nameA={labelA} nameB={labelB} />
        <Differences a={a} b={b} />
        <OperatingFigure a={a} b={b} nameA={labelA} nameB={labelB} />
        <SourcesFigure evA={evA} evB={evB} nameA={labelA} nameB={labelB} />
        <ArgonFigure />
      </div>
    </div>
  )
}
