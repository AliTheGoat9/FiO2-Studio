import { clsx } from 'clsx'
import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react'
import { fmt, signed } from '../lib/format'
import { useTween } from '../lib/useTween'
import { TIER_PP, type Evaluation, type Tier } from '../physics/sensor'
import type { ValidityIssue } from '../physics/types'

function Num({ value, decimals = 1, className }: { value: number; decimals?: number; className?: string }) {
  const v = useTween(value)
  return <span className={clsx('font-mono tabular', className)}>{fmt(v, decimals)}</span>
}

function TierBadge({ tier, pass }: { tier: Tier; pass: boolean }) {
  const Icon = pass ? CircleCheck : CircleX
  return (
    <div
      className={clsx(
        'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs',
        pass ? 'border-flow/30 text-flow' : 'border-alarm/50 bg-alarm/10 text-alarm',
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span>
        <span className="capitalize">{tier}</span> ±{TIER_PP[tier]} pp · {pass ? 'pass' : 'fail'}
      </span>
    </div>
  )
}

function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1" title={hint}>
      <dt className="min-w-0 text-xs leading-snug text-muted">{label}</dt>
      <dd className="shrink-0 text-sm whitespace-nowrap text-fg">{children}</dd>
    </div>
  )
}

function Unit({ children }: { children: React.ReactNode }) {
  return <span className="ml-1 text-xs text-faint">{children}</span>
}

export function Readouts({ ev }: { ev: Evaluation }) {
  const { ctx, budget, flow } = ev
  const d = ctx.d
  const top = [...budget.contributions].sort((a, b) => Math.abs(b.pp) - Math.abs(a.pp)).slice(0, 5)
  const maxPp = Math.max(0.01, ...top.map((c) => Math.abs(c.pp)))

  return (
    <div className="flex flex-col gap-4">
      {/* Headline: what the sensor reads */}
      <section aria-label="FiO2 reading" className="rounded-panel border border-line bg-panel p-4">
        <p className="font-mono text-[11px] tracking-wider text-faint uppercase">FiO₂ reads</p>
        <p className="mt-1 flex items-baseline gap-1">
          <Num value={ev.readFio2 * 100} className="text-5xl leading-none text-oxygen" />
          <span className="text-lg text-faint">%</span>
        </p>
        <p className="mt-2 text-xs text-muted">
          true <span className="font-mono text-fg">{fmt(d.fio2 * 100, 1)} %</span> · bias{' '}
          <span className="font-mono text-fg">{signed(budget.biasPp, 2)} pp</span>
        </p>
        <div className="mt-4 flex items-baseline justify-between border-t border-line pt-3">
          <span className="text-xs text-muted">Total error (RSS)</span>
          <span>
            <Num value={budget.totalPp} decimals={2} className="text-2xl" />
            <Unit>pp</Unit>
          </span>
        </div>
        <p className="mt-0.5 text-right text-xs text-faint">
          random ±{fmt(budget.randomPp, 2)} · worst case {fmt(budget.worstPp, 2)} pp
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <TierBadge tier="prototype" pass={ev.pass.prototype} />
          <TierBadge tier="clinical" pass={ev.pass.clinical} />
        </div>
      </section>

      {/* Largest error sources */}
      <section aria-label="Largest error sources" className="rounded-panel border border-line bg-panel p-4">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[11px] tracking-wider text-faint uppercase">Largest sources</p>
          <p className="flex gap-3 text-[11px] text-muted">
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-sm bg-series-1" aria-hidden /> random
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-sm bg-series-2" aria-hidden /> bias
            </span>
          </p>
        </div>
        <ul className="mt-2 space-y-2">
          {top.map((c) => (
            <li key={c.id} title={c.note}>
              <div className="flex justify-between text-xs">
                <span className="text-muted">{c.label}</span>
                <span className="font-mono text-fg tabular">{fmt(Math.abs(c.pp), 2)}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-line">
                <div
                  className={clsx(
                    'h-full rounded-full transition-[width] duration-300 ease-[var(--ease-out)]',
                    c.kind === 'random' ? 'bg-series-1' : 'bg-series-2',
                  )}
                  style={{ width: `${(Math.abs(c.pp) / maxPp) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Flow and acoustics */}
      <section aria-label="Flow and acoustics" className="rounded-panel border border-line bg-panel p-4">
        <dl>
          <Row label="Flow reads">
            <Num value={flow.readLpm} decimals={1} />
            <Unit>L/min</Unit>
          </Row>
          <Row label="Flow error">
            <span className="font-mono tabular">{signed(flow.biasPct, 1)} %</span>
          </Row>
          <Row label="Reynolds number" hint="Below 2 300 laminar, above 4 000 turbulent">
            <span className="font-mono tabular">{fmt(flow.re, 0)}</span>
            <span
              className={clsx(
                'ml-2 rounded px-1.5 py-0.5 text-[10px] uppercase',
                flow.regime === 'laminar'
                  ? 'bg-flow/15 text-flow'
                  : flow.regime === 'turbulent'
                    ? 'bg-sound/15 text-sound'
                    : 'bg-pressure/15 text-pressure',
              )}
            >
              {flow.regime}
            </span>
          </Row>
          <div className="my-2 border-t border-line" />
          <Row label="Speed of sound">
            <Num value={ctx.cTrue} decimals={1} />
            <Unit>m/s</Unit>
          </Row>
          <Row label="Transit time">
            <Num value={ctx.transit * 1e6} decimals={1} />
            <Unit>µs</Unit>
          </Row>
          <Row label="Up/down Δt">
            <Num value={flow.dtNs} decimals={0} />
            <Unit>ns</Unit>
          </Row>
          <Row label="Received SNR">
            <Num value={ctx.snrDb} decimals={1} />
            <Unit>dB</Unit>
          </Row>
          <Row label="Timing σ per reading">
            <Num value={ctx.sigmaTRead * 1e9} decimals={2} />
            <Unit>ns</Unit>
          </Row>
          <Row label="Thermistor τ at this flow">
            <Num value={ctx.tau} decimals={2} />
            <Unit>s</Unit>
          </Row>
        </dl>
      </section>
    </div>
  )
}

const SEV = {
  fail: { Icon: CircleX, cls: 'border-alarm/50 bg-alarm/10 text-alarm', label: 'Invalid' },
  warn: { Icon: TriangleAlert, cls: 'border-pressure/40 bg-pressure/10 text-pressure', label: 'Warning' },
  info: { Icon: Info, cls: 'border-line bg-panel text-muted', label: 'Note' },
} as const

export function IssueList({ issues }: { issues: ValidityIssue[] }) {
  if (!issues.length)
    return (
      <p className="flex items-center gap-2 rounded-lg border border-flow/30 px-3 py-2 text-xs text-flow">
        <CircleCheck className="size-4" aria-hidden /> Every validity check passes.
      </p>
    )
  const order = { fail: 0, warn: 1, info: 2 }
  return (
    <ul className="space-y-2" aria-label="Validity checks">
      {[...issues]
        .sort((a, b) => order[a.severity] - order[b.severity])
        .map((i) => {
          const s = SEV[i.severity]
          return (
            <li key={i.id} className={clsx('flex gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed', s.cls)}>
              <s.Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <span className="sr-only">{s.label}: </span>
                {i.message}
              </span>
            </li>
          )
        })}
    </ul>
  )
}
