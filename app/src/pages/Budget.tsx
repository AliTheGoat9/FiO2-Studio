import { useCallback, useMemo, useState } from 'react'
import { clsx } from 'clsx'
import { CircleCheck, CircleX } from 'lucide-react'
import { axisStyle, EChart, tooltipStyle, type Tokens } from '../components/charts/EChart'
import { FigureCard } from '../components/FigureCard'
import { PRESETS, type Preset } from '../data/presets'
import { compute, useAsyncJob } from '../lib/compute'
import { describeDesign, toCsv } from '../lib/describe'
import { fmt, signed } from '../lib/format'
import { correctedFactors, rssWaterfall, type WaterfallStep } from '../physics/budgetView'
import { evaluate, TIER_PP, type Evaluation, type Tier } from '../physics/sensor'
import type { Design } from '../physics/types'
import { M2 } from '../data/presets'
import { useDesign } from '../state/design'
import { useEvaluation } from '../state/useEvaluation'

const TIERS: { id: Tier; label: string }[] = [
  { id: 'prototype', label: 'Prototype' },
  { id: 'clinical', label: 'Clinical' },
]

const selectCls =
  'min-h-9 rounded-lg border border-line bg-panel-2 px-2.5 text-sm text-fg focus-visible:outline-2 focus-visible:outline-sound'

/** Vertical dashed lines at ±2 and ±5 pp, shared by every chart here. */
function tierLines(t: Tokens) {
  return {
    symbol: 'none',
    silent: true,
    lineStyle: { color: t.muted, type: 'dashed' as const, width: 1 },
    // The category axes here are inverted, so the line's start is the top.
    label: { color: t.muted, fontFamily: t.body, fontSize: 11, position: 'start' as const, rotate: 0, distance: 6 },
    data: [
      { xAxis: TIER_PP.clinical, label: { formatter: `clinical ${TIER_PP.clinical} pp` } },
      { xAxis: TIER_PP.prototype, label: { formatter: `prototype ${TIER_PP.prototype} pp` } },
    ],
  }
}

const ppText = (s: { kind: 'random' | 'bias'; pp: number }) =>
  Math.abs(s.pp) < 0.005 ? '<0.01' : s.kind === 'random' ? `±${fmt(Math.abs(s.pp), 2)}` : signed(s.pp, 2)

function Swatch({ className }: { className: string }) {
  return <span className={clsx('inline-block size-2.5 rounded-sm', className)} aria-hidden />
}

// ── verdict strip ────────────────────────────────────────────────────────

function Verdict({ ev, name }: { ev: Evaluation; name: string }) {
  const b = ev.budget
  return (
    <section data-tour="verdict" className="grid gap-3 rounded-panel border border-line bg-panel p-4 sm:grid-cols-[1.3fr_1fr_1fr_1fr]">
      <div>
        <p className="font-mono text-[11px] tracking-wider text-faint uppercase">{name}</p>
        <p className="mt-1 font-display text-4xl font-semibold tabular text-fg">
          ±{fmt(b.totalPp, 2)} <span className="text-lg font-normal text-muted">pp FiO₂</span>
        </p>
        <p className="text-xs text-muted">total error, root sum of squares (the Milestone 2 method)</p>
      </div>
      <div>
        <p className="text-xs text-muted">Worst case, |Σ bias| + 2σ</p>
        <p className="mt-1 font-mono text-xl tabular text-fg">±{fmt(b.worstPp, 2)} pp</p>
        <p className="text-xs text-faint">
          bias {signed(b.biasPp, 2)} · random ±{fmt(b.randomPp, 2)}
        </p>
      </div>
      {TIERS.map((t) => {
        const ok = ev.pass[t.id]
        const margin = TIER_PP[t.id] - b.totalPp
        return (
          <div
            key={t.id}
            className={clsx('rounded-xl border p-3', ok ? 'border-flow/40 bg-flow/5' : 'border-alarm/50 bg-alarm/5')}
          >
            <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
              {ok ? (
                <CircleCheck className="size-4 text-flow" aria-hidden />
              ) : (
                <CircleX className="size-4 text-alarm" aria-hidden />
              )}
              {t.label} ±{TIER_PP[t.id]} pp
            </p>
            <p className={clsx('mt-1 text-xs', ok ? 'text-muted' : 'text-alarm')}>
              {ok ? `Meets it with ${fmt(margin, 2)} pp to spare` : `Misses by ${fmt(-margin, 2)} pp`}
            </p>
          </div>
        )
      })}
    </section>
  )
}

// ── waterfall ────────────────────────────────────────────────────────────

function Waterfall({ ev, design }: { ev: Evaluation; design: Design }) {
  const steps = useMemo(() => rssWaterfall(ev.budget), [ev])
  const b = ev.budget

  const build = useCallback(
    (t: Tokens) => {
      const cats = [...steps.map((s) => s.label), 'Total (RSS)', 'Worst case']
      const colourOf = (s: WaterfallStep) => (s.kind === 'random' ? t.s1 : t.s2)
      const xMax = Math.max(TIER_PP.prototype * 1.12, b.worstPp * 1.15)
      return {
        grid: { left: 200, right: 64, top: 30, bottom: 44 },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          ...tooltipStyle(t),
          formatter: (ps: { dataIndex: number }[]) => {
            const i = ps[0].dataIndex
            if (i >= steps.length) {
              return i === steps.length
                ? `<b>Total (RSS)</b><br/>±${fmt(b.totalPp, 3)} pp`
                : `<b>Worst case</b><br/>|Σ bias| ${fmt(Math.abs(b.biasPp), 3)} + 2σ ${fmt(2 * b.randomPp, 3)} = ${fmt(b.worstPp, 3)} pp`
            }
            const s = steps[i]
            return `<b>${s.label}</b> · ${s.kind}<br/>own error ${ppText(s)} pp<br/>running total ${fmt(s.from, 3)} → ${fmt(s.to, 3)} pp<br/>${fmt(s.share * 100, 1)} % of the variance<br/><span style="opacity:.75">${s.note}</span>`
          },
        },
        xAxis: {
          type: 'value',
          min: 0,
          max: xMax,
          ...axisStyle(t, 'FiO₂ error (pp)'),
          axisLabel: { ...axisStyle(t).axisLabel, showMaxLabel: false },
        },
        yAxis: {
          type: 'category',
          inverse: true,
          data: cats,
          axisLine: { lineStyle: { color: t.line } },
          axisTick: { show: false },
          axisLabel: {
            color: t.muted,
            fontFamily: t.body,
            fontSize: 12,
            formatter: (v: string) => (v === 'Total (RSS)' || v === 'Worst case' ? `{b|${v}}` : v),
            rich: { b: { color: t.fg, fontWeight: 600, fontFamily: t.body, fontSize: 12 } },
          },
        },
        series: [
          {
            name: 'base',
            type: 'bar',
            stack: 'w',
            silent: true,
            itemStyle: { color: 'transparent' },
            data: [...steps.map((s) => s.from), 0, 0],
          },
          {
            name: 'step',
            type: 'bar',
            stack: 'w',
            barWidth: 16,
            barMinHeight: 2,
            data: [
              ...steps.map((s) => ({ value: s.to - s.from, itemStyle: { color: colourOf(s), borderRadius: 3 } })),
              { value: b.totalPp, itemStyle: { color: t.fg, borderRadius: 3 } },
              { value: b.worstPp, itemStyle: { color: t.faint, borderRadius: 3 } },
            ],
            label: {
              show: true,
              position: 'right',
              distance: 6,
              color: t.muted,
              fontFamily: t.mono,
              fontSize: 10,
              formatter: (p: { dataIndex: number }) =>
                p.dataIndex < steps.length
                  ? `${ppText(steps[p.dataIndex])} pp`
                  : `${fmt(p.dataIndex === steps.length ? b.totalPp : b.worstPp, 2)} pp`,
            },
            markLine: tierLines(t),
          },
        ],
      }
    },
    [steps, b],
  )

  const csv = () =>
    toCsv(
      ['source', 'kind', 'own_error_pp', 'running_total_from_pp', 'running_total_to_pp', 'variance_share', 'note'],
      [
        ...steps.map((s) => [s.label, s.kind, s.pp.toFixed(4), s.from.toFixed(4), s.to.toFixed(4), s.share.toFixed(4), s.note]),
        ['Total (RSS)', '', b.totalPp.toFixed(4), '', '', '1', ''],
        ['Worst case |Σbias|+2σ', '', b.worstPp.toFixed(4), '', '', '', ''],
      ],
    )

  const top = steps[0]
  return (
    <FigureCard
      title="Where the FiO₂ error comes from"
      filename="error_budget_waterfall"
      csv={csv}
      caption={`Error budget waterfall. Sources are added largest first as a root sum of squares; each bar is how much that source raises the running total. Blue: random (1σ); amber: bias. Dashed lines: clinical ±${TIER_PP.clinical} pp and prototype ±${TIER_PP.prototype} pp targets. Design: ${describeDesign(design)}.`}
      controls={
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <Swatch className="bg-series-1" /> random (1σ)
          </span>
          <span className="flex items-center gap-1.5">
            <Swatch className="bg-series-2" /> bias
          </span>
          {top && (
            <span className="text-faint">
              Largest: <span className="text-fg">{top.label}</span>, {fmt(top.share * 100, 0)} % of the variance
            </span>
          )}
        </p>
      }
    >
      <EChart build={build} height={Math.max(300, (steps.length + 2) * 34 + 80)} ariaLabel="Error budget waterfall" />
    </FigureCard>
  )
}

// ── comparison ───────────────────────────────────────────────────────────

type Choice = 'current' | Preset['id']
const CHOICE_LABEL = (c: Choice) => (c === 'current' ? 'Current design' : PRESETS.find((p) => p.id === c)!.name)

function ChoicePicker({ value, onChange, label }: { value: Choice; onChange: (c: Choice) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as Choice)} className={selectCls}>
        <option value="current">Current design</option>
        {PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function Comparison({ design }: { design: Design }) {
  const presetId = useDesign((s) => s.presetId)
  const [a, setA] = useState<Choice>('m2')
  const [bChoice, setB] = useState<Choice>('clinical')
  const designOf = useCallback((c: Choice) => (c === 'current' ? design : PRESETS.find((p) => p.id === c)!.design), [design])
  const evA = useMemo(() => evaluate(designOf(a)), [designOf, a])
  const evB = useMemo(() => evaluate(designOf(bChoice)), [designOf, bChoice])

  const rows = useMemo(() => {
    const ids = new Map<string, string>()
    for (const c of [...evA.budget.contributions, ...evB.budget.contributions]) {
      // Humidity and argon change label when compensated; group by id.
      if (!ids.has(c.id)) ids.set(c.id, c.label.replace(/ \((compensated|uncorrected)\)$/, '').replace(' in concentrator O₂', ''))
    }
    const get = (ev: Evaluation, id: string) => Math.abs(ev.budget.contributions.find((c) => c.id === id)?.pp ?? 0)
    const list = [...ids].map(([id, label]) => ({ id, label, a: get(evA, id), b: get(evB, id) }))
    list.sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b))
    return list
  }, [evA, evB])

  const build = useCallback(
    (t: Tokens) => {
      const cats = [...rows.map((r) => r.label), 'Total (RSS)']
      const xMax = Math.max(TIER_PP.prototype * 1.12, evA.budget.totalPp * 1.15, evB.budget.totalPp * 1.15)
      const label = {
        show: true,
        position: 'right' as const,
        distance: 4,
        color: t.faint,
        fontFamily: t.mono,
        fontSize: 9,
        formatter: (p: { value: number }) => (p.value >= 0.005 ? fmt(p.value, 2) : ''),
      }
      return {
        grid: { left: 200, right: 56, top: 30, bottom: 44 },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          ...tooltipStyle(t),
          valueFormatter: (v: number) => `${fmt(v, 3)} pp`,
        },
        xAxis: {
          type: 'value',
          min: 0,
          max: xMax,
          ...axisStyle(t, 'FiO₂ error, magnitude (pp)'),
          axisLabel: { ...axisStyle(t).axisLabel, showMaxLabel: false },
        },
        yAxis: {
          type: 'category',
          inverse: true,
          data: cats,
          axisLine: { lineStyle: { color: t.line } },
          axisTick: { show: false },
          axisLabel: {
            color: t.muted,
            fontFamily: t.body,
            fontSize: 12,
            formatter: (v: string) => (v === 'Total (RSS)' ? `{b|${v}}` : v),
            rich: { b: { color: t.fg, fontWeight: 600, fontFamily: t.body, fontSize: 12 } },
          },
        },
        series: [
          {
            name: CHOICE_LABEL(a),
            type: 'bar',
            barWidth: 9,
            barGap: '25%',
            data: [...rows.map((r) => r.a), evA.budget.totalPp],
            itemStyle: { color: t.s1, borderRadius: 2 },
            label,
            markLine: tierLines(t),
          },
          {
            name: CHOICE_LABEL(bChoice),
            type: 'bar',
            barWidth: 9,
            data: [...rows.map((r) => r.b), evB.budget.totalPp],
            itemStyle: { color: t.s2, borderRadius: 2 },
            label,
          },
        ],
      }
    },
    [rows, evA, evB, a, bChoice],
  )

  const csv = () =>
    toCsv(
      ['source', `${CHOICE_LABEL(a)}_pp`, `${CHOICE_LABEL(bChoice)}_pp`],
      [
        ...rows.map((r) => [r.label, r.a.toFixed(4), r.b.toFixed(4)]),
        ['Total (RSS)', evA.budget.totalPp.toFixed(4), evB.budget.totalPp.toFixed(4)],
      ],
    )

  const describeChoice = (c: Choice) =>
    c === 'current' && !presetId ? `current design (${describeDesign(design)})` : CHOICE_LABEL(c)
  return (
    <FigureCard
      title={`${CHOICE_LABEL(a)} vs ${CHOICE_LABEL(bChoice).toLowerCase()}`}
      filename={`error_budget_${a}_vs_${bChoice}`}
      csv={csv}
      caption={`Size of each error source for two designs, largest first, with the RSS total. Blue: ${describeChoice(a)}; amber: ${describeChoice(bChoice)}. Dashed lines: clinical ±${TIER_PP.clinical} pp and prototype ±${TIER_PP.prototype} pp targets. Both at FiO₂ ${fmt(design.fio2 * 100, 0)} % unless a preset sets otherwise.`}
      controls={
        <>
          <span className="flex items-center gap-1.5">
            <Swatch className="bg-series-1" />
            <ChoicePicker label="" value={a} onChange={setA} />
          </span>
          <span className="text-xs text-faint">vs</span>
          <span className="flex items-center gap-1.5">
            <Swatch className="bg-series-2" />
            <ChoicePicker label="" value={bChoice} onChange={setB} />
          </span>
        </>
      }
    >
      <EChart
        build={build}
        height={Math.max(300, (rows.length + 1) * 36 + 80)}
        ariaLabel="Error budget comparison of two designs"
      />
    </FigureCard>
  )
}

// ── Monte Carlo check ────────────────────────────────────────────────────

function MonteCarlo({ design }: { design: Design }) {
  const { data: mc, busy } = useAsyncJob(() => compute().mcSummary(design, 20000), [design], 250)

  const build = useCallback(
    (t: Tokens) => {
      if (!mc) return {}
      const pct = mc.counts.map((c) => (c / mc.n) * 100)
      const data = mc.centres.map((x, i) => [x, pct[i]])
      return {
        grid: { left: 56, right: 24, top: 30, bottom: 44 },
        tooltip: {
          trigger: 'axis',
          ...tooltipStyle(t),
          formatter: (ps: { data: [number, number] }[]) =>
            `error ${signed(ps[0].data[0], 2)} pp<br/><b>${fmt(ps[0].data[1], 2)} %</b> of readings`,
        },
        xAxis: {
          type: 'value',
          min: mc.centres[0],
          max: mc.centres.at(-1),
          ...axisStyle(t, 'reading error (pp FiO₂)'),
          axisLabel: { ...axisStyle(t).axisLabel, formatter: (v: number) => fmt(v, 0), showMinLabel: false, showMaxLabel: false },
        },
        yAxis: { type: 'value', ...axisStyle(t, 'share of readings (%)'), nameGap: 40 },
        series: [
          {
            name: 'readings',
            type: 'line',
            step: 'middle',
            symbol: 'none',
            data,
            lineStyle: { color: t.s1, width: 2 },
            areaStyle: { color: t.s1, opacity: 0.18 },
            markLine: {
              symbol: 'none',
              silent: true,
              lineStyle: { color: t.muted, type: 'dashed' as const, width: 1 },
              label: { color: t.muted, fontFamily: t.body, fontSize: 11, position: 'end' as const, rotate: 0 },
              data: [
                { xAxis: -TIER_PP.prototype, label: { formatter: `−${TIER_PP.prototype}` } },
                { xAxis: -TIER_PP.clinical, label: { formatter: `−${TIER_PP.clinical}` } },
                { xAxis: TIER_PP.clinical, label: { formatter: `+${TIER_PP.clinical}` } },
                { xAxis: TIER_PP.prototype, label: { formatter: `+${TIER_PP.prototype}` } },
              ],
            },
          },
        ],
      }
    },
    [mc],
  )

  const csv = () =>
    mc
      ? toCsv(
          ['error_pp', 'share_pct'],
          mc.centres.map((x, i) => [x.toFixed(4), ((mc.counts[i] / mc.n) * 100).toFixed(4)]),
        )
      : ''

  const stat = (label: string, value: string) => (
    <div>
      <p className="text-[11px] text-faint">{label}</p>
      <p className="font-mono text-sm tabular text-fg">{value}</p>
    </div>
  )
  return (
    <FigureCard
      title="Monte Carlo check: 20 000 simulated readings"
      filename="error_budget_monte_carlo"
      csv={csv}
      busy={busy}
      caption={`Every error source switched on at once, random terms drawn from their 1σ, biases fixed. Histogram of reading error; dashed lines at ±${TIER_PP.clinical} and ±${TIER_PP.prototype} pp. The spread should match the analytic budget above. Design: ${describeDesign(design)}.`}
    >
      {mc && (
        <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {stat('mean (bias)', `${signed(mc.meanPp, 2)} pp`)}
          {stat('spread (1σ)', `${fmt(mc.stdPp, 2)} pp`)}
          {stat('√(mean² + σ²) vs analytic RSS', `${fmt(Math.hypot(mc.meanPp, mc.stdPp), 2)} vs ${fmt(mc.analyticPp, 2)}`)}
          {stat(`within ±${TIER_PP.clinical} pp`, `${fmt(mc.within.clinical * 100, 1)} %`)}
          {stat(`within ±${TIER_PP.prototype} pp`, `${fmt(mc.within.prototype * 100, 1)} %`)}
        </div>
      )}
      <EChart build={build} height={280} ariaLabel="Histogram of simulated reading errors" />
    </FigureCard>
  )
}

// ── tables ───────────────────────────────────────────────────────────────

function SourceTable({ ev, design }: { ev: Evaluation; design: Design }) {
  const steps = useMemo(() => rssWaterfall(ev.budget), [ev])
  const csv = () =>
    toCsv(
      ['source', 'kind', 'error_pp', 'variance_share', 'note'],
      steps.map((s) => [s.label, s.kind, s.pp.toFixed(4), s.share.toFixed(4), s.note]),
    )
  return (
    <FigureCard
      title="Error sources, with the numbers behind them"
      filename="error_budget_table"
      csv={csv}
      caption={`Each source switched on alone through the full measurement chain. Random terms are 1σ; bias terms are signed (+ reads high). Design: ${describeDesign(design)}.`}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-faint">
              <th className="py-2 pr-3 font-normal">Source</th>
              <th className="py-2 pr-3 font-normal">Type</th>
              <th className="py-2 pr-3 text-right font-normal whitespace-nowrap">Error (pp)</th>
              <th className="py-2 pr-3 text-right font-normal whitespace-nowrap">Share</th>
              <th className="py-2 font-normal">Where it comes from</th>
            </tr>
          </thead>
          <tbody>
            {steps.map((s) => (
              <tr key={s.id} className="border-b border-line/60 align-top">
                <td className="py-2 pr-3 text-fg">{s.label}</td>
                <td className="py-2 pr-3 text-muted">
                  <span className="flex items-center gap-1.5">
                    <Swatch className={s.kind === 'random' ? 'bg-series-1' : 'bg-series-2'} /> {s.kind}
                  </span>
                </td>
                <td className="py-2 pr-3 text-right font-mono whitespace-nowrap tabular text-fg">{ppText(s)}</td>
                <td className="py-2 pr-3 text-right font-mono whitespace-nowrap tabular text-muted">{fmt(s.share * 100, 1)} %</td>
                <td className="py-2 text-xs text-muted">{s.note}</td>
              </tr>
            ))}
            <tr className="font-medium">
              <td className="py-2 pr-3 text-fg">Total (RSS)</td>
              <td />
              <td className="py-2 pr-3 text-right font-mono whitespace-nowrap tabular text-fg">±{fmt(ev.budget.totalPp, 2)}</td>
              <td className="py-2 pr-3 text-right font-mono whitespace-nowrap tabular text-muted">100 %</td>
              <td className="py-2 text-xs text-muted">worst case |Σ bias| + 2σ = ±{fmt(ev.budget.worstPp, 2)} pp</td>
            </tr>
          </tbody>
        </table>
      </div>
    </FigureCard>
  )
}

function FactorsTable() {
  const rows = useMemo(() => correctedFactors(M2), [])
  const csv = () =>
    toCsv(
      ['quantity', 'milestone_2', 'model', 'why'],
      rows.map((r) => [r.quantity, r.m2, r.model, r.why]),
    )
  return (
    <FigureCard
      title="Milestone 2 factors, corrected"
      filename="milestone2_corrections"
      csv={csv}
      caption="Factors used in the Milestone 2 error budget next to the values the full physics model gives. Sensitivities at FiO₂ 50 %, 20 °C, pure O₂. Thermistor τ for the MF52 epoxy bead at 30 L/min in the 22 mm bore."
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-faint">
              <th className="py-2 pr-3 font-normal">Quantity</th>
              <th className="py-2 pr-3 text-right font-normal whitespace-nowrap">Milestone 2</th>
              <th className="py-2 pr-3 text-right font-normal whitespace-nowrap">Model</th>
              <th className="py-2 font-normal">Why it changed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.quantity} className="border-b border-line/60 align-top">
                <td className="py-2 pr-3 text-fg">{r.quantity}</td>
                <td className="py-2 pr-3 text-right font-mono whitespace-nowrap tabular text-muted line-through decoration-faint">
                  {r.m2}
                </td>
                <td className="py-2 pr-3 text-right font-mono whitespace-nowrap tabular text-fg">{r.model}</td>
                <td className="py-2 text-xs text-muted">{r.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </FigureCard>
  )
}

// ── page ─────────────────────────────────────────────────────────────────

export default function Budget() {
  const design = useDesign((s) => s.design)
  const presetId = useDesign((s) => s.presetId)
  const applyPreset = useDesign((s) => s.applyPreset)
  const ev = useEvaluation()
  const name = presetId ? PRESETS.find((p) => p.id === presetId)!.name : 'Custom design'

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Error budget</h1>
          <p className="mt-1 max-w-prose text-muted">
            Every source of FiO₂ error, switched on one at a time through the full measurement chain, then added up. Change the
            design in the Lab and this page follows.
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
      <div className="grid gap-4 [&>*]:min-w-0">
        <Verdict ev={ev} name={name} />
        <Waterfall ev={ev} design={design} />
        <Comparison design={design} />
        <MonteCarlo design={design} />
        <SourceTable ev={ev} design={design} />
        <FactorsTable />
      </div>
    </div>
  )
}
