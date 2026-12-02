import { useEffect, useRef, useState } from 'react'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Smoothly follows a target number (critically damped, ~250 ms to settle) so
 * readouts glide instead of jumping. Snaps instantly with reduced motion.
 */
export function useTween(target: number, ms = 250): number {
  const [value, setValue] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    if (!Number.isFinite(target) || reduced()) {
      current.current = target
      setValue(target)
      return
    }
    let raf = 0
    let last = performance.now()
    const k = 4.6 / ms // ~99 % of the way in `ms`
    const tick = (now: number) => {
      const dt = now - last
      last = now
      const next = target + (current.current - target) * Math.exp(-k * dt)
      current.current = Math.abs(next - target) < Math.abs(target) * 1e-6 + 1e-12 ? target : next
      setValue(current.current)
      if (current.current !== target) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return value
}
