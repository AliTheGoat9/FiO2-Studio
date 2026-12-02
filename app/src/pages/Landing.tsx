import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useTour } from '../components/Tour'
import { fmt } from '../lib/format'
import { DRY_AIR, gasOf, speedOfSound } from '../physics/gas'
import { routes } from '../routes'

const T_C = 20
const L_MM = 100
/** Slow-motion factor for the race: the air pulse takes this long on screen, s. */
const AIR_SCREEN_S = 2.2

function cOf(fio2: number) {
  return speedOfSound(gasOf({ fio2, source: 'pure', rh: 0, tempC: T_C, pressureKPa: 101.325 }), T_C)
}

/**
 * Two pulses cross the same 100 mm tube: one through air, one through the
 * chosen gas. Time is slowed about ten-thousand-fold; the gap at the far end
 * is the real ratio of the two transit times.
 */
function Race({ ratio }: { ratio: number }) {
  const air = useRef<SVGCircleElement>(null)
  const gas = useRef<SVGCircleElement>(null)
  const gasRing = useRef<SVGCircleElement>(null)
  const ratioRef = useRef(ratio)
  ratioRef.current = ratio

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const place = (el: SVGCircleElement | null, f: number) => el?.setAttribute('cx', String(40 + 720 * Math.min(1, f)))
    if (reduce) {
      // A still frame: the moment the air pulse arrives.
      place(air.current, 1)
      place(gas.current, 1 / ratioRef.current)
      place(gasRing.current, 1 / ratioRef.current)
      return
    }
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const period = AIR_SCREEN_S * ratioRef.current + 0.9
      const t = ((now - t0) / 1000) % period
      place(air.current, t / AIR_SCREEN_S)
      const g = t / (AIR_SCREEN_S * ratioRef.current)
      place(gas.current, g)
      place(gasRing.current, g)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [ratio])

  return (
    <svg
      viewBox="0 0 800 150"
      className="w-full"
      role="img"
      aria-label={`Race across ${L_MM} mm: the pulse in oxygen-rich gas arrives ${fmt((ratio - 1) * 100, 1)} % later than in air.`}
    >
      {/* tube */}
      <rect x="20" y="20" width="760" height="110" rx="55" fill="var(--panel)" stroke="var(--line)" />
      <line x1="40" y1="52" x2="760" y2="52" stroke="var(--line)" strokeDasharray="2 6" />
      <line x1="40" y1="100" x2="760" y2="100" stroke="var(--line)" strokeDasharray="2 6" />
      {/* transducers */}
      <rect x="24" y="36" width="10" height="80" rx="3" fill="var(--faint)" />
      <rect x="766" y="36" width="10" height="80" rx="3" fill="var(--faint)" />
      <text x="48" y="44" fill="var(--muted)" fontSize="12" fontFamily="Figtree, sans-serif">
        air
      </text>
      <text x="48" y="124" fill="var(--muted)" fontSize="12" fontFamily="Figtree, sans-serif">
        your gas
      </text>
      <circle ref={air} cx="40" cy="52" r="9" fill="var(--sound)" />
      <circle ref={gasRing} cx="40" cy="100" r="16" fill="var(--oxygen)" opacity="0.18" />
      <circle ref={gas} cx="40" cy="100" r="9" fill="var(--oxygen)" />
    </svg>
  )
}

export default function Landing() {
  const [fio2, setFio2] = useState(0.6)
  const startTour = useTour((s) => s.start)
  const cAir = useMemo(() => speedOfSound(DRY_AIR, T_C), [])
  const c = useMemo(() => cOf(fio2), [fio2])
  const tAir = (L_MM / 1000 / cAir) * 1e6
  const tGas = (L_MM / 1000 / c) * 1e6
  // Timing change per percentage point of FiO₂ at this point.
  const nsPerPp = useMemo(() => {
    const h = 0.005
    const a = (L_MM / 1000 / cOf(Math.min(1, fio2 + h))) * 1e9
    const b = (L_MM / 1000 / cOf(Math.max(0.21, fio2 - h))) * 1e9
    return (a - b) / ((Math.min(1, fio2 + h) - Math.max(0.21, fio2 - h)) * 100)
  }, [fio2])
  const pct = ((fio2 - 0.21) / 0.79) * 100

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <section className="flex flex-col gap-8 py-14 sm:py-20">
        <p className="font-mono text-xs tracking-wide text-sound uppercase">EZVent · ultrasonic FiO₂ + flow sensor</p>
        <h1 className="max-w-4xl font-display text-[clamp(2.6rem,7vw,5.5rem)] leading-[0.95] font-semibold tracking-tight text-balance">
          Oxygen slows sound down.
          <span className="text-muted"> We measure by how much.</span>
        </h1>

        <div className="rounded-panel border border-line bg-panel/60 p-4 sm:p-6">
          <label htmlFor="fio2" className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm text-muted">Raise the oxygen</span>
            <output htmlFor="fio2" className="font-mono text-2xl tabular text-oxygen">
              {fmt(fio2 * 100, 0)} % O₂
            </output>
          </label>
          <div className="relative mt-2 h-7">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
              <div className="h-full rounded-full bg-oxygen/70" style={{ width: `${pct}%` }} />
            </div>
            <input
              id="fio2"
              type="range"
              min={0.21}
              max={1}
              step={0.01}
              value={fio2}
              onChange={(e) => setFio2(Number(e.target.value))}
              aria-valuetext={`${fmt(fio2 * 100, 0)} percent oxygen`}
              className="param-range absolute inset-0 w-full cursor-pointer appearance-none bg-transparent"
            />
          </div>
          <div className="mt-4">
            <Race ratio={tGas / tAir} />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted">Speed of sound</dt>
              <dd className="font-mono text-xl tabular">
                {fmt(c, 1)} <span className="text-sm text-faint">m/s</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Transit over {L_MM} mm</dt>
              <dd className="font-mono text-xl tabular">
                {fmt(tGas, 2)} <span className="text-sm text-faint">µs</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Later than air</dt>
              <dd className="font-mono text-xl tabular">
                {fmt(tGas - tAir, 2)} <span className="text-sm text-faint">µs</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">One point of FiO₂ is</dt>
              <dd className="font-mono text-xl tabular">
                {fmt(nsPerPp, 0)} <span className="text-sm text-faint">ns</span>
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-faint">
            Dry gas at {T_C} °C, pure O₂ blended into air. Time in the race is slowed about ten-thousand-fold; the gap at the far
            end is real. A 1 K error in the gas temperature shifts c as much as about 2.6 points of FiO₂, which is why temperature
            sensing dominates the error budget.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/lab"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-fg px-6 font-medium text-bg transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.97]"
          >
            Enter the lab <ArrowRight className="size-4" aria-hidden />
          </Link>
          <button
            onClick={startTour}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-6 text-fg transition-colors hover:border-faint"
          >
            Take the 1-minute tour
          </button>
        </div>
      </section>

      <section aria-label="What is inside" className="grid gap-3 pb-16 sm:grid-cols-2 lg:grid-cols-3">
        {routes
          .filter((r) => r.core || r.path === '/theory')
          .map((r) => (
            <Link
              key={r.path}
              to={r.path}
              className="group rounded-panel border border-line bg-panel p-4 transition-colors hover:border-faint"
            >
              <span className="flex items-center justify-between font-display text-lg font-semibold tracking-tight text-fg">
                {r.label}
                <ArrowRight
                  className="size-4 text-faint transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-fg"
                  aria-hidden
                />
              </span>
              <span className="mt-1 block text-sm text-muted">{r.blurb}</span>
            </Link>
          ))}
      </section>
    </div>
  )
}
