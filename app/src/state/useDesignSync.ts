import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { decodeDesign, encodeDesign, useDesign } from './design'

/**
 * Keeps the design in the URL (?d=…) so any view can be shared as a link,
 * and adds Ctrl+Z / Ctrl+Shift+Z (Cmd on Mac) for undo and redo.
 */
export function useDesignSync() {
  const [params, setParams] = useSearchParams()
  const loaded = useRef(false)

  // read once on first load
  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    const d = decodeDesign(params.get('d'))
    if (d) useDesign.getState().replace(d)
  }, [params])

  // write on change (debounced, replaces history entry)
  useEffect(() => {
    let timer = 0
    const unsub = useDesign.subscribe((s, prev) => {
      if (s.design === prev.design) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const enc = encodeDesign(s.design)
        setParams(
          (p) => {
            const next = new URLSearchParams(p)
            if (enc) next.set('d', enc)
            else next.delete('d')
            return next
          },
          { replace: true },
        )
      }, 300)
    })
    return () => {
      unsub()
      window.clearTimeout(timer)
    }
  }, [setParams])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')) return
      e.preventDefault()
      if (e.shiftKey) useDesign.getState().redo()
      else useDesign.getState().undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
