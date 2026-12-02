/** Number formatting helpers that keep units and precision consistent. */

export function decimalsForStep(step: number): number {
  if (step >= 1) return 0
  return Math.min(4, Math.ceil(-Math.log10(step) - 1e-9))
}

export function fmt(v: number, decimals = 2): string {
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

/** Engineering-friendly time: picks s, ms, µs or ns. */
export function fmtTime(seconds: number, digits = 3): string {
  const a = Math.abs(seconds)
  if (a >= 1) return `${seconds.toPrecision(digits)} s`
  if (a >= 1e-3) return `${(seconds * 1e3).toPrecision(digits)} ms`
  if (a >= 1e-6) return `${(seconds * 1e6).toPrecision(digits)} µs`
  return `${(seconds * 1e9).toPrecision(digits)} ns`
}

export function signed(v: number, decimals = 2): string {
  return `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v), decimals)}`
}
