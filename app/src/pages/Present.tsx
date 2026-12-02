import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { clsx } from 'clsx'
import { ArrowLeft, ArrowRight, Maximize, X } from 'lucide-react'
import { BUDGET, CLINICAL, M2 } from '../data/presets'
import { compute, useAsyncJob } from '../lib/compute'
import { fmt, signed } from '../lib/format'
import { DEFAULT_BREATH, simulateBreath } from '../physics/breath'
import { rssWaterfall } from '../physics/budgetView'
import { DRY_AIR, gasOf, speedOfSound } from '../physics/gas'
import { recommend } from '../physics/parts'
import { context, evaluate, TIER_PP } from '../physics/sensor'
import { cycleSkipView } from '../physics/signalView'
import { Race } from './Landing'

/**
 * Presentation mode for the class demo: one idea per scene, arrow keys to
 * move, every number computed live from the same model as the rest of the
 * studio.
 */

const SITE = 'alithegoat9.github.io/FiO2-Studio'

function Big({ children, tone }: { children: ReactNode; tone?: string }) {
  return (
    <p className={clsx('font-mono text-[clamp(3rem,9vw,7rem)] leading-none font-medium tabular', tone ?? 'text-fg')}>
      {children}
    </p>
  )
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-mono text-sm tracking-wider text-sound uppercase">{children}</p>
}

function Title({ children }: { children: ReactNode }) {
  return (
    <h2 className="max-w-5xl font-display text-[clamp(2.2rem,5.5vw,4.5rem)] leading-[1.02] font-semibold tracking-tight text-balance">
      {children}
    </h2>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <p className="max-w-3xl text-[clamp(1rem,1.6vw,1.35rem)] leading-relaxed text-muted">{children}</p>
}

function Bars({ rows, max }: { rows: { label: string; value: number; tone: string; text: string }[]; max: number }) {
  return (
    <ul className="grid w-full max-w-4xl gap-3">
      {rows.map((r) => (
        <li
          key={r.label}
          className="grid grid-cols-[minmax(0,14rem)_1fr_6rem] items-center gap-4 text-[clamp(0.9rem,1.4vw,1.15rem)]"
        >
          <span className="truncate text-muted">{r.label}</span>
          <span className="h-3 rounded-full bg-line">
            <span
              className={clsx('block h-3 rounded-full', r.tone)}
              style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }}
            />
          </span>
          <span className="text-right font-mono tabular text-fg">{r.text}</span>
        </li>
      ))}
    </ul>
  )
}

export default function Present() {
  const navigate = useNavigate()
  const [i, setI] = useState(0)

  // ── live numbers ──
  const m2 = useMemo(() => evaluate(M2), [])
  const cl = useMemo(() => evaluate(CLINICAL), [])
  const steps = useMemo(() => rssWaterfall(m2.budget), [m2])
  const cAir = speedOfSound(DRY_AIR, 20)
  const c60 = speedOfSound(gasOf({ fio2: 0.6, source: 'pure', rh: 0, tempC: 20, pressureKPa: 101.325 }), 20)
  const ctx = m2.ctx
  const nsPerPp = useMemo(() => {
    const t = (f: number) => (0.1 / speedOfSound(gasOf({ ...M2, fio2: f }), M2.tempC)) * 1e9
    return (t(0.605) - t(0.595)) / 1
  }, [])
  const skip = useMemo(() => cycleSkipView(context(BUDGET), 0.5), [])
  const breathM2 = useMemo(() => simulateBreath(M2, DEFAULT_BREATH).stats, [])
  const breathCl = useMemo(() => simulateBreath(CLINICAL, DEFAULT_BREATH).stats, [])
  const { data: scan } = useAsyncJob(() => compute().scanBuilds(M2, false), [], 0)
  const builds = useMemo(() => {
    if (!scan) return null
    const valid = scan.filter((r) => r.valid)
    const clean = valid.filter((r) => r.warnings.length === 0)
    const pick = recommend(clean, 1500, TIER_PP.clinical).pick ?? recommend(valid, 1500, TIER_PP.clinical).pick
    const local = recommend(
      valid.filter((r) => r.egyptOnly),
      6000,
      TIER_PP.prototype,
      'accurate',
    ).pick
    return { pick, local, n: scan.length }
  }, [scan])

  const scenes: { key: string; body: ReactNode }[] = [
    {
      key: 'title',
      body: (
        <>
          <Eyebrow>EZVent · ultrasonic FiO₂ + flow sensor · Milestone 3</Eyebrow>
          <Title>
            Oxygen slows sound down. <span className="text-muted">We measure by how much.</span>
          </Title>
          <div className="w-full max-w-4xl">
            <Race ratio={cAir / c60} />
          </div>
          <Note>
            Air: <span className="font-mono text-fg">{fmt(cAir, 1)} m/s</span>. 60 % O₂:{' '}
            <span className="font-mono text-fg">{fmt(c60, 1)} m/s</span>. The bottom pulse is that much later at the far end.
          </Note>
        </>
      ),
    },
    {
      key: 'principle',
      body: (
        <>
          <Eyebrow>The measurement</Eyebrow>
          <Title>Two transit times give both the gas and the flow.</Title>
          <div className="grid w-full max-w-5xl gap-6 sm:grid-cols-3">
            <div>
              <Big>{fmt(ctx.transit * 1e6, 0)}</Big>
              <Note>µs to cross 100 mm</Note>
            </div>
            <div>
              <Big tone="text-oxygen">{fmt(nsPerPp, 0)}</Big>
              <Note>ns per point of FiO₂</Note>
            </div>
            <div>
              <Big tone="text-flow">{fmt(ctx.dtFlow * 1e9, 0)}</Big>
              <Note>ns up/down difference at 30 L/min</Note>
            </div>
          </div>
          <Note>
            The sum of 1/t gives the speed of sound, hence the oxygen. The difference gives the flow. One point of FiO₂ is a few
            hundred nanoseconds, so timing is not the hard part. Temperature is.
          </Note>
        </>
      ),
    },
    {
      key: 'm2',
      body: (
        <>
          <Eyebrow>Our Milestone 2 design</Eyebrow>
          <Title>
            ±{fmt(m2.budget.totalPp, 2)} pp. <span className="text-muted">Prototype target met; clinical missed.</span>
          </Title>
          <Bars
            max={Math.max(...steps.slice(0, 5).map((s) => Math.abs(s.pp)))}
            rows={steps.slice(0, 5).map((s) => ({
              label: s.label,
              value: Math.abs(s.pp),
              tone: s.kind === 'random' ? 'bg-series-1' : 'bg-series-2',
              text: `${fmt(Math.abs(s.pp), 2)} pp`,
            }))}
          />
          <Note>
            {steps[0].label} alone is {fmt(steps[0].share * 100, 0)} % of the error variance. The epoxy bead takes{' '}
            {fmt(ctx.tau, 1)} s to follow the gas at 30 L/min, and 1 K of temperature error is about 2.6 points of FiO₂.
          </Note>
        </>
      ),
    },
    {
      key: 'skip',
      body: (
        <>
          <Eyebrow>Why cross-correlation</Eyebrow>
          <Title>A cheap threshold detector can jump a whole cycle.</Title>
          <div className="grid w-full max-w-5xl gap-6 sm:grid-cols-3">
            <div>
              <Big tone="text-alarm">{fmt(skip.jumpUs, 1)}</Big>
              <Note>µs jump when the echo is 50 % weaker</Note>
            </div>
            <div>
              <Big tone="text-alarm">{signed(skip.fio2Pp, 0)}</Big>
              <Note>pp of FiO₂ from that one jump</Note>
            </div>
            <div>
              <Big tone="text-flow">{fmt(Math.abs(skip.xcorrShiftNs), 1)}</Big>
              <Note>ns: cross-correlation on the same records</Note>
            </div>
          </div>
          <Note>
            The low-cost build times the first crossing of a fixed threshold. Correlating the whole burst does not depend on the
            amplitude, which is why the F411 runs cross-correlation.
          </Note>
        </>
      ),
    },
    {
      key: 'clinical',
      body: (
        <>
          <Eyebrow>The upgrade path</Eyebrow>
          <Title>
            Fix the temperature, not the timing: <span className="text-flow">±{fmt(cl.budget.totalPp, 2)} pp.</span>
          </Title>
          <ul className="grid max-w-4xl gap-2 text-[clamp(1rem,1.6vw,1.35rem)] text-muted">
            <li>
              Glass-bead NTC, 0.8 mm: τ {fmt(cl.ctx.tau, 1)} s instead of {fmt(ctx.tau, 1)} s
            </li>
            <li>Software lag compensation T + τ(flow)·dT/dt</li>
            <li>Aluminium tube with length compensation (α 23 instead of 68 ppm/K)</li>
            <li>Pulsed excitation: self-heating 0.003 mW instead of 0.27 mW</li>
            <li>Humidity, argon and k(Re) flow corrections</li>
          </ul>
          <Note>Same transducers, same microcontroller, same timing. The clinical ±2 pp target is met with room to spare.</Note>
        </>
      ),
    },
    {
      key: 'breath',
      body: (
        <>
          <Eyebrow>In a real breath</Eyebrow>
          <Title>Breath-averaged FiO₂ error over ventilator breaths.</Title>
          <Bars
            max={Math.max(breathM2.breathRawPp, 1)}
            rows={[
              {
                label: 'Milestone 2, raw',
                value: breathM2.breathRawPp,
                tone: 'bg-series-2',
                text: `${fmt(breathM2.breathRawPp, 2)} pp`,
              },
              {
                label: 'Milestone 2, lag-comp.',
                value: breathM2.breathCompPp,
                tone: 'bg-series-1',
                text: `${fmt(breathM2.breathCompPp, 2)} pp`,
              },
              {
                label: 'Clinical, lag-comp.',
                value: breathCl.breathCompPp,
                tone: 'bg-flow',
                text: `${fmt(breathCl.breathCompPp, 2)} pp`,
              },
            ]}
          />
          <Note>
            {DEFAULT_BREATH.rrBpm} breaths/min, {DEFAULT_BREATH.peakLpm} L/min peak, gas swinging {DEFAULT_BREATH.tempInspC}–
            {DEFAULT_BREATH.tempExpC} °C. Every reading inside the breath swings by ±{fmt(breathM2.rmsRawPp, 1)} pp on the M2
            bead; the breath average is what a ventilator shows.
          </Note>
        </>
      ),
    },
    {
      key: 'build',
      body: (
        <>
          <Eyebrow>Build one in Egypt</Eyebrow>
          <Title>
            {builds?.pick ? (
              <>
                {fmt(builds.pick.costEgp, 0)} EGP for ±{fmt(builds.pick.errorPp, 2)} pp.
              </>
            ) : (
              'Testing every combination of parts…'
            )}
          </Title>
          {builds && (
            <Note>
              {builds.n.toLocaleString('en-US')} combinations of real parts tested. The cheapest warning-free build under 1,500
              EGP that meets ±{TIER_PP.clinical} pp is recommended above.{' '}
              {builds.local && (
                <>
                  With Egyptian stock only, the best is ±{fmt(builds.local.errorPp, 2)} pp for {fmt(builds.local.costEgp, 0)} EGP.
                </>
              )}
            </Note>
          )}
        </>
      ),
    },
    {
      key: 'end',
      body: (
        <>
          <Eyebrow>Try it</Eyebrow>
          <Title>Every number in this talk is a slider you can move.</Title>
          <p className="font-mono text-[clamp(1.2rem,3vw,2.4rem)] text-sound">{SITE}</p>
          <Note>Lab · Signal · Sweeps · Error budget · Build · Breath · Compare · ML · Theory</Note>
        </>
      ),
    },
  ]

  const last = scenes.length - 1
  const go = useCallback((n: number) => setI(Math.max(0, Math.min(last, n))), [last])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault()
        go(i + 1)
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(i - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(last)
      else if (e.key === 'Escape' && !document.fullscreenElement) navigate('/lab')
      else if (e.key === 'f' || e.key === 'F') toggleFull()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [i, go, last, navigate])

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-bg"
      role="region"
      aria-roledescription="presentation"
      aria-label="FiO2 Studio presentation"
    >
      <div className="flex items-center justify-between gap-3 px-5 py-3 text-sm text-faint">
        <span className="font-mono">
          {i + 1} / {scenes.length}
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={toggleFull}
            aria-label="Full screen (F)"
            title="Full screen (F)"
            className="grid size-10 place-items-center rounded-lg hover:text-fg"
          >
            <Maximize className="size-4" aria-hidden />
          </button>
          <button
            onClick={() => navigate('/lab')}
            aria-label="Leave the presentation (Esc)"
            title="Leave (Esc)"
            className="grid size-10 place-items-center rounded-lg hover:text-fg"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <div className="relative flex-1 overflow-y-auto">
        <section
          key={scenes[i].key}
          aria-live="polite"
          className="scene-in mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-8 px-6 py-8 sm:px-10"
        >
          {scenes[i].body}
        </section>
      </div>
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <button
          onClick={() => go(i - 1)}
          disabled={i === 0}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-5 text-sm text-fg disabled:opacity-30"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back
        </button>
        <div className="flex gap-1.5" aria-hidden>
          {scenes.map((s, j) => (
            <button
              key={s.key}
              tabIndex={-1}
              onClick={() => go(j)}
              className={clsx(
                'h-1.5 rounded-full transition-all duration-300',
                j === i ? 'w-6 bg-sound' : 'w-1.5 bg-line hover:bg-faint',
              )}
            />
          ))}
        </div>
        <button
          onClick={() => go(i + 1)}
          disabled={i === last}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-fg px-5 text-sm font-medium text-bg disabled:opacity-30"
        >
          Next <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}

function toggleFull() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen?.().catch(() => {})
}
