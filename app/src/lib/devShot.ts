import { toPng } from 'html-to-image'

/**
 * Dev only: window.__shot(name, selector) saves a screenshot of part of the
 * page to docs/figures, for the interface figures in the report.
 */
declare global {
  interface Window {
    __shot?: (name: string, selector?: string, maxHeight?: number) => Promise<string>
  }
}

window.__shot = async (name, selector = '#root', maxHeight?: number) => {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) return 'not found'
  const bg = getComputedStyle(document.body).backgroundColor
  const h = maxHeight ? Math.min(maxHeight, el.scrollHeight) : undefined
  const png = await toPng(el, { pixelRatio: 1.25, backgroundColor: bg, cacheBust: true, height: h, canvasHeight: h })
  const blob = await (await fetch(png)).blob()
  const r = await fetch(`/__figure?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob })
  return r.ok ? 'saved' : 'failed'
}
