import { lazy, Suspense, useMemo } from 'react'
import { clsx } from 'clsx'
import { Redo2, Undo2 } from 'lucide-react'
import { Group, ParamSlider, Segmented, Toggle } from '../components/controls'
import { IssueList, Readouts } from '../components/Readouts'
import { WaveformPlot } from '../components/WaveformPlot'
import { PRESETS } from '../data/presets'
import { fmt } from '../lib/format'
import { PARAMS, type Group as ParamGroup, type NumericKey } from '../physics/params'
import type { Design, TimingMethod, ValidityIssue } from '../physics/types'
import { useDesign } from '../state/design'
import { useEvaluation } from '../state/useEvaluation'
import { useUI } from '../state/store'

const Chamber = lazy(() => import('../three/Chamber'))

/** Which slider a validity issue belongs to. */
const ISSUE_PARAM: Record<string, NumericKey> = {
  nyquist: 'adcMsps',
  gbw: 'ampGbwMHz',
  snr: 'snrRefDb',
  cycleskip: 'q',
  sidepeak: 'q',
  regime: 'flowLpm',
  purity: 'fio2',
}

const GROUPS: { id: ParamGroup; title: string }[] = [
  { id: 'gas', title: 'Gas and flow' },
  { id: 'geometry', title: 'Geometry' },
  { id: 'acoustics', title: 'Transducers' },
  { id: 'electronics', title: 'Electronics' },
  { id: 'temperature', title: 'Temperature sensing' },
  { id: 'calibration', title: 'Calibration' },
]

function PresetBar() {
  const presetId = useDesign((s) => s.presetId)
  const applyPreset = useDesign((s) => s.applyPreset)
  const undo = useDesign((s) => s.undo)
  const redo = useDesign((s) => s.redo)
  const canUndo = useDesign((s) => s.past.length > 0)
  const canRedo = useDesign((s) => s.future.length > 0)
  return (
    <div data-tour="presets" className="flex flex-wrap items-stretch gap-2">
      {PRESETS.map((p) => (
        <button
          key={p.id}
          onClick={() => applyPreset(p.id)}
          aria-pressed={presetId === p.id}
          className={clsx(
            'min-h-11 rounded-xl border px-3 py-2 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.98]',
            presetId === p.id ? 'border-sound/60 bg-sound/10' : 'border-line bg-panel hover:border-faint',
          )}
        >
          <span className="block text-sm font-medium text-fg">{p.name}</span>
          <span className="block text-xs text-muted">{p.blurb}</span>
        </button>
      ))}
      <div className="ml-auto flex items-center gap-1">
        <button onClick={undo} disabled={!canUndo} aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" className="grid size-10 place-items-center rounded-lg border border-line text-muted transition-colors hover:text-fg disabled:opacity-35">
          <Undo2 className="size-4" aria-hidden />
        </button>
        <button onClick={redo} disabled={!canRedo} aria-label="Redo (Ctrl+Shift+Z)" title="Redo (Ctrl+Shift+Z)" className="grid size-10 place-items-center rounded-lg border border-line text-muted transition-colors hover:text-fg disabled:opacity-35">
          <Redo2 className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}

function SettingsRail({ issues }: { issues: ValidityIssue[] }) {
  const detail = useUI((s) => s.detail)
  const setDetail = useUI((s) => s.setDetail)
  const d = useDesign((s) => s.design)
  const set = useDesign((s) => s.set)
  const warnings = useMemo(() => {
    const w: Partial<Record<NumericKey, string>> = {}
    for (const i of issues) {
      const k = ISSUE_PARAM[i.id]
      if (k && i.severity !== 'info' && !w[k]) w[k] = i.message
    }
    return w
  }, [issues])
  const expert = detail === 'expert'
  const toggle = <K extends keyof Design>(k: K) => (v: Design[K]) => set(k, v)

  return (
    <aside data-tour="settings" aria-label="Design settings" className="rounded-panel border border-line bg-panel lg:sticky lg:top-18 lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="font-display text-base font-semibold">Settings</h2>
        <button onClick={() => setDetail(expert ? 'basic' : 'expert')} className="rounded-full border border-line px-3 py-1 text-xs text-muted transition-colors hover:text-fg">
          {expert ? 'Show fewer' : 'Show all'}
        </button>
      </div>
      {GROUPS.map((g) => {
        const params = PARAMS.filter((p) => p.group === g.id && (expert || p.basic))
        const extras = renderExtras(g.id, d, set, toggle, expert)
        if (!params.length && !extras) return null
        return (
          <Group key={g.id} title={g.title}>
            {extras?.before}
            {params.map((p) => (
              <ParamSlider key={p.key} k={p.key} warning={warnings[p.key]} />
            ))}
            {extras?.after}
          </Group>
        )
      })}
    </aside>
  )
}

function renderExtras(
  group: ParamGroup,
  d: Design,
  set: <K extends keyof Design>(k: K, v: Design[K]) => void,
  toggle: <K extends keyof Design>(k: K) => (v: Design[K]) => void,
  expert: boolean,
) {
  switch (group) {
    case 'gas':
      return {
        after: (
          <Segmented
            label="Oxygen source"
            value={d.source}
            onChange={(v) => set('source', v)}
            options={[
              { value: 'pure', label: 'Cylinder / wall' },
              { value: 'concentrator', label: 'Concentrator' },
            ]}
          />
        ),
      }
    case 'electronics':
      return {
        before: (
          <Segmented<TimingMethod>
            label="Timing method"
            value={d.timing}
            onChange={(v) => set('timing', v)}
            options={[
              { value: 'threshold', label: 'Threshold' },
              { value: 'xcorr', label: 'Cross-corr.' },
              { value: 'tdc', label: 'TDC chip' },
            ]}
          />
        ),
      }
    case 'temperature':
      return { after: <Toggle label="Lag compensation" hint="T + τ·dT/dt in firmware" checked={d.lagComp} onChange={toggle('lagComp')} /> }
    case 'calibration':
      return {
        after: (
          <>
            <Toggle label="Correct tube expansion" checked={d.lengthComp} onChange={toggle('lengthComp')} />
            <Toggle label="Correct for humidity" hint="needs an RH sensor (±3 %RH)" checked={d.humidityComp} onChange={toggle('humidityComp')} />
            <Toggle label="Argon-aware inversion" hint="for concentrator O₂" checked={d.argonAware} onChange={toggle('argonAware')} />
            {expert && <Toggle label="Flow profile k(Re)" hint="laminar ↔ turbulent correction" checked={d.profileComp} onChange={toggle('profileComp')} />}
          </>
        ),
      }
    default:
      return null
  }
}

function ChamberHud({ comp }: { comp: { O2: number; N2: number; Ar: number; H2O: number } }) {
  const species = [
    { key: 'O2', label: 'O₂', cls: 'bg-oxygen', v: comp.O2 },
    { key: 'N2', label: 'N₂', cls: 'bg-[#4b5c68]', v: comp.N2 },
    { key: 'Ar', label: 'Ar', cls: 'bg-pressure', v: comp.Ar },
    { key: 'H2O', label: 'H₂O', cls: 'bg-water', v: comp.H2O },
  ].filter((s) => s.v > 0.0005)
  return (
    <>
      <div className="pointer-events-none absolute top-3 left-3 max-w-[60%] font-mono text-[10px] leading-relaxed text-faint">
        sound slowed ≈ 5 500× · flow's effect on the waves ×10
      </div>
      <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5 text-[11px] text-muted">
        <span className="size-2.5 rounded-full border border-oxygen/70" aria-hidden /> same pulse in air
      </div>
      <ul className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted" aria-label="Gas composition">
        {species.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className={clsx('size-2 rounded-full', s.cls)} aria-hidden />
            {s.label} <span className="font-mono text-fg">{fmt(s.v * 100, s.v < 0.1 ? 1 : 0)}%</span>
          </li>
        ))}
      </ul>
    </>
  )
}

export default function Lab() {
  const ev = useEvaluation()
  return (
    <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
      <header className="mb-5 flex flex-col gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Lab</h1>
          <p className="mt-1 text-muted">Change the design and watch the sensor respond. The tick on each slider marks our Milestone 2 value.</p>
        </div>
        <PresetBar />
      </header>

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_320px]">
        <SettingsRail issues={ev.issues} />

        <section className="flex min-w-0 flex-col gap-4" aria-label="Chamber and signal">
          <div data-tour="chamber" className="relative h-[42vh] min-h-72 overflow-hidden rounded-panel border border-line bg-[radial-gradient(ellipse_at_50%_40%,#16222b_0%,var(--bg)_70%)]">
            <Suspense fallback={<div className="grid h-full place-items-center font-mono text-xs text-faint">loading 3D…</div>}>
              <Chamber ctx={ev.ctx} />
            </Suspense>
            <ChamberHud comp={ev.ctx.gas} />
          </div>
          <WaveformPlot ctx={ev.ctx} />
          <IssueList issues={ev.issues} />
        </section>

        <div data-tour="readouts" className="lg:col-span-2 xl:col-span-1">
          <Readouts ev={ev} />
        </div>
      </div>
    </div>
  )
}
