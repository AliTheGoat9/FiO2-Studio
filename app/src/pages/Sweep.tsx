import { useCallback, useMemo, useState } from 'react'
import { clsx } from 'clsx'
import { Pin, PinOff } from 'lucide-react'
import { axisStyle, EChart, tooltipStyle, type Tokens } from '../components/charts/EChart'
import { FigureCard } from '../components/FigureCard'
import { compute, useAsyncJob } from '../lib/compute'
import { describeDesign, toCsv } from '../lib/describe'
import { decimalsForStep, fmt } from '../lib/format'
import { PARAM_BY_KEY, PARAMS, type Group, type NumericKey } from '../physics/params'
import { TIER_PP } from '../physics/sensor'
import { linspace, METRICS, type MetricKey, type Sweep2D, type SweepRow, type TornadoBar } from '../physics/sweep'
import { useDesign } from '../state/design'

// ── small form controls ─────────────────────────────────────────────────

const GROUP_LABEL: Record<Group, string> = {
  gas: 'Gas and flow',
  geometry: 'Geometry',
  acoustics: 'Transducers',
  electronics: 'Electronics',
  temperature: 'Temperature sensing',
  calibration: 'Calibration',
}

const selectCls =
  'min-h-9 rounded-lg border border-line bg-panel-2 px-2.5 text-sm text-fg focus-visible:outline-2 focus-visible:outline-sound'

function ParamPicker({ value, onChange, label }: { value: NumericKey; onChange: (k: NumericKey) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as NumericKey)} className={selectCls}>
        {(Object.keys(GROUP_LABEL) as Group[]).map((g) => (
          <optgroup key={g} label={GROUP_LABEL[g]}>
            {PARAMS.filter((p) => p.group === g).map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

function MetricPicker({ value, onChange }: { value: MetricKey; onChange: (k: MetricKey) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      Plot
      <select value={value} onChange={(e) => onChange(e.target.value as MetricKey)} className={selectCls}>
        {(Object.keys(METRICS) as MetricKey[]).map((k) => (
          <option key={k} value={k}>
            {METRICS[k].label} ({METRICS[k].unit})
          </option>
        ))}
      </select>
    </label>
  )
}

function defaultRange(k: NumericKey): [number, number] {
  const p = PARAM_BY_KEY[k]
  return p.sweep ?? [p.min, p.max]
}

/** Range in display units (e.g. % rather than fraction). */
function RangeInputs({
  k,
  range,
  onChange,
}: {
  k: NumericKey
  range: [number, number]
  onChange: (r: [number, number]) => void
}) {
  const p = PARAM_BY_KEY[k]
  const s = p.scale ?? 1
  const dec = decimalsForStep(p.step * s)
  const input = (i: 0 | 1) => (
    <input
      type="number"
      aria-label={i === 0 ? `${p.label} from` : `${p.label} to`}
      value={Number((range[i] * s).toFixed(dec))}
      step={p.step * s}
      min={p.min * s}
      max={p.max * s}
      onChange={(e) => {
        const v = Math.min(p.max, Math.max(p.min, Number(e.target.value) / s))
        const next: [number, number] = [...range]
        next[i] = v
        if (Number.isFinite(v)) onChange(next)
      }}
      className={clsx(selectCls, 'w-20 font-mono tabular')}
    />
  )
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted">
      {input(0)} to {input(1)} {p.unit}
    </span>
  )
}

function rangeText(k: NumericKey, r: [number, number]) {
  const p = PARAM_BY_KEY[k]
  const s = p.scale ?? 1
  const dec = decimalsForStep(p.step * s)
  return `${fmt(r[0] * s, dec)}–${fmt(r[1] * s, dec)} ${p.unit}`.trim()
}

// ── 1-D sweep ───────────────────────────────────────────────────────────

interface Pinned {
  label: string
  rows: SweepRow[]
  key: NumericKey
  metric: MetricKey
}

function Sweep1DView() {
  const design = useDesign((s) => s.design)
  const setParam = useDesign((s) => s.set)
  const [key, setKey] = useState<NumericKey>('tauStillS')
  const [range, setRange] = useState<[number, number]>(defaultRange('tauStillS'))
  const [n, setN] = useState(30)
  const [metric, setMetric] = useState<MetricKey>('totalPp')
  const [pinned, setPinned] = useState<Pinned | null>(null)

  const xs = useMemo(() => linspace(range[0], range[1], n), [range, n])
  const { data: rows, busy } = useAsyncJob(() => compute().sweep1D(design, key, xs), [design, key, xs])

  const p = PARAM_BY_KEY[key]
  const s = p.scale ?? 1
  const m = METRICS[metric]
  const showPinned = pinned && pinned.key === key && pinned.metric === metric

  const build = useCallback(
    (t: Tokens) => {
      const data = (rows ?? []).map((r) => [r.x * s, r.values[metric]])
      // shade runs of invalid points
      const areas: [{ xAxis: number }, { xAxis: number }][] = []
      let startX: number | null = null
      ;(rows ?? []).forEach((r, i, arr) => {
        const fail = r.severity === 'fail'
        if (fail && startX === null) startX = r.x * s
        if ((!fail || i === arr.length - 1) && startX !== null) {
          areas.push([{ xAxis: startX }, { xAxis: (fail ? r.x : arr[i - 1].x) * s }])
          startX = null
        }
      })
      const tierLines =
        metric === 'totalPp' || metric === 'worstPp'
          ? (Object.entries(TIER_PP) as [string, number][]).map(([tier, v]) => ({
              yAxis: v,
              label: {
                formatter: `${tier} ±${v} pp`,
                color: t.faint,
                fontSize: 10,
                position: 'insideEndTop' as const,
              },
              lineStyle: { color: t.faint, type: 'dotted' as const },
            }))
          : []
      return {
        grid: { left: 56, right: 24, top: 24, bottom: 48 },
        tooltip: {
          trigger: 'axis',
          ...tooltipStyle(t),
          valueFormatter: (v: number) => `${fmt(v, 3)} ${m.unit}`,
        },
        xAxis: {
          type: 'value',
          min: range[0] * s,
          max: range[1] * s,
          ...axisStyle(t, `${p.label}${p.unit ? ` (${p.unit})` : ''}`),
        },
        yAxis: {
          type: 'value',
          scale: false,
          ...axisStyle(t, `${m.label} (${m.unit})`),
          nameGap: 42,
        },
        series: [
          {
            name: 'Current design',
            type: 'line',
            data,
            showSymbol: true,
            symbolSize: 6,
            itemStyle: { color: t.s1 },
            lineStyle: { width: 2, color: t.s1 },
            emphasis: { scale: 1.6 },
            markLine: {
              symbol: 'none',
              silent: true,
              data: [
                {
                  xAxis: design[key] * s,
                  label: { formatter: 'current', color: t.muted, fontSize: 10 },
                  lineStyle: { color: t.muted, type: 'dashed' as const },
                },
                ...tierLines,
              ],
            },
            markArea: {
              silent: true,
              itemStyle: { color: t.alarm, opacity: 0.1 },
              label: {
                show: true,
                formatter: 'invalid',
                color: t.alarm,
                fontSize: 10,
                position: 'insideTop',
              },
              data: areas,
            },
          },
          ...(showPinned
            ? [
                {
                  name: pinned!.label,
                  type: 'line',
                  data: pinned!.rows.map((r) => [r.x * s, r.values[metric]]),
                  showSymbol: false,
                  lineStyle: { width: 2, color: t.s2, type: 'dashed' as const },
                  itemStyle: { color: t.s2 },
                },
              ]
            : []),
        ],
      }
    },
    [rows, metric, s, range, p, m, design, key, showPinned, pinned],
  )

  const caption = `${m.label} (${m.unit}) against ${sentence(p.label)} from ${rangeText(key, range)}, ${n} points. Fixed: ${describeDesign(design, [key])}.${
    showPinned ? ` Dashed: ${pinned!.label}.` : ''
  }${(rows ?? []).some((r) => r.severity === 'fail') ? ' Shaded: designs that fail a validity check.' : ''}`

  const csv = () =>
    toCsv(
      [
        `${p.label} (${p.unit})`,
        ...(Object.keys(METRICS) as MetricKey[]).map((k) => `${METRICS[k].label} (${METRICS[k].unit})`),
        'validity',
      ],
      (rows ?? []).map((r) => [r.x * s, ...(Object.keys(METRICS) as MetricKey[]).map((k) => r.values[k]), r.severity]),
    )

  return (
    <FigureCard
      title={`${m.label} vs ${sentence(p.label)}`}
      caption={caption}
      filename={`sweep_${key}_${metric}`}
      csv={csv}
      busy={busy}
      controls={
        <>
          <ParamPicker
            label="Vary"
            value={key}
            onChange={(k) => {
              setKey(k)
              setRange(defaultRange(k))
            }}
          />
          <RangeInputs k={key} range={range} onChange={setRange} />
          <label className="flex items-center gap-2 text-xs text-muted">
            Points
            <input
              type="number"
              min={5}
              max={80}
              value={n}
              onChange={(e) => setN(Math.max(5, Math.min(80, Number(e.target.value) || 5)))}
              className={clsx(selectCls, 'w-16 font-mono')}
            />
          </label>
          <MetricPicker value={metric} onChange={setMetric} />
          <button
            onClick={() =>
              setPinned(
                showPinned
                  ? null
                  : rows
                    ? {
                        label: `pinned: ${describeDesign(design, [key]).split(' · ').slice(4, 10).join(', ')}`,
                        rows,
                        key,
                        metric,
                      }
                    : null,
              )
            }
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-muted transition-colors hover:text-fg"
            title="Keep this curve to compare after you change the design"
          >
            {showPinned ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}
            {showPinned ? 'Unpin' : 'Pin curve'}
          </button>
        </>
      }
    >
      {showPinned && (
        <p className="mb-2 flex flex-wrap gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-series-1" aria-hidden /> current design
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-series-2" aria-hidden /> pinned design
          </span>
        </p>
      )}
      <p className="mb-1 text-right text-[11px] text-faint" data-html2canvas-ignore>
        Click a point to use that value in the design.
      </p>
      <EChart
        build={build}
        height={340}
        ariaLabel={`Line chart of ${m.label} against ${p.label}`}
        onClick={(e) => {
          const v = Array.isArray(e.value) ? Number(e.value[0]) : NaN
          if (e.seriesName === 'Current design' && Number.isFinite(v)) setParam(key, v / s)
        }}
      />
    </FigureCard>
  )
}

// ── 2-D map ─────────────────────────────────────────────────────────────

const RAMP_DARK = ['#10283a', '#174a6c', '#2a73a3', '#4ea2d6', '#a6d6f5']
const RAMP_LIGHT = ['#e6f1fa', '#b4d4ee', '#6fa8d8', '#2f74b3', '#123f6b']

function Sweep2DView() {
  const design = useDesign((s) => s.design)
  const patch = useDesign((s) => s.patch)
  const [kx, setKx] = useState<NumericKey>('freqKHz')
  const [ky, setKy] = useState<NumericKey>('pathMm')
  const [rx, setRx] = useState<[number, number]>(defaultRange('freqKHz'))
  const [ry, setRy] = useState<[number, number]>(defaultRange('pathMm'))
  const [res, setRes] = useState(20)
  const [metric, setMetric] = useState<MetricKey>('timingPp')

  const xs = useMemo(() => linspace(rx[0], rx[1], res), [rx, res])
  const ys = useMemo(() => linspace(ry[0], ry[1], res), [ry, res])
  const { data: grid, busy } = useAsyncJob<Sweep2D>(
    () => compute().sweep2D(design, kx, xs, ky, ys, metric),
    [design, kx, ky, xs, ys, metric],
    200,
  )

  const px = PARAM_BY_KEY[kx]
  const py = PARAM_BY_KEY[ky]
  const sx = px.scale ?? 1
  const sy = py.scale ?? 1
  const m = METRICS[metric]
  const dx = decimalsForStep(px.step * sx)
  const dy = decimalsForStep(py.step * sy)

  const build = useCallback(
    (t: Tokens) => {
      const g = grid
      const ok: [number, number, number][] = []
      const bad: [number, number, number][] = []
      let lo = Infinity
      let hi = -Infinity
      g?.z.forEach((row, iy) =>
        row.forEach((v, ix) => {
          if (g.fail[iy][ix]) bad.push([ix, iy, 1])
          else {
            ok.push([ix, iy, v])
            lo = Math.min(lo, v)
            hi = Math.max(hi, v)
          }
        }),
      )
      if (!Number.isFinite(lo)) {
        lo = 0
        hi = 1
      }
      const nearest = (arr: number[], v: number) => arr.reduce((b, a, i) => (Math.abs(a - v) < Math.abs(arr[b] - v) ? i : b), 0)
      const cur = [nearest(xs, design[kx]), nearest(ys, design[ky])]
      return {
        grid: { left: 64, right: 24, top: 16, bottom: 92 },
        tooltip: {
          ...tooltipStyle(t),
          formatter: (p: { data: [number, number, number]; seriesName: string }) => {
            const [ix, iy, v] = p.data
            const head = `${px.label} ${fmt(xs[ix] * sx, dx)} ${px.unit}<br/>${py.label} ${fmt(ys[iy] * sy, dy)} ${py.unit}<br/>`
            return p.seriesName === 'invalid' ? `${head}<b>invalid design</b>` : `${head}<b>${fmt(v, 3)} ${m.unit}</b>`
          },
        },
        xAxis: {
          type: 'category',
          data: xs.map((v) => fmt(v * sx, dx)),
          ...axisStyle(t, `${px.label} (${px.unit})`),
          splitLine: { show: false },
        },
        yAxis: {
          type: 'category',
          data: ys.map((v) => fmt(v * sy, dy)),
          ...axisStyle(t, `${py.label} (${py.unit})`),
          nameGap: 48,
          splitLine: { show: false },
        },
        visualMap: [
          {
            type: 'continuous',
            seriesIndex: 0,
            min: lo,
            max: hi,
            calculable: true,
            precision: legendDigits(lo, hi),
            orient: 'horizontal',
            left: 'center',
            bottom: 4,
            itemWidth: 12,
            itemHeight: 220,
            text: [`${fmt(hi, legendDigits(lo, hi))} ${m.unit}`, `${fmt(lo, legendDigits(lo, hi))}`],
            textStyle: { color: t.muted, fontFamily: t.mono, fontSize: 10 },
            inRange: { color: t.report ? RAMP_LIGHT : RAMP_DARK },
          },
          // Every heatmap series needs a visualMap; invalid cells get a flat grey.
          {
            type: 'continuous',
            seriesIndex: 1,
            show: false,
            min: 0,
            max: 1,
            inRange: { color: [t.line, t.line] },
          },
        ],
        series: [
          {
            name: m.label,
            type: 'heatmap',
            data: ok,
            itemStyle: { borderColor: t.panel, borderWidth: 1 },
            emphasis: { itemStyle: { borderColor: t.fg, borderWidth: 1.5 } },
          },
          {
            name: 'invalid',
            type: 'heatmap',
            data: bad,
            itemStyle: { color: t.line, borderColor: t.panel, borderWidth: 1 },
          },
          {
            name: 'current',
            type: 'scatter',
            data: [cur],
            symbol: 'circle',
            symbolSize: 12,
            itemStyle: {
              color: 'transparent',
              borderColor: t.fg,
              borderWidth: 2,
            },
            tooltip: { show: false },
            z: 10,
          },
        ],
      }
    },
    [grid, xs, ys, design, kx, ky, px, py, sx, sy, dx, dy, m],
  )

  const caption = `${m.label} (${m.unit}) over ${sentence(px.label)} ${rangeText(kx, rx)} × ${sentence(py.label)} ${rangeText(ky, ry)}, ${res}×${res} grid. Grey cells fail a validity check; the ring marks the current design. Fixed: ${describeDesign(design, [kx, ky])}.`

  const csv = () => {
    const rows: (string | number)[][] = []
    grid?.ys.forEach((y, iy) =>
      grid.xs.forEach((x, ix) => rows.push([x * sx, y * sy, grid.z[iy][ix], grid.fail[iy][ix] ? 'invalid' : 'ok'])),
    )
    return toCsv([`${px.label} (${px.unit})`, `${py.label} (${py.unit})`, `${m.label} (${m.unit})`, 'validity'], rows)
  }

  return (
    <FigureCard
      title={`${m.label} map`}
      caption={caption}
      filename={`map_${kx}_${ky}_${metric}`}
      csv={csv}
      busy={busy}
      controls={
        <>
          <ParamPicker label="X" value={kx} onChange={(k) => (setKx(k), setRx(defaultRange(k)))} />
          <RangeInputs k={kx} range={rx} onChange={setRx} />
          <ParamPicker label="Y" value={ky} onChange={(k) => (setKy(k), setRy(defaultRange(k)))} />
          <RangeInputs k={ky} range={ry} onChange={setRy} />
          <label className="flex items-center gap-2 text-xs text-muted">
            Grid
            <select value={res} onChange={(e) => setRes(Number(e.target.value))} className={selectCls}>
              {[10, 15, 20, 30, 40].map((r) => (
                <option key={r} value={r}>
                  {r}×{r}
                </option>
              ))}
            </select>
          </label>
          <MetricPicker value={metric} onChange={setMetric} />
        </>
      }
    >
      <EChart
        build={build}
        height={420}
        ariaLabel={`Heat map of ${m.label} over ${px.label} and ${py.label}`}
        onClick={(e) => {
          if (e.seriesName !== m.label || !Array.isArray(e.data)) return
          const [ix, iy] = e.data as number[]
          patch({ [kx]: xs[ix], [ky]: ys[iy] })
        }}
      />
    </FigureCard>
  )
}

// ── tornado ─────────────────────────────────────────────────────────────

function TornadoView() {
  const design = useDesign((s) => s.design)
  const [metric, setMetric] = useState<MetricKey>('totalPp')
  const [count, setCount] = useState(12)
  const { data: bars, busy } = useAsyncJob<TornadoBar[]>(() => compute().tornado(design, metric), [design, metric])
  const m = METRICS[metric]
  const shown = (bars ?? []).slice(0, count)

  const settingText = (b: TornadoBar, which: 'low' | 'high') => {
    const p = PARAM_BY_KEY[b.key]
    const s = p.scale ?? 1
    return `${fmt((which === 'low' ? b.low : b.high) * s, decimalsForStep(p.step * s))} ${p.unit}`.trim()
  }

  const build = useCallback(
    (t: Tokens) => {
      const rev = [...shown].reverse()
      const base = shown.length ? shown[0].base : 0
      return {
        grid: { left: 170, right: 70, top: 28, bottom: 44 },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          ...tooltipStyle(t),
          formatter: (ps: { dataIndex: number }[]) => {
            const b = rev[ps[0].dataIndex]
            return `<b>${b.label}</b><br/>${settingText(b, 'low')}: ${fmt(b.atLow, 3)} ${m.unit}<br/>${settingText(b, 'high')}: ${fmt(b.atHigh, 3)} ${m.unit}`
          },
        },
        xAxis: {
          type: 'value',
          ...axisStyle(t, `change in ${sentence(m.label)} from the current design (${m.unit})`),
          // Room at both ends for the setting labels printed outside each bar.
          min: (v: { min: number; max: number }) => Math.min(0, v.min) - 0.22 * (v.max - Math.min(0, v.min) || 1),
          max: (v: { min: number; max: number }) => Math.max(0, v.max) + 0.22 * (Math.max(0, v.max) - v.min || 1),
          axisLabel: { ...axisStyle(t).axisLabel, formatter: (x: number) => fmt(x, 2), showMinLabel: false, showMaxLabel: false },
        },
        yAxis: {
          type: 'category',
          data: rev.map((b) => b.label),
          axisLine: { lineStyle: { color: t.line } },
          axisTick: { show: false },
          axisLabel: { color: t.muted, fontFamily: t.body, fontSize: 12 },
        },
        series: [
          {
            name: 'At low setting',
            type: 'bar',
            barWidth: 14,
            barGap: '-100%',
            data: rev.map((b) => ({ value: b.atLow - base, label: { position: b.atLow <= b.atHigh ? 'left' : 'right' } })),
            itemStyle: { color: t.s1, borderRadius: 3 },
            label: {
              show: true,
              distance: 6,
              formatter: (p: { dataIndex: number }) => settingText(rev[p.dataIndex], 'low'),
              color: t.faint,
              fontSize: 10,
              fontFamily: t.mono,
            },
          },
          {
            name: 'At high setting',
            type: 'bar',
            barWidth: 14,
            data: rev.map((b) => ({ value: b.atHigh - base, label: { position: b.atHigh > b.atLow ? 'right' : 'left' } })),
            itemStyle: { color: t.s2, borderRadius: 3 },
            label: {
              show: true,
              distance: 6,
              formatter: (p: { dataIndex: number }) => settingText(rev[p.dataIndex], 'high'),
              color: t.faint,
              fontSize: 10,
              fontFamily: t.mono,
            },
            markLine: {
              symbol: 'none',
              silent: true,
              data: [{ xAxis: 0 }],
              lineStyle: { color: t.muted },
              label: { show: false },
            },
          },
        ],
      }
    },
    [shown, m],
  )

  const caption = `Change in ${sentence(m.label)} (${m.unit}) when each setting moves across the range printed at its bar ends, all else fixed: ${describeDesign(design)}. Sorted by swing.`
  const csv = () =>
    toCsv(
      ['parameter', 'low setting', 'high setting', `at low (${m.unit})`, `at high (${m.unit})`, `swing (${m.unit})`],
      (bars ?? []).map((b) => [b.label, settingText(b, 'low'), settingText(b, 'high'), b.atLow, b.atHigh, b.swing]),
    )

  return (
    <FigureCard
      title={`What moves ${sentence(m.label)} the most`}
      caption={caption}
      filename={`tornado_${metric}`}
      csv={csv}
      busy={busy}
      controls={
        <>
          <MetricPicker value={metric} onChange={setMetric} />
          <label className="flex items-center gap-2 text-xs text-muted">
            Show
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} className={selectCls}>
              {[8, 12, 16, 24].map((c) => (
                <option key={c} value={c}>
                  top {c}
                </option>
              ))}
            </select>
          </label>
        </>
      }
    >
      <p className="mb-2 flex flex-wrap gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-series-1" aria-hidden /> at the low end of the range
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-series-2" aria-hidden /> at the high end
        </span>
      </p>
      <EChart build={build} height={Math.max(260, shown.length * 30 + 80)} ariaLabel={`Tornado chart of ${m.label}`} />
    </FigureCard>
  )
}

// ── page ────────────────────────────────────────────────────────────────

const TABS = [
  { id: '1d', label: '1-D sweep', blurb: 'One setting across a range' },
  { id: '2d', label: '2-D map', blurb: 'Two settings at once' },
  { id: 'tornado', label: 'Tornado', blurb: 'Which setting matters most' },
] as const

/** Lower-case a label for use mid-sentence, but leave acronyms and symbols (FiO₂, SNR) alone. */
function sentence(label: string) {
  const first = label.split(' ')[0]
  return /^[A-Z][a-z]+$/.test(first) ? label[0].toLowerCase() + label.slice(1) : label
}

/** Enough decimals that the colour-scale ends differ (two at least). */
function legendDigits(lo: number, hi: number) {
  const span = Math.abs(hi - lo) || Math.abs(hi) || 1
  return Math.min(5, Math.max(2, Math.ceil(-Math.log10(span)) + 1))
}

export default function Sweep() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('1d')
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-5">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Sweeps</h1>
        <p className="mt-1 max-w-prose text-muted">
          Vary one or two settings around the current design and see what happens to the error. Every figure states its ranges and
          fixed settings, and exports as a report-ready PNG or CSV.
        </p>
      </header>
      <div data-tour="sweep-tabs" role="tablist" aria-label="Sweep type" className="mb-4 flex gap-1 rounded-xl border border-line bg-panel p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={clsx(
              'min-h-11 flex-1 rounded-lg px-3 py-1.5 text-left transition-colors duration-150',
              tab === t.id ? 'bg-panel-2 text-fg' : 'text-muted hover:text-fg',
            )}
          >
            <span className="block text-sm font-medium">{t.label}</span>
            <span className="hidden text-xs text-faint sm:block">{t.blurb}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === '1d' && <Sweep1DView />}
        {tab === '2d' && <Sweep2DView />}
        {tab === 'tornado' && <TornadoView />}
      </div>
    </div>
  )
}
