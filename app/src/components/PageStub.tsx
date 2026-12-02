interface PageStubProps {
  title: string
  blurb: string
  phase: string
}

/** Placeholder body for pages that are built in later phases. */
export function PageStub({ title, blurb, phase }: PageStubProps) {
  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <p className="font-mono text-xs tracking-wide text-faint uppercase">{phase}</p>
      <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">
        {title}
      </h1>
      <p className="mt-3 max-w-prose text-lg text-muted">{blurb}</p>
      <div className="mt-10 grid h-72 place-items-center rounded-panel border border-dashed border-line bg-panel">
        <span className="font-mono text-sm text-faint">[ built in {phase.toLowerCase()} ]</span>
      </div>
    </section>
  )
}
