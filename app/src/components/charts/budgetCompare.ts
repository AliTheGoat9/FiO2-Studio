import { fmt } from '../../lib/format'
import { TIER_PP, type Evaluation } from '../../physics/sensor'
import { axisStyle, tooltipStyle, type Tokens } from './EChart'

/** Vertical dashed lines at ±2 and ±5 pp on a horizontal bar chart with an inverted category axis. */
export function tierLines(t: Tokens) {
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

export interface CompareRow {
  id: string
  label: string
  a: number
  b: number
}

/** One row per error source present in either design, largest first. */
export function compareRows(evA: Evaluation, evB: Evaluation): CompareRow[] {
  const ids = new Map<string, string>()
  for (const c of [...evA.budget.contributions, ...evB.budget.contributions]) {
    // Humidity and argon change label when compensated; group by id.
    if (!ids.has(c.id)) ids.set(c.id, c.label.replace(/ \((compensated|uncorrected)\)$/, '').replace(' in concentrator O₂', ''))
  }
  const get = (ev: Evaluation, id: string) => Math.abs(ev.budget.contributions.find((c) => c.id === id)?.pp ?? 0)
  const list = [...ids].map(([id, label]) => ({ id, label, a: get(evA, id), b: get(evB, id) }))
  list.sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b))
  return list
}

/** Grouped horizontal bars: each source's size for design A (blue) and B (amber), with the RSS totals. */
export function compareOption(t: Tokens, rows: CompareRow[], evA: Evaluation, evB: Evaluation, nameA: string, nameB: string) {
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
        name: nameA,
        type: 'bar',
        barWidth: 9,
        barGap: '25%',
        data: [...rows.map((r) => r.a), evA.budget.totalPp],
        itemStyle: { color: t.s1, borderRadius: 2 },
        label,
        markLine: tierLines(t),
      },
      {
        name: nameB,
        type: 'bar',
        barWidth: 9,
        data: [...rows.map((r) => r.b), evB.budget.totalPp],
        itemStyle: { color: t.s2, borderRadius: 2 },
        label,
      },
    ],
  }
}
