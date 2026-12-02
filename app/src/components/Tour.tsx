import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { create } from 'zustand'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'

/**
 * A short guided tour across the pages. Each step names a page and an
 * element marked with data-tour; the element is outlined and a card explains
 * it. Arrow keys move between steps, Esc closes.
 */

interface Step {
  path: string
  target: string
  title: string
  body: string
}

const STEPS: Step[] = [
  {
    path: '/lab',
    target: 'presets',
    title: 'Start from a design',
    body: 'Our Milestone 2 prototype, the clinical target, or the cheapest local build. Everything else on the site follows the design you pick here.',
  },
  {
    path: '/lab',
    target: 'settings',
    title: 'Change anything',
    body: 'Every setting has its unit, its range, a tick at our Milestone 2 value and a short "why it matters". Switch to Expert at the top for all of them.',
  },
  {
    path: '/lab',
    target: 'chamber',
    title: 'Watch the sound',
    body: 'The pulses travel at the real speed of sound for this gas. Raise the oxygen and they slow down; that delay is what the sensor measures. Drag to orbit.',
  },
  {
    path: '/lab',
    target: 'readouts',
    title: 'Read the result',
    body: 'FiO₂ and flow as the sensor would read them, the total error, and whether the design meets the ±5 pp prototype and ±2 pp clinical targets.',
  },
  {
    path: '/sweep',
    target: 'sweep-tabs',
    title: 'Sweep a setting',
    body: 'Vary one or two settings across a range, or rank every setting by how much it moves the error (tornado).',
  },
  {
    path: '/sweep',
    target: 'capture',
    title: 'Capture for the report',
    body: 'Every figure exports as a light-theme PNG whose caption states the variable, its range and every fixed setting. CSV is next to it.',
  },
  {
    path: '/budget',
    target: 'verdict',
    title: 'Where the error comes from',
    body: 'Each error source switched on alone through the full measurement chain, then added up. A Monte Carlo of 20 000 readings checks the sum.',
  },
  {
    path: '/signal',
    target: 'cycle-skip',
    title: 'Break the detector',
    body: 'Weaken the signal and a threshold detector jumps a whole cycle, 25 µs at 40 kHz. Cross-correlation does not.',
  },
  {
    path: '/configure',
    target: 'limits',
    title: 'Build one you can afford',
    body: 'Set a budget and an accuracy target. Every combination of real parts is tested and the best one inside both lines is recommended, with Egyptian prices.',
  },
]

interface TourState {
  step: number | null
  start: () => void
  go: (i: number | null) => void
}

export const useTour = create<TourState>((set) => ({
  step: null,
  start: () => set({ step: 0 }),
  go: (step) => set({ step }),
}))

interface Box {
  top: number
  left: number
  width: number
  height: number
}

export function Tour() {
  const step = useTour((s) => s.step)
  const go = useTour((s) => s.go)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const [box, setBox] = useState<Box | null>(null)
  const s = step === null ? null : STEPS[step]

  // Go to the step's page.
  useEffect(() => {
    if (s && pathname !== s.path) navigate({ pathname: s.path, search })
  }, [s, pathname, search, navigate])

  // Find the element (pages load lazily, so poll briefly), scroll to it, track it.
  useLayoutEffect(() => {
    if (!s || pathname !== s.path) {
      setBox(null)
      return
    }
    let el: Element | null = null
    let raf = 0
    let tries = 0
    let rescrolls = 0
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const scrollTo = (target: Element) => {
      const tall = target.getBoundingClientRect().height > window.innerHeight * 0.75
      target.scrollIntoView({ block: tall ? 'start' : 'center', behavior: reduce ? 'auto' : 'smooth' })
    }
    const measure = () => {
      if (!el) return
      const r = el.getBoundingClientRect()
      setBox({ top: r.top, left: r.left, width: r.width, height: r.height })
      // Lazy pages keep growing after the first scroll; bring the element back if it slid away.
      if ((r.top > window.innerHeight - 40 || r.bottom < 60) && rescrolls++ < 6) scrollTo(el)
    }
    const find = () => {
      el = document.querySelector(`[data-tour="${s.target}"]`)
      if (!el && tries++ < 60) {
        raf = requestAnimationFrame(find)
        return
      }
      if (!el) return
      scrollTo(el)
      measure()
    }
    find()
    const onMove = () => measure()
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    const iv = window.setInterval(measure, 250)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
      window.clearInterval(iv)
    }
  }, [s, pathname])

  const next = useCallback(() => go(step !== null && step < STEPS.length - 1 ? step + 1 : null), [go, step])
  const prev = useCallback(() => go(step ? step - 1 : step), [go, step])

  useEffect(() => {
    if (step === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') go(null)
      else if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, go, next, prev])

  if (!s || step === null) return null

  const pad = 6
  const vw = window.innerWidth
  const vh = window.innerHeight
  const cardW = Math.min(360, vw - 32)
  // Card below the element if there is room, otherwise above, otherwise pinned to the bottom.
  let cardTop = vh - 220
  let cardLeft = (vw - cardW) / 2
  if (box) {
    cardLeft = Math.min(Math.max(16, box.left), vw - cardW - 16)
    if (box.top + box.height + 200 < vh) cardTop = box.top + box.height + pad + 10
    else if (box.top - 210 > 0) cardTop = box.top - 210
  }

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {/* click outside to close */}
      <button className="absolute inset-0 cursor-default" aria-label="Close tour" onClick={() => go(null)} />
      {box && (
        <div
          className="pointer-events-none absolute rounded-xl border-2 border-sound transition-all duration-300 ease-out"
          style={{
            top: box.top - pad,
            left: box.left - pad,
            width: box.width + 2 * pad,
            height: box.height + 2 * pad,
            boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.55)',
          }}
        />
      )}
      {!box && <div className="pointer-events-none absolute inset-0 bg-black/55" />}
      <div
        className="absolute rounded-panel border border-line bg-panel p-4 shadow-2xl transition-[top,left] duration-300 ease-out"
        style={{ top: cardTop, left: cardLeft, width: cardW }}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="font-mono text-[11px] tracking-wider text-faint uppercase">
            {step + 1} / {STEPS.length}
          </p>
          <button
            onClick={() => go(null)}
            aria-label="Close tour"
            className="-m-1 grid size-8 place-items-center rounded-md text-muted hover:text-fg"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <h2 id="tour-title" className="font-display text-lg font-semibold tracking-tight text-fg">
          {s.title}
        </h2>
        <p className="mt-1 text-sm text-muted">{s.body}</p>
        <div className="mt-3 flex items-center justify-between">
          <button
            onClick={prev}
            disabled={step === 0}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm text-muted hover:text-fg disabled:opacity-30"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back
          </button>
          <button
            onClick={next}
            autoFocus
            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-fg px-3 text-sm font-medium text-bg active:scale-[0.97]"
          >
            {step === STEPS.length - 1 ? 'Finish' : 'Next'}{' '}
            {step < STEPS.length - 1 && <ArrowRight className="size-4" aria-hidden />}
          </button>
        </div>
      </div>
    </div>
  )
}
