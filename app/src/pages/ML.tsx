import { useCallback, useState } from 'react'
import { clsx } from 'clsx'
import { axisStyle, EChart, tooltipStyle, type Tokens } from '../components/charts/EChart'
import { Group, LocalSlider } from '../components/controls'
import { FigureCard } from '../components/FigureCard'
import { PRESETS } from '../data/presets'
import { compute, useAsyncJob } from '../lib/compute'
import { describeDesign, toCsv } from '../lib/describe'
import { fmt } from '../lib/format'
import { DEFAULT_ML, METHOD_LABEL, type Method, type MlResult, type MlSettings } from '../physics/mlLag'
import { useDesign } from '../state/design'

const METHODS: Method[] = ['raw', 'physics', 'learned', 'informed']

/** Colour per method: grey for nothing, white for physics, blue/amber for the two learned models. */
function colourOf(t: Tokens, m: Method) {
  return { raw: t.faint, physics: t.fg, learned: t.s2, informed: t.s1 }[m]
}
const SWATCH: Record<Method, string> = { raw: 'bg-faint', physics: 'bg-fg', learned: 'bg-series-2', informed: 'bg-series-1' }

function Legend() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      {METHODS.map((m) => (
        <span key={m} className="flex items-center gap-1.5">
          <span className={clsx('inline-block size-2.5 rounded-sm', SWATCH[m])} aria-hidden /> {METHOD_LABEL[m]}
        </span>
      ))}
    </p>
  )
}

function ScoreFigure({ r, s }: { r: MlResult; s: MlSettings }) {
  const design = useDesign((x) => x.design)
  const build = useCallback(
    (t: Tokens) => {
      const cats = [
        `Held-out breaths, ${s.trainLo}–${s.trainHi} L/min (training flows)`,
        `New breaths, ${s.testLo}–${s.testHi} L/min (never seen)`,
      ]
      return {
        grid: { left: 56, right: 24, top: 24, bottom: 56 },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          ...tooltipStyle(t),
          valueFormatter: (v: number) => `${fmt(v, 2)} pp`,
        },
        xAxis: {
          type: 'category',
          data: cats,
          axisLine: { lineStyle: { color: t.line } },
          axisTick: { show: false },
          axisLabel: { color: t.muted, fontFamily: t.body, fontSize: 12, interval: 0, width: 260, overflow: 'break' },
        },
        yAxis: { type: 'value', min: 0, ...axisStyle(t, 'FiO₂ error, RMS (pp)'), nameGap: 36 },
        series: METHODS.map((m) => ({
          name: METHOD_LABEL[m],
          type: 'bar',
          barMaxWidth: 34,
          barGap: '18%',
          data: [r.rms.inRange[m], r.rms.outRange[m]],
          itemStyle: { color: colourOf(t, m), borderRadius: [3, 3, 0, 0] },
          label: {
            show: true,
            position: 'top',
            color: t.muted,
            fontFamily: t.mono,
            fontSize: 9,
            formatter: (p: { value: number }) => fmt(p.value, 2),
          },
        })),
      }
    },
    [r, s],
  )
  const csv = () =>
    toCsv(
      ['method', 'in_range_pp', 'out_range_pp', 'in_range_K', 'out_range_K'],
      METHODS.map((m) => [
        METHOD_LABEL[m],
        r.rms.inRange[m].toFixed(4),
        r.rms.outRange[m].toFixed(4),
        r.rmsK.inRange[m].toFixed(4),
        r.rmsK.outRange[m].toFixed(4),
      ]),
    )
  return (
    <FigureCard
      title="Does the learned correction beat the physics one?"
      filename="ml_lag_scores"
      csv={csv}
      caption={`RMS FiO₂ error over every reading of simulated ventilator breaths, for four ways of correcting the thermistor lag. Models trained on ${s.runs} runs (${r.samples.train.toLocaleString('en-US')} readings) with peak flow ${s.trainLo}–${s.trainHi} L/min, ridge λ = 10^${s.log10Lambda}, ${s.lags} past slopes. Left: new breaths at the training flows; right: breaths at ${s.testLo}–${s.testHi} L/min, outside the training data. Design: ${describeDesign(design, ['fio2', 'flowLpm', 'tempC'])}.`}
      controls={<Legend />}
    >
      <EChart
        build={build}
        height={320}
        ariaLabel="RMS FiO2 error for four lag corrections, inside and outside the training flows"
      />
    </FigureCard>
  )
}

function TraceFigure({ r, s }: { r: MlResult; s: MlSettings }) {
  const build = useCallback(
    (t: Tokens) => ({
      grid: { left: 56, right: 24, top: 20, bottom: 44 },
      tooltip: { trigger: 'axis', ...tooltipStyle(t), valueFormatter: (v: number) => `${fmt(v, 2)} %` },
      xAxis: {
        type: 'value',
        min: r.trace.t[0],
        max: r.trace.t.at(-1),
        ...axisStyle(t, 'time (s)'),
        axisLabel: { ...axisStyle(t).axisLabel, formatter: (v: number) => fmt(v, 0) },
      },
      yAxis: { type: 'value', scale: true, ...axisStyle(t, 'FiO₂ (%)'), nameGap: 36 },
      series: [
        ...METHODS.map((m) => ({
          name: METHOD_LABEL[m],
          type: 'line',
          symbol: 'none',
          data: r.trace.t.map((x, i) => [x, r.trace.series[m][i]]),
          lineStyle: { color: colourOf(t, m), width: m === 'informed' ? 1.75 : 1, opacity: m === 'physics' ? 0.7 : 1 },
        })),
        {
          name: 'true FiO₂',
          type: 'line',
          symbol: 'none',
          data: r.trace.t.map((x, i) => [x, r.trace.truth[i]]),
          lineStyle: { color: t.fg, width: 1, type: 'dashed' as const },
        },
      ],
    }),
    [r],
  )
  const csv = () =>
    toCsv(
      ['t_s', 'fio2_true_pct', ...METHODS.map((m) => `${m}_pct`)],
      r.trace.t.map((x, i) => [
        x.toFixed(3),
        r.trace.truth[i].toFixed(4),
        ...METHODS.map((m) => r.trace.series[m][i].toFixed(4)),
      ]),
    )
  return (
    <FigureCard
      title="One unseen run at high flow"
      filename="ml_lag_trace"
      csv={csv}
      caption={`FiO₂ read by each correction over the last 8 s of a test run at ${s.testLo}–${s.testHi} L/min peak flow, outside the training flows. Dashed: true FiO₂.`}
      controls={<Legend />}
    >
      <EChart build={build} height={300} ariaLabel="FiO2 reading of each correction over one unseen high-flow run" />
    </FigureCard>
  )
}

function WeightsCard({ r, s }: { r: MlResult; s: MlSettings }) {
  const max = Math.max(...r.weights.learned.map(Math.abs), ...r.weights.informed.map(Math.abs), 1e-9)
  const Bar = ({ v, cls }: { v: number; cls: string }) => (
    <span className="relative block h-2 rounded-full bg-line">
      <span
        className={clsx('absolute top-0 h-2 rounded-full', cls)}
        style={{ left: v >= 0 ? '50%' : `${50 - (Math.abs(v) / max) * 50}%`, width: `${(Math.abs(v) / max) * 50}%` }}
      />
    </span>
  )
  return (
    <section className="rounded-panel border border-line bg-panel p-4">
      <h2 className="font-display text-lg font-semibold tracking-tight">What the models learned</h2>
      <p className="mt-1 text-sm text-muted">
        The data-only model's slope weights add up to an effective τ of{' '}
        <span className="font-mono text-fg">{fmt(r.learnedTau, 2)} s</span>. The real bead's τ was{' '}
        <span className="font-mono text-fg">
          {fmt(r.tauTrain[0], 1)}–{fmt(r.tauTrain[1], 1)} s
        </span>{' '}
        in training and{' '}
        <span className="font-mono text-fg">
          {fmt(r.tauTest[0], 1)}–{fmt(r.tauTest[1], 1)} s
        </span>{' '}
        in the high-flow test. It learned one average τ, so it over-corrects when the gas moves faster. The physics-informed model
        multiplies each slope by τ̂(flow) first, so the same weights hold at any flow and carry over to new ones.
      </p>
      <div className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {(['learned', 'informed'] as const).map((m) => (
          <div key={m}>
            <p className="mb-1 text-xs text-faint">{METHOD_LABEL[m]}: weight on each past slope (newest first)</p>
            <ul className="grid gap-1">
              {r.weights[m].map((w, i) => (
                <li key={i} className="grid grid-cols-[60px_1fr_56px] items-center gap-2 text-xs">
                  <span className="font-mono whitespace-nowrap text-faint">−{i * 100} ms</span>
                  <Bar v={w} cls={m === 'learned' ? 'bg-series-2' : 'bg-series-1'} />
                  <span className="text-right font-mono tabular text-muted">{fmt(w, 2)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-right font-mono text-xs text-muted">
              sum{' '}
              {fmt(
                r.weights[m].reduce((a, b) => a + b, 0),
                2,
              )}{' '}
              {m === 'learned' ? 's' : '× τ̂'}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-faint">
        Slopes are taken every 100 ms after a 0.2 s low-pass, the same filter the physics correction uses. {s.lags} slopes plus
        the measured flow and a constant.
      </p>
    </section>
  )
}

export default function ML() {
  const design = useDesign((x) => x.design)
  const presetId = useDesign((x) => x.presetId)
  const [s, setS] = useState<MlSettings>(DEFAULT_ML)
  const patch = (p: Partial<MlSettings>) => setS((x) => ({ ...x, ...p }))
  const { data: r, busy } = useAsyncJob(() => compute().runMlExperiment(design, s), [design, s], 300)
  const name = presetId ? PRESETS.find((p) => p.id === presetId)!.name : 'Custom design'

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <header className="mb-5">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">ML corner</h1>
        <p className="mt-1 max-w-prose text-muted">
          Thermistor lag is the largest error in our design. Can a model learned from data correct it better than the physics
          correction T + τ(flow)·dT/dt? Both are trained and tested on simulated ventilator breaths; the test that matters is at
          flows the model has never seen.
        </p>
      </header>
      <div className="grid gap-4 lg:grid-cols-[300px_1fr] [&>*]:min-w-0">
        <aside className="self-start rounded-panel border border-line bg-panel lg:sticky lg:top-20">
          <Group title="Training data">
            <LocalSlider
              label="Peak flow from"
              value={s.trainLo}
              min={5}
              max={Math.min(115, s.trainHi - 5)}
              step={5}
              unit="L/min"
              onChange={(v) => patch({ trainLo: v })}
            />
            <LocalSlider
              label="Peak flow to"
              value={s.trainHi}
              min={s.trainLo + 5}
              max={120}
              step={5}
              unit="L/min"
              onChange={(v) => patch({ trainHi: v })}
            />
            <LocalSlider
              label="Training runs (24 s each)"
              value={s.runs}
              min={4}
              max={40}
              step={1}
              onChange={(v) => patch({ runs: v })}
            />
          </Group>
          <Group title="Model">
            <LocalSlider
              label="Past slopes used"
              value={s.lags}
              min={1}
              max={10}
              step={1}
              hint="How much of the reading's history the model sees, 100 ms apart."
              onChange={(v) => patch({ lags: v })}
            />
            <LocalSlider
              label="Ridge penalty, log₁₀ λ"
              value={s.log10Lambda}
              min={-6}
              max={1}
              step={0.5}
              hint="Larger λ keeps the weights small: less overfitting, more bias."
              onChange={(v) => patch({ log10Lambda: v })}
            />
          </Group>
          <Group title="Unseen test">
            <LocalSlider
              label="Peak flow from"
              value={s.testLo}
              min={5}
              max={Math.min(115, s.testHi - 5)}
              step={5}
              unit="L/min"
              onChange={(v) => patch({ testLo: v })}
            />
            <LocalSlider
              label="Peak flow to"
              value={s.testHi}
              min={s.testLo + 5}
              max={120}
              step={5}
              unit="L/min"
              onChange={(v) => patch({ testHi: v })}
            />
            <p className="pb-1 text-xs text-faint">Sensor: {name}. Change it in the Lab.</p>
          </Group>
        </aside>
        <div className="grid gap-4 [&>*]:min-w-0">
          {!r ? (
            <div className="grid h-72 place-items-center rounded-panel border border-line bg-panel font-mono text-sm text-faint">
              training…
            </div>
          ) : (
            <>
              <section
                aria-label="Summary"
                className={clsx('grid gap-3 rounded-panel border border-line bg-panel p-4 sm:grid-cols-4', busy && 'opacity-60')}
              >
                {METHODS.map((m) => (
                  <div key={m}>
                    <p className="flex items-center gap-1.5 text-[11px] text-faint">
                      <span className={clsx('inline-block size-2 rounded-sm', SWATCH[m])} aria-hidden /> {METHOD_LABEL[m]}
                    </p>
                    <p className="font-mono text-lg tabular text-fg">
                      {fmt(r.rms.outRange[m], 2)} <span className="text-xs text-faint">pp unseen</span>
                    </p>
                    <p className="font-mono text-xs tabular text-muted">{fmt(r.rms.inRange[m], 2)} pp at training flows</p>
                  </div>
                ))}
              </section>
              <ScoreFigure r={r} s={s} />
              <WeightsCard r={r} s={s} />
              <TraceFigure r={r} s={s} />
              <section className="rounded-panel border border-line bg-panel p-4 text-sm leading-relaxed text-muted">
                <h2 className="font-display text-lg font-semibold tracking-tight text-fg">What this shows</h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-5">
                  <li>
                    At the flows it was trained on, a learned filter can beat the physics correction, mostly because it also
                    learns how much to smooth the noisy slope.
                  </li>
                  <li>
                    Outside those flows the data-only model degrades: it learned one τ, but τ depends on flow. The physics
                    correction does not care, because τ(flow) is built in.
                  </li>
                  <li>
                    Giving the model the physics (each slope scaled by τ̂ from the datasheet and the cooling law) keeps the learned
                    gain and the extrapolation. For a sensor we have to trust at any flow, the physics stays in the loop.
                  </li>
                  <li>
                    All data here is simulated. A real model would be trained on bench data against a reference oxygen analyser.
                  </li>
                </ul>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
