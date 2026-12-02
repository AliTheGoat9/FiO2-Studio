import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { clsx } from 'clsx'
import { ArrowRight, CircleCheck, CircleX, Globe, MapPin, TriangleAlert } from 'lucide-react'
import { axisStyle, EChart, tooltipStyle, type Tokens } from '../components/charts/EChart'
import { Segmented, Toggle } from '../components/controls'
import { FigureCard } from '../components/FigureCard'
import { FIXED_COST_EGP, PART_BY_ID, SLOTS, type Slot } from '../data/parts'
import { compute, useAsyncJob } from '../lib/compute'
import { describeDesign, toCsv } from '../lib/describe'
import { fmt, signed } from '../lib/format'
import { applyBuild, paretoFront, recommend, type Build, type BuildSummary, type Priority } from '../physics/parts'
import { TIER_PP } from '../physics/sensor'
import type { Design, TimingMethod } from '../physics/types'
import { encodeDesign, useDesign } from '../state/design'

/** The Milestone 2 prototype as parts. */
const M2_BUILD: Build = {
  transducer: 'manorshi40',
  driver: 'l298n',
  amp: 'tl072',
  mcu: 'f411',
  tdc: 'notdc',
  thermistor: 'mf52',
  tube: 'pla',
}

const TIMING_LABEL: Record<TimingMethod, string> = {
  threshold: 'threshold capture',
  tdc: 'TDC chip',
  xcorr: 'cross-correlation',
}

/** Hardware fields set by parts; captions describe only the operating point and firmware. */
const HARDWARE: (keyof Design)[] = ['freqKHz', 'q', 'snrRefDb', 'timing', 'tauStillS', 'tubeAlphaPerK']

const keyOf = (b: Build) => SLOTS.map(({ slot }) => b[slot]).join('|')
const sameBuild = (a: Build, b: Build) => keyOf(a) === keyOf(b)
const egp = (v: number) => `${fmt(v, 0)} EGP`

function Avail({ id }: { id: string }) {
  const p = PART_BY_ID[id]
  return p.availability === 'egypt' ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-flow/10 px-1.5 py-0.5 text-[11px] text-flow">
      <MapPin className="size-3" aria-hidden /> Egypt
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-md bg-series-2/15 px-1.5 py-0.5 text-[11px] text-series-2">
      <Globe className="size-3" aria-hidden /> import{p.estimated ? ', est.' : ''}
    </span>
  )
}

// ── controls ─────────────────────────────────────────────────────────────

interface Targets {
  budget: number
  target: number
  egyptOnly: boolean
  priority: Priority
}

function Rail({ t, onChange }: { t: Targets; onChange: (p: Partial<Targets>) => void }) {
  const d = useDesign((s) => s.design)
  const set = useDesign((s) => s.set)
  const range = (label: string, value: string, input: React.ReactNode) => (
    <div className="py-2">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted">{label}</span>
        <output className="font-mono text-sm tabular text-fg">{value}</output>
      </div>
      {input}
    </div>
  )
  const slider = (min: number, max: number, step: number, value: number, on: (v: number) => void, label: string) => (
    <div className="relative mt-1.5 h-6">
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-line">
        <div className="h-full rounded-full bg-sound/70" style={{ width: `${((value - min) / (max - min)) * 100}%` }} />
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => on(Number(e.target.value))}
        className="param-range absolute inset-0 w-full cursor-pointer appearance-none bg-transparent"
      />
    </div>
  )
  return (
    <aside className="self-start rounded-panel border border-line bg-panel px-4 py-2 lg:sticky lg:top-20">
      <p className="pt-2 font-mono text-[11px] tracking-wider text-faint uppercase">Your limits</p>
      {range(
        'Budget',
        egp(t.budget),
        slider(400, 6000, 50, t.budget, (v) => onChange({ budget: v }), 'Budget in EGP'),
      )}
      {range(
        'Accuracy target',
        `±${fmt(t.target, 2)} pp`,
        <>
          {slider(0.25, 6, 0.05, t.target, (v) => onChange({ target: v }), 'Accuracy target in pp FiO₂')}
          <div className="mt-1 flex gap-1.5">
            {[
              { label: `Clinical ±${TIER_PP.clinical}`, v: TIER_PP.clinical },
              { label: `Prototype ±${TIER_PP.prototype}`, v: TIER_PP.prototype },
            ].map((c) => (
              <button
                key={c.label}
                onClick={() => onChange({ target: c.v })}
                aria-pressed={t.target === c.v}
                className={clsx(
                  'min-h-8 rounded-md border px-2 text-xs transition-colors',
                  t.target === c.v ? 'border-sound/60 bg-sound/10 text-fg' : 'border-line text-muted hover:text-fg',
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </>,
      )}
      <Toggle
        label="Egyptian parts only"
        hint="no imports, no estimated prices"
        checked={t.egyptOnly}
        onChange={(v) => onChange({ egyptOnly: v })}
      />
      <Segmented<Priority>
        label="Among builds that fit, prefer"
        value={t.priority}
        onChange={(v) => onChange({ priority: v })}
        options={[
          { value: 'cheapest', label: 'Lowest cost' },
          { value: 'accurate', label: 'Lowest error' },
        ]}
      />
      <p className="mt-3 border-t border-line pt-3 font-mono text-[11px] tracking-wider text-faint uppercase">Firmware (free)</p>
      <Toggle label="Lag compensation" hint="T + τ·dT/dt" checked={d.lagComp} onChange={(v) => set('lagComp', v)} />
      <Toggle label="Correct tube expansion" checked={d.lengthComp} onChange={(v) => set('lengthComp', v)} />
      <Toggle label="Flow profile k(Re)" checked={d.profileComp} onChange={(v) => set('profileComp', v)} />
      <p className="pb-2 text-xs text-faint">
        Gas, flow and temperature come from the current design ({fmt(d.fio2 * 100, 0)} % O₂, {fmt(d.flowLpm, 0)} L/min,{' '}
        {fmt(d.tempC, 0)} °C). Change them in the Lab.
      </p>
    </aside>
  )
}

// ── trade-off map ────────────────────────────────────────────────────────

interface MapProps {
  points: BuildSummary[]
  front: BuildSummary[]
  stairs: BuildSummary[]
  pick?: BuildSummary
  shown?: BuildSummary
  m2?: BuildSummary
  t: Targets
  invalid: number
  busy: boolean
  design: Design
  onSelect: (b: BuildSummary) => void
}

function TradeoffMap({ points, front, stairs, pick, shown, m2, t: tg, invalid, busy, design, onSelect }: MapProps) {
  const local = useMemo(() => points.filter((p) => p.egyptOnly), [points])
  const imported = useMemo(() => points.filter((p) => !p.egyptOnly), [points])

  const build = useCallback(
    (t: Tokens) => {
      const xy = (p: BuildSummary) => [p.costEgp, p.errorPp]
      const xMax = Math.max(6500, ...points.map((p) => p.costEgp * 1.1))
      const yMax = Math.max(tg.target * 1.25, ...points.map((p) => p.errorPp * 1.12))
      const lookup = new Map<string, BuildSummary>()
      for (const p of points) lookup.set(`${p.costEgp}|${p.errorPp}`, p)
      const ring = (p: BuildSummary | undefined, name: string, color: string) =>
        p
          ? [
              {
                name,
                type: 'scatter',
                data: [xy(p)],
                symbolSize: 18,
                itemStyle: { color: 'transparent', borderColor: color, borderWidth: 2.5 },
                z: 20,
                tooltip: { show: false },
                silent: true,
              },
            ]
          : []
      return {
        grid: { left: 56, right: 28, top: 30, bottom: 48 },
        tooltip: {
          trigger: 'item',
          ...tooltipStyle(t),
          formatter: (p: { data: number[]; seriesName: string }) => {
            const b = lookup.get(`${p.data[0]}|${p.data[1]}`)
            if (!b) return ''
            const parts = SLOTS.map(({ slot }) => PART_BY_ID[b.build[slot]])
              .filter((x) => x.priceEgp > 0)
              .map((x) => x.name)
              .join('<br/>')
            return `<b>${egp(b.costEgp)} · ±${fmt(b.errorPp, 2)} pp</b><br/><span style="opacity:.8">${parts}</span><br/>${TIMING_LABEL[b.timing]}${b.warnings.length ? `<br/>⚠ ${b.warnings.length} warning${b.warnings.length > 1 ? 's' : ''}` : ''}`
          },
        },
        xAxis: {
          type: 'log',
          min: 300,
          max: xMax,
          ...axisStyle(t, 'build cost (EGP, log scale)'),
          axisLabel: { ...axisStyle(t).axisLabel, formatter: (v: number) => fmt(v, 0) },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: yMax,
          ...axisStyle(t, 'FiO₂ error, RSS (pp)'),
          nameGap: 36,
          axisLabel: { ...axisStyle(t).axisLabel, formatter: (v: number) => fmt(v, 1), showMaxLabel: false },
        },
        series: [
          {
            name: 'Egyptian parts only',
            type: 'scatter',
            data: local.map(xy),
            symbolSize: 7,
            itemStyle: { color: t.s1, opacity: 0.55 },
            emphasis: { itemStyle: { opacity: 1, borderColor: t.fg, borderWidth: 1 } },
            markArea: {
              silent: true,
              itemStyle: { color: t.flow, opacity: 0.07 },
              data: [
                [
                  { xAxis: 300, yAxis: 0 },
                  { xAxis: tg.budget, yAxis: tg.target },
                ],
              ],
            },
            markLine: {
              symbol: 'none',
              silent: true,
              lineStyle: { color: t.muted, type: 'dashed', width: 1.2 },
              label: { color: t.muted, fontFamily: t.body, fontSize: 11 },
              data: [
                { xAxis: tg.budget, label: { formatter: `budget ${egp(tg.budget)}`, position: 'end' } },
                { yAxis: tg.target, label: { formatter: `target ±${fmt(tg.target, 2)} pp`, position: 'insideEndTop' } },
              ],
            },
          },
          {
            name: 'Needs imported parts',
            type: 'scatter',
            data: imported.map(xy),
            symbolSize: 7,
            itemStyle: { color: t.s2, opacity: 0.5 },
            emphasis: { itemStyle: { opacity: 1, borderColor: t.fg, borderWidth: 1 } },
          },
          {
            name: 'Best value front',
            type: 'line',
            data: front.map(xy),
            symbol: 'circle',
            symbolSize: 5,
            lineStyle: { color: t.fg, width: 1.5 },
            itemStyle: { color: t.fg },
            z: 10,
          },
          {
            name: 'Upgrade staircase',
            type: 'line',
            step: 'end',
            data: stairs.map(xy),
            symbol: 'none',
            lineStyle: { color: t.sound, width: 2, type: 'dashed' },
            z: 9,
            silent: true,
            tooltip: { show: false },
          },
          ...(m2
            ? [
                {
                  name: 'Milestone 2',
                  type: 'scatter',
                  data: [xy(m2)],
                  symbol: 'diamond',
                  symbolSize: 14,
                  itemStyle: { color: t.fg, borderColor: t.panel, borderWidth: 2 },
                  label: {
                    show: true,
                    formatter: 'M2',
                    position: 'left',
                    color: t.fg,
                    fontFamily: t.body,
                    fontSize: 11,
                    fontWeight: 600,
                  },
                  z: 15,
                },
              ]
            : []),
          ...ring(pick, 'Recommended', t.flow),
          ...(shown && pick && !sameBuild(shown.build, pick.build) ? ring(shown, 'Selected', t.fg) : []),
        ],
      }
    },
    [points, local, imported, front, stairs, m2, pick, shown, tg],
  )

  const csv = () =>
    toCsv(
      ['cost_egp', 'error_pp', 'worst_pp', 'egypt_only', 'estimated_price', 'timing', ...SLOTS.map((s) => s.slot)],
      points.map((p) => [
        p.costEgp,
        p.errorPp.toFixed(4),
        p.worstPp.toFixed(4),
        String(p.egyptOnly),
        String(p.estimated),
        p.timing,
        ...SLOTS.map(({ slot }) => p.build[slot]),
      ]),
    )

  return (
    <FigureCard
      title="Trade-off map: cost against accuracy"
      filename="tradeoff_map"
      csv={csv}
      busy={busy}
      caption={`Every valid combination of one part per slot (${points.length} builds; ${invalid} rejected by a validity check, e.g. the LM358's bandwidth). Blue: Egyptian parts only; amber: needs at least one import (prices estimated). Line: best-value front. Dashed: upgrade staircase from the cheapest build. Green area: within budget ${egp(tg.budget)} and target ±${fmt(tg.target, 2)} pp. Diamond: Milestone 2 build. Ring: recommended build (warning-free builds preferred). Costs include ${FIXED_COST_EGP} EGP for PCB, switch and passives. Operating point and firmware: ${describeDesign(design, HARDWARE)}.`}
      controls={
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-series-1" aria-hidden /> Egyptian parts
          </span>
          {!tg.egyptOnly && (
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-series-2" aria-hidden /> needs imports
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-fg" aria-hidden /> best value
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed border-sound" aria-hidden /> upgrade staircase
          </span>
          <span className="text-faint">Click a point to inspect it.</span>
        </p>
      }
    >
      <EChart
        build={build}
        height={440}
        ariaLabel="Scatter of every sensor build, cost against FiO2 error"
        onClick={(p) => {
          const d = p.data as number[] | undefined
          if (!d) return
          const b = points.find((x) => x.costEgp === d[0] && x.errorPp === d[1])
          if (b) onSelect(b)
        }}
      />
    </FigureCard>
  )
}

// ── recommendation card ──────────────────────────────────────────────────

function BuildCard({
  b,
  title,
  m2,
  design,
  tg,
}: {
  b: BuildSummary
  title: string
  m2?: BuildSummary
  design: Design
  tg: Targets
}) {
  const replace = useDesign((s) => s.replace)
  const navigate = useNavigate()
  const meets = b.errorPp <= tg.target
  const fits = b.costEgp <= tg.budget
  const csv = () =>
    toCsv(
      ['slot', 'part', 'availability', 'estimated', 'price_egp'],
      [
        ...SLOTS.map(({ slot, label }) => {
          const p = PART_BY_ID[b.build[slot]]
          return [label, p.name, p.availability, String(p.estimated), p.priceEgp]
        }),
        ['PCB, switch, passives', '', '', 'true', FIXED_COST_EGP],
        ['Total', '', '', '', b.costEgp],
      ],
    )
  return (
    <FigureCard
      title={title}
      filename="recommended_build"
      csv={csv}
      caption={`Parts list with December 2026 Egyptian prices; imported parts are estimates. Error is the RSS budget at the operating point: ${describeDesign(design, HARDWARE)}.`}
      controls={
        <button
          onClick={() => {
            const next = applyBuild(design, b.build)
            replace(next)
            // Carry the design in the URL straight away (the sync hook writes it 300 ms later).
            const enc = encodeDesign(next)
            navigate({ pathname: '/lab', search: enc ? `?d=${encodeURIComponent(enc)}` : '' })
          }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sound/60 bg-sound/10 px-3 text-xs text-fg transition-colors hover:bg-sound/20"
        >
          Open this build in the Lab <ArrowRight className="size-3.5" aria-hidden />
        </button>
      }
    >
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <p className="text-[11px] text-faint">Total cost</p>
          <p className="font-display text-2xl font-semibold tabular text-fg">{egp(b.costEgp)}</p>
          <p className={clsx('flex items-center gap-1 text-xs', fits ? 'text-flow' : 'text-alarm')}>
            {fits ? <CircleCheck className="size-3.5" aria-hidden /> : <CircleX className="size-3.5" aria-hidden />}
            {fits ? `${egp(tg.budget - b.costEgp)} under budget` : `${egp(b.costEgp - tg.budget)} over budget`}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-faint">FiO₂ error (RSS)</p>
          <p className="font-display text-2xl font-semibold tabular text-fg">±{fmt(b.errorPp, 2)} pp</p>
          <p className={clsx('flex items-center gap-1 text-xs', meets ? 'text-flow' : 'text-alarm')}>
            {meets ? <CircleCheck className="size-3.5" aria-hidden /> : <CircleX className="size-3.5" aria-hidden />}
            {meets ? 'meets the target' : `misses by ${fmt(b.errorPp - tg.target, 2)} pp`}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-faint">Timing</p>
          <p className="text-sm text-fg">{TIMING_LABEL[b.timing]}</p>
          <p className="text-xs text-muted">worst case ±{fmt(b.worstPp, 2)} pp</p>
        </div>
        <div>
          <p className="text-[11px] text-faint">vs Milestone 2</p>
          {m2 ? (
            <p className="font-mono text-sm tabular text-fg">
              {b.costEgp - m2.costEgp >= 0 ? '+' : '−'}
              {egp(Math.abs(b.costEgp - m2.costEgp))}
              <br />
              {b.errorPp - m2.errorPp >= 0 ? '+' : '−'}
              {fmt(Math.abs(b.errorPp - m2.errorPp), 2)} pp
            </p>
          ) : (
            <p className="text-xs text-muted">not in this part set</p>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-faint">
              <th className="py-2 pr-3 font-normal">Slot</th>
              <th className="py-2 pr-3 font-normal">Part</th>
              <th className="py-2 pr-3 font-normal">Source</th>
              <th className="py-2 text-right font-normal">Price</th>
            </tr>
          </thead>
          <tbody>
            {SLOTS.map(({ slot, label }) => {
              const p = PART_BY_ID[b.build[slot]]
              const changed = m2 && m2.build[slot as Slot] !== p.id
              return (
                <tr key={slot} className="border-b border-line/60 align-top">
                  <td className="py-2 pr-3 text-muted">{label}</td>
                  <td className="py-2 pr-3">
                    <span className="text-fg">{p.name}</span>
                    {changed && <span className="ml-2 text-[11px] text-sound">changed from M2</span>}
                    <span className="block text-xs text-faint">{p.note}</span>
                  </td>
                  <td className="py-2 pr-3">
                    <Avail id={p.id} />
                  </td>
                  <td className="py-2 text-right font-mono whitespace-nowrap tabular text-fg">
                    {p.priceEgp ? egp(p.priceEgp) : '—'}
                  </td>
                </tr>
              )
            })}
            <tr className="border-b border-line/60">
              <td className="py-2 pr-3 text-muted">Board</td>
              <td className="py-2 pr-3 text-fg">PCB, CD4053B switch, connectors, passives</td>
              <td className="py-2 pr-3 text-xs text-faint">estimate</td>
              <td className="py-2 text-right font-mono whitespace-nowrap tabular text-fg">{egp(FIXED_COST_EGP)}</td>
            </tr>
            <tr className="font-medium">
              <td className="py-2 pr-3 text-fg" colSpan={3}>
                Total
              </td>
              <td className="py-2 text-right font-mono whitespace-nowrap tabular text-fg">{egp(b.costEgp)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {b.warnings.length > 0 && (
        <ul className="mt-3 grid gap-1">
          {b.warnings.map((w) => (
            <li key={w} className="flex items-start gap-1.5 text-xs text-pressure">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> {w}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">
        Largest error sources:{' '}
        {b.top.map((s, i) => (
          <span key={s.label}>
            {i > 0 && ', '}
            <span className="text-fg">{s.label}</span> ±{fmt(s.pp, 2)} pp
          </span>
        ))}
        .
      </p>
    </FigureCard>
  )
}

function NoFit({
  cheapestMeeting,
  bestWithin,
  tg,
  onSelect,
}: {
  cheapestMeeting?: BuildSummary
  bestWithin?: BuildSummary
  tg: Targets
  onSelect: (b: BuildSummary) => void
}) {
  return (
    <section className="rounded-panel border border-alarm/40 bg-alarm/5 p-4">
      <p className="flex items-center gap-2 font-medium text-fg">
        <CircleX className="size-4 text-alarm" aria-hidden /> No build meets ±{fmt(tg.target, 2)} pp for {egp(tg.budget)}
        {tg.egyptOnly ? ' from Egyptian parts' : ''}.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {cheapestMeeting ? (
          <button
            onClick={() => onSelect(cheapestMeeting)}
            className="rounded-xl border border-line bg-panel p-3 text-left hover:border-faint"
          >
            <span className="block text-xs text-faint">Raise the budget</span>
            <span className="text-sm text-fg">
              The cheapest build that meets the target costs <b>{egp(cheapestMeeting.costEgp)}</b> (
              {egp(cheapestMeeting.costEgp - tg.budget)} more).
            </span>
          </button>
        ) : (
          <p className="rounded-xl border border-line bg-panel p-3 text-sm text-muted">
            No build in {tg.egyptOnly ? 'the local' : 'the'} parts library reaches ±{fmt(tg.target, 2)} pp at any price.
          </p>
        )}
        {bestWithin ? (
          <button
            onClick={() => onSelect(bestWithin)}
            className="rounded-xl border border-line bg-panel p-3 text-left hover:border-faint"
          >
            <span className="block text-xs text-faint">Relax the target</span>
            <span className="text-sm text-fg">
              The best build within budget reaches <b>±{fmt(bestWithin.errorPp, 2)} pp</b> for {egp(bestWithin.costEgp)}.
            </span>
          </button>
        ) : (
          <p className="rounded-xl border border-line bg-panel p-3 text-sm text-muted">
            No valid build costs {egp(tg.budget)} or less.
          </p>
        )}
      </div>
    </section>
  )
}

// ── upgrade staircase list ───────────────────────────────────────────────

function Staircase({
  start,
  steps,
}: {
  start: BuildSummary
  steps: { slot: Slot; from: string; to: string; deltaEgp: number; deltaPp: number; result: BuildSummary }[]
}) {
  return (
    <section className="rounded-panel border border-line bg-panel p-4">
      <h2 className="font-display text-lg font-semibold tracking-tight">Upgrade staircase</h2>
      <p className="mt-1 text-sm text-muted">
        Start from the cheapest build and make the single swap that buys the most accuracy per pound, again and again.
      </p>
      <ol className="mt-3 grid gap-1.5">
        <li className="grid grid-cols-[1.5rem_1fr_auto] items-baseline gap-3 rounded-lg bg-panel-2 px-3 py-2 text-sm">
          <span className="font-mono text-faint">0</span>
          <span className="text-fg">Cheapest valid build</span>
          <span className="font-mono whitespace-nowrap tabular text-muted">
            {egp(start.costEgp)} · ±{fmt(start.errorPp, 2)} pp
          </span>
        </li>
        {steps.map((s, i) => (
          <li key={i} className="grid grid-cols-[1.5rem_1fr_auto] items-baseline gap-3 rounded-lg px-3 py-2 text-sm">
            <span className="font-mono text-faint">{i + 1}</span>
            <span className="text-muted">
              {PART_BY_ID[s.from].name} <ArrowRight className="inline size-3.5 text-faint" aria-label="to" />{' '}
              <span className="text-fg">{PART_BY_ID[s.to].name}</span>{' '}
              <span className="font-mono text-xs whitespace-nowrap">
                ({s.deltaEgp >= 0 ? '+' : '−'}
                {egp(Math.abs(s.deltaEgp))}, {signed(s.deltaPp, 2)} pp)
              </span>
            </span>
            <span className="font-mono whitespace-nowrap tabular text-fg">
              {egp(s.result.costEgp)} · ±{fmt(s.result.errorPp, 2)} pp
            </span>
          </li>
        ))}
      </ol>
      {steps.length === 0 && <p className="mt-2 text-sm text-muted">No single swap improves this build.</p>}
    </section>
  )
}

// ── page ─────────────────────────────────────────────────────────────────

export default function Configure() {
  const design = useDesign((s) => s.design)
  const [tg, setTg] = useState<Targets>({ budget: 1500, target: TIER_PP.clinical, egyptOnly: false, priority: 'cheapest' })
  const [selected, setSelected] = useState<Build | null>(null)
  const change = (p: Partial<Targets>) => setTg((t) => ({ ...t, ...p }))

  const { data: scan, busy } = useAsyncJob(() => compute().scanBuilds(design, false), [design], 200)
  const { data: upgrade } = useAsyncJob(() => compute().upgradeFromCheapest(design, tg.egyptOnly), [design, tg.egyptOnly], 250)

  const all = useMemo(() => (scan ?? []).filter((r) => !tg.egyptOnly || r.egyptOnly), [scan, tg.egyptOnly])
  const valid = useMemo(() => all.filter((r) => r.valid), [all])
  const front = useMemo(() => paretoFront(valid), [valid])
  const rec = useMemo(() => {
    // Prefer builds with no warnings (e.g. marginal SNR); fall back to any valid build.
    const clean = recommend(
      valid.filter((r) => r.warnings.length === 0),
      tg.budget,
      tg.target,
      tg.priority,
    )
    return clean.pick ? clean : recommend(valid, tg.budget, tg.target, tg.priority)
  }, [valid, tg])
  const m2 = useMemo(() => valid.find((r) => sameBuild(r.build, M2_BUILD)), [valid])
  const shown = useMemo(
    () => (selected ? valid.find((r) => sameBuild(r.build, selected)) : undefined) ?? rec.pick,
    [selected, valid, rec.pick],
  )
  const stairs = useMemo(() => (upgrade ? [upgrade.start, ...upgrade.steps.map((s) => s.result)] : []), [upgrade])
  const select = (b: BuildSummary) => setSelected(b.build)

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <header className="mb-5">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Build your sensor</h1>
        <p className="mt-1 max-w-prose text-muted">
          Set a budget and an accuracy target. Every combination of real parts is run through the physics model and placed on the
          map; the best one inside both lines is recommended, with a parts list in Egyptian pounds.
        </p>
      </header>
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Rail
          t={tg}
          onChange={(p) => {
            change(p)
            setSelected(null)
          }}
        />
        <div className="grid gap-4 [&>*]:min-w-0">
          <TradeoffMap
            points={valid}
            front={front}
            stairs={stairs}
            pick={rec.pick}
            shown={shown}
            m2={m2}
            t={tg}
            invalid={all.length - valid.length}
            busy={busy}
            design={design}
            onSelect={select}
          />
          {!rec.pick && scan && (
            <NoFit cheapestMeeting={rec.cheapestMeetingTarget} bestWithin={rec.bestWithinBudget} tg={tg} onSelect={select} />
          )}
          {shown && (
            <BuildCard
              b={shown}
              title={rec.pick && sameBuild(shown.build, rec.pick.build) ? 'Recommended build' : 'Selected build'}
              m2={m2}
              design={design}
              tg={tg}
            />
          )}
          {upgrade && <Staircase start={upgrade.start} steps={upgrade.steps} />}
        </div>
      </div>
    </div>
  )
}
