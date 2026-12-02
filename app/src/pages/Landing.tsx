import { Link } from 'react-router-dom'
import { speedOfSoundBinary } from '../physics/constants'

/**
 * Phase 0 landing: the thesis line and the two numbers it rests on.
 * Phase 7 replaces the static numbers with the "raise the oxygen" slider
 * and the 3D chamber.
 */
export default function Landing() {
  const cAir = speedOfSoundBinary(0.2095, 20)
  const cO2 = speedOfSoundBinary(1, 20)
  return (
    <section className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6 sm:py-24">
      <p className="font-mono text-xs tracking-wide text-sound uppercase">
        EZVent · ultrasonic FiO₂ + flow sensor
      </p>
      <h1 className="max-w-4xl font-display text-[clamp(2.6rem,7vw,5.5rem)] leading-[0.95] font-semibold tracking-tight text-balance">
        Oxygen slows sound down.
        <span className="text-muted"> We measure by how much.</span>
      </h1>
      <dl className="grid max-w-xl grid-cols-2 gap-px overflow-hidden rounded-panel border border-line bg-line">
        <div className="bg-panel p-5">
          <dt className="text-sm text-muted">Sound in air, 20 °C</dt>
          <dd className="mt-1 font-mono text-3xl tabular">
            {cAir.toFixed(1)} <span className="text-base text-faint">m/s</span>
          </dd>
        </div>
        <div className="bg-panel p-5">
          <dt className="text-sm text-muted">Sound in pure O₂, 20 °C</dt>
          <dd className="mt-1 font-mono text-3xl tabular">
            {cO2.toFixed(1)} <span className="text-base text-faint">m/s</span>
          </dd>
        </div>
      </dl>
      <div>
        <Link
          to="/lab"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-fg px-6 font-medium text-bg transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.97]"
        >
          Enter the lab →
        </Link>
      </div>
    </section>
  )
}
