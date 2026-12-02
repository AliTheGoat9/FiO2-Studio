import { useId, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { Info, TriangleAlert } from 'lucide-react'
import { M2 } from '../data/presets'
import { decimalsForStep, fmt } from '../lib/format'
import { PARAM_BY_KEY, type NumericKey } from '../physics/params'
import { useDesign } from '../state/design'

/** Small "why it matters" tip, opens on hover or keyboard focus. */
export function InfoTip({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label={`Why ${label} matters`}
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="-m-2 grid size-8 place-items-center rounded-full text-faint transition-colors hover:text-fg"
      >
        <Info className="size-3.5" aria-hidden />
      </button>
      {open && (
        <span
          role="tooltip"
          id={id}
          className="absolute top-7 left-1/2 z-30 w-60 -translate-x-1/2 rounded-lg border border-line bg-panel-2 px-3 py-2 text-xs leading-relaxed text-fg shadow-xl shadow-black/40"
        >
          {text}
        </span>
      )}
    </span>
  )
}

interface ParamSliderProps {
  k: NumericKey
  /** Validity message tied to this parameter. */
  warning?: string
}

/**
 * Slider for one design parameter: label, live value with unit, a tick at
 * the Milestone 2 value, the "why" tip, and a warning line when the current
 * value breaks a validity check.
 */
export function ParamSlider({ k, warning }: ParamSliderProps) {
  const meta = PARAM_BY_KEY[k]
  const value = useDesign((s) => s.design[k])
  const set = useDesign((s) => s.set)
  const id = useId()
  const scale = meta.scale ?? 1
  const dec = decimalsForStep(meta.step * scale)
  const pct = ((value - meta.min) / (meta.max - meta.min)) * 100
  const m2pct = ((M2[k] - meta.min) / (meta.max - meta.min)) * 100

  return (
    <div className="group py-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-1.5 text-sm text-muted group-hover:text-fg">
          {meta.label}
          <InfoTip text={meta.why} label={meta.label} />
        </label>
        <output htmlFor={id} className="font-mono text-sm text-fg tabular">
          {fmt(value * scale, dec)}
          {meta.unit && <span className="ml-1 text-xs text-faint">{meta.unit}</span>}
        </output>
      </div>
      <div className="relative mt-1.5 h-6">
        {/* track */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-line">
          <div className="h-full rounded-full bg-sound/70" style={{ width: `${pct}%` }} />
        </div>
        {/* Milestone 2 tick */}
        <div
          className="pointer-events-none absolute top-1/2 h-3 w-px -translate-y-1/2 bg-faint"
          style={{ left: `${m2pct}%` }}
          title="Milestone 2 value"
          aria-hidden
        />
        <input
          id={id}
          type="range"
          min={meta.min}
          max={meta.max}
          step={meta.step}
          value={value}
          onChange={(e) => set(k, Number(e.target.value))}
          aria-valuetext={`${fmt(value * scale, dec)} ${meta.unit}`}
          className="param-range absolute inset-0 w-full cursor-pointer appearance-none bg-transparent"
        />
      </div>
      {warning && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-pressure">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
          {warning}
        </p>
      )}
    </div>
  )
}

interface ToggleProps {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint?: string
}

export function Toggle({ checked, onChange, label, hint }: ToggleProps) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <label htmlFor={id} className="text-sm text-muted">
        {label}
        {hint && <span className="block text-xs text-faint">{hint}</span>}
      </label>
      <button
        id={id}
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={clsx(
          'relative h-6 w-10 shrink-0 rounded-full border transition-colors duration-150',
          checked ? 'border-sound/60 bg-sound/30' : 'border-line bg-panel-2',
        )}
      >
        <span
          className={clsx(
            'absolute top-0.5 left-0.5 size-4.5 rounded-full transition-transform duration-200 ease-[var(--ease-out)]',
            checked ? 'translate-x-4 bg-sound' : 'bg-faint',
          )}
        />
      </button>
    </div>
  )
}

interface SegmentedProps<T extends string> {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
}

export function Segmented<T extends string>({ value, options, onChange, label }: SegmentedProps<T>) {
  return (
    <div className="py-2">
      <p className="mb-1.5 text-sm text-muted">{label}</p>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid auto-cols-fr grid-flow-col gap-0.5 rounded-lg border border-line bg-panel-2 p-0.5"
      >
        {options.map((o) => (
          <button
            key={o.value}
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={clsx(
              'min-h-8 rounded-md px-2 text-xs transition-colors duration-150',
              value === o.value ? 'bg-panel text-fg shadow-sm' : 'text-muted hover:text-fg',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Collapsible group of controls in the settings rail. */
export function Group({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group/g border-b border-line px-4 py-2 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between font-mono text-[11px] tracking-wider text-faint uppercase select-none">
        {title}
        <span className="transition-transform duration-200 group-open/g:rotate-90" aria-hidden>
          ›
        </span>
      </summary>
      <div className="pb-2">{children}</div>
    </details>
  )
}

interface LocalSliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  /** Display factor (0.6 → 60 %). */
  scale?: number
  decimals?: number
  hint?: string
  onChange: (v: number) => void
}

/** A slider for page-local settings (not part of the shared sensor design). */
export function LocalSlider({ label, value, min, max, step, unit, scale = 1, decimals, hint, onChange }: LocalSliderProps) {
  const id = useId()
  const dec = decimals ?? decimalsForStep(step * scale)
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="group py-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-1.5 text-sm text-muted group-hover:text-fg">
          {label}
          {hint && <InfoTip text={hint} label={label} />}
        </label>
        <output htmlFor={id} className="font-mono text-sm text-fg tabular">
          {fmt(value * scale, dec)}
          {unit && <span className="ml-1 text-xs text-faint">{unit}</span>}
        </output>
      </div>
      <div className="relative mt-1.5 h-6">
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-line">
          <div className="h-full rounded-full bg-sound/70" style={{ width: `${pct}%` }} />
        </div>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-valuetext={`${fmt(value * scale, dec)} ${unit ?? ''}`}
          className="param-range absolute inset-0 w-full cursor-pointer appearance-none bg-transparent"
        />
      </div>
    </div>
  )
}
