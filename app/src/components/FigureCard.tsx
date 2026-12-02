import { useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { Camera, FileDown, LoaderCircle } from 'lucide-react'
import { toPng } from 'html-to-image'
import { FigureThemeContext } from './charts/EChart'
import { download } from '../lib/describe'

interface FigureCardProps {
  title: string
  /** Auto-generated caption: variable, range and fixed conditions. */
  caption: string
  /** Base file name without extension. */
  filename: string
  csv?: () => string
  busy?: boolean
  children: ReactNode
  /** Controls shown above the figure but not captured. */
  controls?: ReactNode
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)))
/** Leave out on-screen hints marked data-html2canvas-ignore. */
const keep = (n: HTMLElement) => !(n instanceof HTMLElement && n.hasAttribute('data-html2canvas-ignore'))

/**
 * A figure with "Capture for report": the figure alone switches to the light
 * report theme, is rendered to a 2× PNG with its title and caption, then
 * switches back. The rest of the page never changes.
 */
export function FigureCard({ title, caption, filename, csv, busy, children, controls }: FigureCardProps) {
  const fig = useRef<HTMLElement>(null)
  const [capturing, setCapturing] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  async function capture() {
    const el = fig.current
    if (!el) return
    setCapturing(true)
    try {
      await nextFrame()
      await nextFrame()
      await new Promise((r) => setTimeout(r, 120))
      let png: string
      try {
        png = await toPng(el, { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true, filter: keep })
      } catch {
        png = await toPng(el, { pixelRatio: 2, backgroundColor: '#ffffff', skipFonts: true, filter: keep })
      }
      const blob = await (await fetch(png)).blob()
      download(`${filename}.png`, blob, 'image/png')
      setStatus('Saved PNG')
    } catch (e) {
      console.error(e)
      setStatus('Capture failed; try again')
    } finally {
      setCapturing(false)
      setTimeout(() => setStatus(null), 2500)
    }
  }

  return (
    <section className="rounded-panel border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">{controls}</div>
        <div className="flex items-center gap-1.5">
          <span role="status" className="min-w-0 text-xs text-flow">
            {status}
          </span>
          {busy && <LoaderCircle className="size-4 animate-spin text-faint" aria-label="Computing" />}
          {csv && (
            <button
              onClick={() => download(`${filename}.csv`, csv())}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-muted transition-colors hover:text-fg"
            >
              <FileDown className="size-3.5" aria-hidden /> CSV
            </button>
          )}
          <button
            data-tour="capture"
            onClick={capture}
            disabled={capturing}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-fg px-3 text-xs font-medium text-bg transition-transform duration-150 active:scale-[0.97] disabled:opacity-60"
          >
            <Camera className="size-3.5" aria-hidden /> {capturing ? 'Capturing…' : 'Capture for report'}
          </button>
        </div>
      </div>
      <FigureThemeContext.Provider value={capturing ? 'report' : 'monitor'}>
        <figure
          ref={fig}
          data-theme={capturing ? 'report' : undefined}
          className={clsx('rounded-b-panel p-5', capturing ? 'bg-[var(--bg)] text-fg' : '')}
        >
          <h3 className="font-display text-lg font-semibold tracking-tight text-fg">{title}</h3>
          <div className="mt-3">{children}</div>
          <figcaption className="mt-3 text-xs leading-relaxed text-muted">{caption}</figcaption>
        </figure>
      </FigureThemeContext.Provider>
    </section>
  )
}
