import { useMemo, type ReactNode } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { CLINICAL, M2 } from '../data/presets'
import { M2_BUILD, PARTS, SLOTS } from '../data/parts'
import { costOf } from '../physics/parts'
import { fmt } from '../lib/format'
import { mixture } from '../physics/gas'
import { sensitivityPerRelC2 } from '../physics/invert'
import { evaluate } from '../physics/sensor'
import { transitTimes } from '../physics/tof'
import { useEvaluation } from '../state/useEvaluation'

function TeX({ children, block = true }: { children: string; block?: boolean }) {
  const html = useMemo(
    () => katex.renderToString(children, { displayMode: block, throwOnError: false, output: 'html' }),
    [children, block],
  )
  return <span className={block ? 'block overflow-x-auto py-1 text-fg' : 'text-fg'} dangerouslySetInnerHTML={{ __html: html }} />
}

function Eq({ title, tex, now, children }: { title: string; tex: string; now?: string; children: ReactNode }) {
  return (
    <article className="rounded-panel border border-line bg-panel p-4">
      <h3 className="font-display text-base font-semibold tracking-tight text-fg">{title}</h3>
      <TeX>{tex}</TeX>
      <p className="text-sm text-muted">{children}</p>
      {now && <p className="mt-2 rounded-lg bg-panel-2 px-3 py-1.5 font-mono text-xs text-sound">now: {now}</p>}
    </article>
  )
}

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="font-display text-2xl font-semibold tracking-tight">{title}</h2>
      {intro && <p className="mt-1 max-w-prose text-muted">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

const REFERENCES: { name: string; use: string; url?: string }[] = [
  { name: 'Cubic Gasboard-7500K-OAQ technical specification V1.0', use: 'commercial benchmark (flow and temperature only)' },
  {
    name: 'Cubic Gasboard-7500 family listings',
    use: 'O₂ + flow benchmark: ±1.5 % FS O₂, ±0.2 L/min',
    url: 'https://www.directindustry.com/prod/cubic-sensor-and-instrument-co-ltd/product-54752-2354334.html',
  },
  { name: 'TDK B57540G1103 glass-bead NTC', use: 'τ ≈ 3 s still air, 0.4 mW/K, B ±1 %' },
  { name: 'Cantherm MF52 epoxy NTC', use: 'τ ≤ 7 s still air, ≥ 2 mW/K' },
  { name: 'Manorshi MSO-P1040H07T', use: '40 kHz, ≥ 115 dB SPL, Q ≈ 15–20, ≤ 40 Vpp' },
  {
    name: 'Murata MA40S4S/R and ultrasonic catalogue',
    use: 'matched 40 kHz pair; MA200A1 / MA400A1 tiers',
    url: 'https://www.murata.com/products/productdata/8797589340190/MASPOPSE.pdf',
  },
  {
    name: 'TI TDC1000 + TDC7200, SNAA284',
    use: 'TDC option; ultrasonic gas-flow analog design',
    url: 'https://ti.com/lit/pdf/snaa284',
  },
  { name: 'ST STM32F103 / F401 / F411 datasheets', use: 'ADC rate (1 / 2.4 / 2.4 MS/s), timers' },
  { name: 'TI TL072 and LM358 datasheets', use: 'gain-bandwidth: 3 MHz vs 1 MHz (LM358 rejected)' },
  {
    name: 'ISO 80601-2-55:2018',
    use: 'respiratory gas monitors, O₂ accuracy clause',
    url: 'https://www.iso.org/standard/67241.html',
  },
  { name: 'ISO 9613-1', use: 'air absorption (extrapolated to 40 kHz)' },
  {
    name: 'Cramer 1993; Knapp & Carter 1976; Steinhart & Hart 1968',
    use: 'speed of sound in humid air; cross-correlation; NTC calibration',
  },
]

export default function Theory() {
  const ev = useEvaluation()
  const { ctx } = ev
  const d = ctx.d
  const { td, tu } = transitTimes(ctx.L0, ctx.cTrue, ctx.vPath)
  const { M, gamma } = mixture(ctx.gas)
  const S = sensitivityPerRelC2(d.fio2, d.tempC, ctx.model)
  const T = d.tempC + 273.15

  const bench = useMemo(() => {
    const m2 = evaluate(M2)
    const cl = evaluate(CLINICAL)
    return [
      {
        name: 'Gasboard-7500H (commercial)',
        o2: '±1.5 pp (±1.5 % FS)',
        flow: '±0.2 L/min',
        resp: '< 1.5 s O₂, < 0.3 s flow',
        cost: 'imported module',
      },
      {
        name: 'Gasboard-7500K-OAQ',
        o2: 'not measured',
        flow: '±3 % or ±0.3 L/min, 0–20 L/min',
        resp: '≤ 0.3 s',
        cost: 'imported module',
      },
      {
        name: 'Our Milestone 2 design (model)',
        o2: `±${fmt(m2.budget.totalPp, 2)} pp`,
        flow: `±${fmt(m2.flow.errorLpm, 2)} L/min at 30 L/min`,
        resp: `τ ≈ ${fmt(m2.ctx.tau, 1)} s (thermistor)`,
        cost: `${fmt(costOf(M2_BUILD), 0)} EGP`,
      },
      {
        name: 'Clinical target (model)',
        o2: `±${fmt(cl.budget.totalPp, 2)} pp`,
        flow: `±${fmt(cl.flow.errorLpm, 2)} L/min at 30 L/min`,
        resp: `τ ≈ ${fmt(cl.ctx.tau, 1)} s, lag-compensated`,
        cost: 'see Build page',
      },
    ]
  }, [])

  const local = PARTS.filter((p) => p.availability === 'egypt' && p.priceEgp > 0)
  const slotLabel = Object.fromEntries(SLOTS.map((s) => [s.slot, s.label]))

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Theory and datasheets</h1>
        <p className="mt-1 max-w-prose text-muted">
          The equations the studio runs, each with its value for the current design, then the benchmark, the parts we can buy in
          Egypt, and the assumptions to state in the report.
        </p>
        <nav aria-label="On this page" className="mt-4 flex flex-wrap gap-2 text-sm">
          {[
            ['equations', 'Equations'],
            ['benchmark', 'Benchmark'],
            ['egypt', 'Parts in Egypt'],
            ['assumptions', 'Assumptions'],
            ['references', 'Datasheets and references'],
          ].map(([id, label]) => (
            <a
              key={id}
              href={`#/theory`}
              onClick={(e) => (e.preventDefault(), document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }))}
              className="rounded-full border border-line px-3 py-1 text-muted hover:text-fg"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>

      <div className="grid gap-12">
        <Section
          id="equations"
          title="Equations"
          intro="Two transducers face each other across the flow, a path L apart. Each fires in turn; the two transit times give both the speed of sound and the gas velocity."
        >
          <div className="grid gap-3 md:grid-cols-2">
            <Eq
              title="Transit times"
              tex={String.raw`t_d = \frac{L}{c+v_p},\qquad t_u = \frac{L}{c-v_p}`}
              now={`t_d = ${fmt(td * 1e6, 3)} µs, t_u = ${fmt(tu * 1e6, 3)} µs, Δt = ${fmt((tu - td) * 1e9, 1)} ns`}
            >
              Downstream the flow helps the sound, upstream it slows it.
            </Eq>
            <Eq
              title="Speed of sound and velocity"
              tex={String.raw`c = \frac{L}{2}\left(\frac{1}{t_d}+\frac{1}{t_u}\right),\qquad v_p = \frac{L}{2}\left(\frac{1}{t_d}-\frac{1}{t_u}\right)`}
              now={`c = ${fmt(ctx.cTrue, 2)} m/s, v_p = ${fmt(ctx.vPath, 3)} m/s`}
            >
              Adding the reciprocals cancels the flow exactly, so c does not depend on flow.
            </Eq>
            <Eq
              title="Speed of sound in the gas"
              tex={String.raw`c = \sqrt{\frac{\gamma R T}{M}},\qquad \gamma = \frac{\sum x_i c_{p,i}}{\sum x_i c_{v,i}}`}
              now={`γ = ${fmt(gamma, 4)}, M = ${fmt(M * 1000, 3)} g/mol, T = ${fmt(T, 2)} K`}
            >
              O₂ (32 g/mol) is heavier than N₂ (28 g/mol), so more oxygen means slower sound. γ is mixed through the molar heat
              capacities, not linearly.
            </Eq>
            <Eq
              title="FiO₂ from c and T"
              tex={String.raw`\begin{gathered}\hat f:\ c\big(\mathrm{air}\oplus f\,\mathrm{O_2},\,T\big) = c_{meas}\ \delta\mathrm{FiO_2} \approx S\,\frac{\delta(c^2)}{c^2}\end{gathered}`}
              now={`S = ${fmt(S, 2)} pp per 1 % in c²; read FiO₂ = ${fmt(ev.readFio2 * 100, 2)} %`}
            >
              The firmware solves for the O₂ fraction by bisection. Since c² ∝ T, a temperature error δT/T acts exactly like
              δ(c²)/c².
            </Eq>
            <Eq
              title="Flow"
              tex={String.raw`\begin{gathered}Q = \frac{A\,v_p}{k(Re)}\ k = \tfrac{4}{3}\ \text{laminar},\quad k \approx 1.0\text{–}1.1\ \text{turbulent}\end{gathered}`}
              now={`Re = ${fmt(ctx.re, 0)} (${ctx.regime}), k = ${fmt(ctx.k, 3)}, Q read = ${fmt(ev.flow.readLpm, 2)} L/min`}
            >
              The path sees the centre-weighted velocity; k converts it to the mean. A single-point calibration fixes k, so a
              regime change biases flow.
            </Eq>
            <Eq
              title="Timing jitter (cross-correlation)"
              tex={String.raw`\sigma_t = \frac{1}{2\pi f}\sqrt{\frac{2}{\mathrm{SNR}\; f_s\, E\, \tau_r}},\qquad \tau_r = \frac{Q}{\pi f}`}
              now={`σ_t = ${fmt(ctx.sigmaTShot * 1e9, 2)} ns per shot, ${fmt(ctx.sigmaTRead * 1e9, 2)} ns after ${d.averaging} averages`}
            >
              The Cramér–Rao bound for a narrowband pulse, doubled because both records are noisy. The simulation agrees within 25
              %.
            </Eq>
            <Eq
              title="Thermistor lag"
              tex={String.raw`\tau\,\frac{dT_m}{dt} = T_g - T_m,\qquad \hat T_g = T_m + \tau\,\frac{dT_m}{dt}`}
              now={`τ = ${fmt(ctx.tau, 2)} s at this flow (${fmt(d.tauStillS, 1)} s in still air)`}
            >
              The bead lags the gas. τ falls with flow (Ranz–Marshall: Nu = 2 + 0.6 Re^½ Pr^⅓). Lag compensation adds back
              τ·dT/dt.
            </Eq>
            <Eq
              title="Error budget"
              tex={String.raw`\varepsilon_{RSS} = \sqrt{\sum_i \varepsilon_i^2},\qquad \varepsilon_{worst} = \Big|\sum \varepsilon_{bias}\Big| + 2\sigma_{random}`}
              now={`RSS ±${fmt(ev.budget.totalPp, 2)} pp, worst case ±${fmt(ev.budget.worstPp, 2)} pp`}
            >
              Each source is switched on alone through the full measurement chain, not through linear sensitivities.
            </Eq>
          </div>
        </Section>

        <Section
          id="benchmark"
          title="Benchmark"
          intro="The nearest commercial parts are Cubic's Gasboard ultrasonic modules. The 7500K-OAQ we examined measures flow only; the 7500H adds O₂."
        >
          <div className="overflow-x-auto rounded-panel border border-line bg-panel">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-faint">
                  <th className="px-4 py-2 font-normal">Sensor</th>
                  <th className="px-4 py-2 font-normal">O₂ accuracy</th>
                  <th className="px-4 py-2 font-normal">Flow accuracy</th>
                  <th className="px-4 py-2 font-normal">Response</th>
                  <th className="px-4 py-2 font-normal">Cost</th>
                </tr>
              </thead>
              <tbody>
                {bench.map((b) => (
                  <tr key={b.name} className="border-b border-line/60 last:border-0">
                    <td className="px-4 py-2 text-fg">{b.name}</td>
                    <td className="px-4 py-2 font-mono text-xs text-fg">{b.o2}</td>
                    <td className="px-4 py-2 text-muted">{b.flow}</td>
                    <td className="px-4 py-2 text-muted">{b.resp}</td>
                    <td className="px-4 py-2 text-muted">{b.cost}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-faint">
            Our figures are model predictions at FiO₂ 60 %, 30 L/min, 30 °C, dry gas. The commercial figures are datasheet claims.
          </p>
        </Section>

        <Section
          id="egypt"
          title="Parts we can buy in Egypt"
          intro="December 2026 listings from local shops. Confirm price and stock before buying."
        >
          <div className="overflow-x-auto rounded-panel border border-line bg-panel">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-faint">
                  <th className="px-4 py-2 font-normal">Role</th>
                  <th className="px-4 py-2 font-normal">Part</th>
                  <th className="px-4 py-2 font-normal">Note</th>
                  <th className="px-4 py-2 text-right font-normal">Price</th>
                </tr>
              </thead>
              <tbody>
                {local.map((p) => (
                  <tr key={p.id} className="border-b border-line/60 last:border-0">
                    <td className="px-4 py-2 text-muted">{slotLabel[p.slot]}</td>
                    <td className="px-4 py-2 text-fg">{p.name}</td>
                    <td className="px-4 py-2 text-xs text-muted">{p.note}</td>
                    <td className="px-4 py-2 text-right font-mono whitespace-nowrap tabular text-fg">
                      {fmt(p.priceEgp, 0)} EGP{p.estimated ? '*' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-faint">* estimated (mechanical parts). Imported parts are listed on the Build page.</p>
        </Section>

        <Section id="assumptions" title="Assumptions" intro="State these alongside any figure from the studio.">
          <ul className="grid gap-2 text-sm text-muted">
            {[
              'Calibration in dry air at the calibration temperature solves for the path length L; a constant thermistor offset is absorbed by it.',
              'Ultrasound absorption ≈ 1.3 dB/m at 40 kHz, scaling as f^1.5 (ISO 9613-1 extrapolated). SNR falls as 10·log10(L / 100 mm).',
              'Timing jitter: Cramér–Rao bound for cross-correlation; noise / slope for threshold and TDC (TDC averages 5 stops).',
              'Compensation residuals: lag 15 % of the lag error; length 10 % of α; RH sensor ±3 %RH; k(Re) 1 %.',
              'Concentrator gas is 93 % O₂, 4.5 % Ar, 2.5 % N₂. Water vapour pressure from the Magnus formula.',
              'Imported part prices and some local mechanical prices are estimates and are marked as such.',
            ].map((a) => (
              <li key={a} className="rounded-xl border border-line bg-panel px-4 py-2.5">
                {a}
              </li>
            ))}
          </ul>
        </Section>

        <Section
          id="references"
          title="Datasheets and references"
          intro="The figures in the parts library and the model come from these documents."
        >
          <ul className="grid gap-2 sm:grid-cols-2">
            {REFERENCES.map((r) => (
              <li key={r.name} className="rounded-xl border border-line bg-panel px-4 py-2.5">
                {r.url ? (
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm text-fg underline decoration-faint underline-offset-2 hover:decoration-fg"
                  >
                    {r.name}
                  </a>
                ) : (
                  <span className="text-sm text-fg">{r.name}</span>
                )}
                <span className="block text-xs text-muted">{r.use}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  )
}
