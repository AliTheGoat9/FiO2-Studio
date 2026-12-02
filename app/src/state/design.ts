import { create } from 'zustand'
import { M2, PRESETS, type Preset } from '../data/presets'
import type { Design } from '../physics/types'

/**
 * The current sensor design, shared by every page.
 *
 * History: changes made within 500 ms of each other (one slider drag)
 * collapse into a single undo step.
 */

const COALESCE_MS = 500
const MAX_HISTORY = 100

interface DesignState {
  design: Design
  presetId: Preset['id'] | null
  past: Design[]
  future: Design[]
  lastChange: number
  set: <K extends keyof Design>(key: K, value: Design[K]) => void
  patch: (p: Partial<Design>) => void
  applyPreset: (id: Preset['id']) => void
  replace: (d: Design) => void
  undo: () => void
  redo: () => void
}

export const useDesign = create<DesignState>((set, get) => {
  const commit = (next: Design, presetId: Preset['id'] | null, coalesce: boolean) => {
    const { design, past, lastChange } = get()
    const now = performance.now()
    const merge = coalesce && now - lastChange < COALESCE_MS && past.length > 0
    set({
      design: next,
      presetId,
      past: merge ? past : [...past, design].slice(-MAX_HISTORY),
      future: [],
      lastChange: coalesce ? now : 0,
    })
  }
  return {
    design: M2,
    presetId: 'm2',
    past: [],
    future: [],
    lastChange: 0,
    set: (key, value) => commit({ ...get().design, [key]: value }, null, true),
    patch: (p) => commit({ ...get().design, ...p }, null, true),
    applyPreset: (id) => {
      const preset = PRESETS.find((p) => p.id === id)
      if (preset) commit(preset.design, id, false)
    },
    replace: (d) => commit(d, null, false),
    undo: () => {
      const { past, design, future } = get()
      const prev = past.at(-1)
      if (!prev) return
      set({ design: prev, past: past.slice(0, -1), future: [design, ...future], presetId: null, lastChange: 0 })
    },
    redo: () => {
      const { past, design, future } = get()
      const next = future[0]
      if (!next) return
      set({ design: next, past: [...past, design], future: future.slice(1), presetId: null, lastChange: 0 })
    },
  }
})

// ── URL encoding: only the fields that differ from the M2 design ─────────

export function encodeDesign(d: Design): string {
  const diff: Partial<Record<keyof Design, unknown>> = {}
  for (const k of Object.keys(d) as (keyof Design)[]) {
    if (d[k] !== M2[k]) diff[k] = d[k]
  }
  return Object.keys(diff).length ? JSON.stringify(diff) : ''
}

export function decodeDesign(s: string | null): Design | null {
  if (!s) return null
  try {
    const diff = JSON.parse(s) as Partial<Design>
    const out = { ...M2 }
    for (const k of Object.keys(diff) as (keyof Design)[]) {
      if (k in M2 && typeof diff[k] === typeof M2[k]) (out as Record<string, unknown>)[k] = diff[k]
    }
    return out
  } catch {
    return null
  }
}
