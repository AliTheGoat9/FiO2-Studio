import { wrap, type Remote } from 'comlink'
import { useEffect, useRef, useState } from 'react'
import type { ComputeApi } from '../workers/compute.worker'

let remote: Remote<ComputeApi> | null = null

/** One shared worker for the whole app. */
export function compute(): Remote<ComputeApi> {
  if (!remote) {
    const worker = new Worker(new URL('../workers/compute.worker.ts', import.meta.url), { type: 'module' })
    remote = wrap<ComputeApi>(worker)
  }
  return remote
}

/**
 * Run an async job whenever `deps` change, debounced, keeping only the
 * newest result. Returns the latest result and whether a job is running.
 */
export function useAsyncJob<T>(job: () => Promise<T>, deps: unknown[], debounceMs = 150): { data: T | null; busy: boolean } {
  const [data, setData] = useState<T | null>(null)
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)
  useEffect(() => {
    const id = ++seq.current
    setBusy(true)
    const t = window.setTimeout(() => {
      job().then(
        (r) => {
          if (id === seq.current) {
            setData(r)
            setBusy(false)
          }
        },
        (err) => {
          console.error(err)
          if (id === seq.current) setBusy(false)
        },
      )
    }, debounceMs)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { data, busy }
}
