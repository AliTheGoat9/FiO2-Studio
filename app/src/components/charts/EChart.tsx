import { createContext, useContext, useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, HeatmapChart, LineChart, ScatterChart } from 'echarts/charts'
import {
  GridComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import type { EChartsCoreOption } from 'echarts/core'
import { useUI } from '../../state/store'

echarts.use([
  LineChart,
  HeatmapChart,
  BarChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  VisualMapComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  SVGRenderer,
])

/** Design tokens resolved for the element a chart lives in (so a figure can be in report theme alone). */
export interface Tokens {
  fg: string
  muted: string
  faint: string
  line: string
  panel: string
  bg: string
  s1: string
  s2: string
  alarm: string
  pressure: string
  flow: string
  sound: string
  report: boolean
  mono: string
  body: string
}

function readTokens(el: Element): Tokens {
  const cs = getComputedStyle(el)
  const v = (n: string) => cs.getPropertyValue(n).trim()
  return {
    fg: v('--fg'),
    muted: v('--muted'),
    faint: v('--faint'),
    line: v('--line'),
    panel: v('--panel'),
    bg: v('--bg'),
    s1: v('--series-1'),
    s2: v('--series-2'),
    alarm: v('--alarm'),
    pressure: v('--pressure'),
    flow: v('--flow'),
    sound: v('--sound'),
    report: !!el.closest('[data-theme="report"]'),
    mono: 'Martian Mono, ui-monospace, monospace',
    body: 'Figtree, ui-sans-serif, sans-serif',
  }
}

/** Bumped by a FigureCard while it captures, so charts inside re-read tokens. */
export const FigureThemeContext = createContext<string>('monitor')

/** Shared axis styling. */
export function axisStyle(t: Tokens, name?: string) {
  return {
    name,
    nameLocation: 'middle' as const,
    nameGap: 30,
    nameTextStyle: { color: t.muted, fontFamily: t.body, fontSize: 12 },
    axisLine: { lineStyle: { color: t.line } },
    axisTick: { show: false },
    axisLabel: { color: t.faint, fontFamily: t.mono, fontSize: 10 },
    splitLine: { lineStyle: { color: t.line, opacity: 0.6 } },
  }
}

export function tooltipStyle(t: Tokens) {
  return {
    backgroundColor: t.panel,
    borderColor: t.line,
    textStyle: { color: t.fg, fontFamily: t.body, fontSize: 12 },
    extraCssText: 'border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.35);',
  }
}

interface EChartProps {
  build: (t: Tokens) => EChartsCoreOption
  height?: number
  onClick?: (params: echarts.ECElementEvent) => void
  ariaLabel: string
}

export function EChart({ build, height = 320, onClick, ariaLabel }: EChartProps) {
  const host = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)
  const figTheme = useContext(FigureThemeContext)
  const appTheme = useUI((s) => s.theme)
  const clickRef = useRef(onClick)
  clickRef.current = onClick

  useEffect(() => {
    const el = host.current
    if (!el) return
    const c = echarts.init(el, null, { renderer: 'svg' })
    chart.current = c
    c.on('click', (p) => clickRef.current?.(p))
    const ro = new ResizeObserver(() => c.resize())
    ro.observe(el)
    return () => {
      ro.disconnect()
      c.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    const el = host.current
    const c = chart.current
    if (!el || !c) return
    const t = readTokens(el)
    const opt = build(t)
    c.setOption({ animation: !t.report, animationDuration: 300, animationDurationUpdate: 250, textStyle: { fontFamily: t.body }, ...opt }, true)
  }, [build, figTheme, appTheme])

  return <div ref={host} role="img" aria-label={ariaLabel} style={{ height }} className="w-full" />
}
