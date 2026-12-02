import type { Design } from '../physics/types'

/**
 * Parts library for the configurator. Egyptian prices are December 2026
 * listings (docs/datasheet-library.md); imported parts are estimates and are
 * flagged as such everywhere they appear.
 *
 * Each part carries the design parameters it sets. A build is one part per
 * slot; the timing method follows from the parts (TDC chip → tdc; an ADC
 * with ≥ 4 samples per cycle → xcorr; otherwise threshold capture).
 */

export type Slot = 'transducer' | 'driver' | 'amp' | 'mcu' | 'tdc' | 'thermistor' | 'tube'
export type Availability = 'egypt' | 'import'

export interface Part {
  id: string
  slot: Slot
  name: string
  priceEgp: number
  availability: Availability
  /** Price is an estimate (imported parts). */
  estimated: boolean
  /** File under datasheets/ (or datasheets/egypt-local/). */
  datasheet?: string
  /** Design parameters this part sets. */
  patch: Partial<Design>
  /** SNR change relative to a 20 Vpp drive, dB (drivers only). */
  snrDeltaDb?: number
  /** Short note shown on the part chip. */
  note: string
}

export const SLOTS: { slot: Slot; label: string }[] = [
  { slot: 'transducer', label: 'Transducers (pair)' },
  { slot: 'driver', label: 'Transmit driver' },
  { slot: 'amp', label: 'Receive amplifier' },
  { slot: 'mcu', label: 'Microcontroller' },
  { slot: 'tdc', label: 'Timing chip' },
  { slot: 'thermistor', label: 'Temperature sensor' },
  { slot: 'tube', label: 'Flow tube' },
]

/** PCB, connectors, CD4053B TX/RX switch, passives. Estimated. */
export const FIXED_COST_EGP = 150

export const PARTS: Part[] = [
  // ── transducers (price for the pair) ─────────────────
  {
    id: 'manorshi40', slot: 'transducer', name: 'Manorshi 40 kHz pair', priceEgp: 120, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/Manorshi_MSO-P1040H07T_40kHz_TX.pdf',
    patch: { freqKHz: 40, q: 15, snrRefDb: 34 }, note: 'Q ≈ 15–20, 115 dB SPL, up to 40 Vpp',
  },
  {
    id: 'hcsr04', slot: 'transducer', name: 'HC-SR04 (harvested pair)', priceEgp: 40, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/HC-SR04_ElecFreaks.pdf',
    patch: { freqKHz: 40, q: 20, snrRefDb: 28 }, note: 'Separate TX and RX, poorly matched for two-way use',
  },
  {
    id: 'murata40', slot: 'transducer', name: 'Murata MA40S4S/R pair', priceEgp: 450, availability: 'import', estimated: true,
    datasheet: 'Murata_MA40S4S_MA40S4R.pdf',
    patch: { freqKHz: 40, q: 18, snrRefDb: 36 }, note: 'Matched TX/RX, well characterised',
  },
  {
    id: 'unictron200', slot: 'transducer', name: 'Unictron 200 kHz pair', priceEgp: 1500, availability: 'import', estimated: true,
    datasheet: 'Unictron_A200M7.pdf',
    patch: { freqKHz: 200, q: 8, snrRefDb: 38 }, note: 'Gas-flow grade, broadband, short ring-down',
  },

  // ── drivers ──────────────────────────────────────────
  {
    id: 'gpio', slot: 'driver', name: 'MCU pin, direct', priceEgp: 0, availability: 'egypt', estimated: false,
    patch: {}, snrDeltaDb: 20 * Math.log10(3.3 / 20), note: '3.3 Vpp only',
  },
  {
    id: 'l298n', slot: 'driver', name: 'L298N H-bridge', priceEgp: 60, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/ST_L298.pdf', patch: {}, snrDeltaDb: 0, note: '≈ 20 Vpp from a 10 V rail',
  },
  {
    id: 'ir2110', slot: 'driver', name: 'IR2110 full bridge', priceEgp: 160, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/Infineon_IR2110.pdf', patch: {}, snrDeltaDb: 20 * Math.log10(40 / 20),
    note: '40 Vpp, the transducer limit (incl. MOSFETs)',
  },

  // ── receive amplifier ───────────────────────────────
  {
    id: 'lm358', slot: 'amp', name: 'LM358', priceEgp: 5, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/TI_LM358.pdf', patch: { ampGbwMHz: 1, gainDb: 30 }, note: '1 MHz GBW',
  },
  {
    id: 'tl072', slot: 'amp', name: 'TL072', priceEgp: 8, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/TI_TL072.pdf', patch: { ampGbwMHz: 3, gainDb: 30 }, note: '3 MHz GBW, JFET input',
  },
  {
    id: 'opa2350', slot: 'amp', name: 'OPA2350', priceEgp: 220, availability: 'import', estimated: true,
    patch: { ampGbwMHz: 38, gainDb: 30, snrRefDb: undefined }, note: '38 MHz GBW, rail-to-rail',
  },

  // ── microcontroller ─────────────────────────────────
  {
    id: 'f103', slot: 'mcu', name: 'Blue Pill STM32F103', priceEgp: 160, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/ST_STM32F103x8_xB.pdf', patch: { adcMsps: 1, adcBits: 12, timerMHz: 72, averaging: 4 },
    note: '1 MS/s ADC, 72 MHz',
  },
  {
    id: 'f401', slot: 'mcu', name: 'Black Pill STM32F401', priceEgp: 225, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/ST_STM32F401xB_xC.pdf', patch: { adcMsps: 2.4, adcBits: 12, timerMHz: 84, averaging: 8 },
    note: '2.4 MS/s ADC, 84 MHz',
  },
  {
    id: 'f411', slot: 'mcu', name: 'Black Pill STM32F411', priceEgp: 420, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/ST_STM32F411xC_xE.pdf', patch: { adcMsps: 2.4, adcBits: 12, timerMHz: 100, averaging: 8 },
    note: '2.4 MS/s ADC, 100 MHz, FPU',
  },
  {
    id: 'g474', slot: 'mcu', name: 'Nucleo STM32G474', priceEgp: 1800, availability: 'import', estimated: true,
    datasheet: 'ST_STM32G474_datasheet.pdf', patch: { adcMsps: 4, adcBits: 12, timerMHz: 170, averaging: 16 },
    note: '4 MS/s ADC, 184 ps HRTIM, 170 MHz',
  },

  // ── timing chip ─────────────────────────────────────
  {
    id: 'notdc', slot: 'tdc', name: 'None (MCU does the timing)', priceEgp: 0, availability: 'egypt', estimated: false,
    patch: {}, note: 'Cross-correlation or timer capture',
  },
  {
    id: 'tdc1000', slot: 'tdc', name: 'TI TDC1000 + TDC7200', priceEgp: 750, availability: 'import', estimated: true,
    datasheet: 'TI_TDC1000.pdf', patch: { tdcResPs: 55, ampGbwMHz: 0 },
    note: 'Integrated AFE + 55 ps TDC; replaces the op-amp',
  },

  // ── temperature sensor ──────────────────────────────
  {
    id: 'mf52', slot: 'thermistor', name: 'MF52 epoxy NTC 10k', priceEgp: 2, availability: 'egypt', estimated: false,
    datasheet: 'egypt-local/Cantherm_MF52_NTC.pdf',
    patch: { beadMm: 2.5, dissStillMWperK: 2, tauStillS: 7, tempOffsetK: 1.2, bTol: 0.01 }, note: 'τ ≤ 7 s, ±5 % R25',
  },
  {
    id: 'probe', slot: 'thermistor', name: 'NTC steel probe 10k', priceEgp: 45, availability: 'egypt', estimated: false,
    patch: { beadMm: 4, dissStillMWperK: 3, tauStillS: 15, tempOffsetK: 0.24, bTol: 0.01 }, note: 'Robust, very slow (τ ≈ 15 s, estimated)',
  },
  {
    id: 'b57540', slot: 'thermistor', name: 'TDK B57540G1103 glass bead', priceEgp: 150, availability: 'import', estimated: true,
    datasheet: 'TDK_B57540G_glass_bead_NTC.pdf',
    patch: { beadMm: 0.8, dissStillMWperK: 0.4, tauStillS: 3, tempOffsetK: 0.24, bTol: 0.01 }, note: 'Ø0.8 mm, τ ≈ 3 s, ±1 % R25',
  },

  // ── tube ────────────────────────────────────────────
  {
    id: 'pla', slot: 'tube', name: '3D-printed PLA tube', priceEgp: 50, availability: 'egypt', estimated: true,
    patch: { tubeAlphaPerK: 68e-6 }, note: 'α ≈ 68 ppm/K',
  },
  {
    id: 'alu', slot: 'tube', name: 'Machined aluminium tube', priceEgp: 400, availability: 'egypt', estimated: true,
    patch: { tubeAlphaPerK: 23e-6 }, note: 'α ≈ 23 ppm/K',
  },
]

export const PART_BY_ID = Object.fromEntries(PARTS.map((p) => [p.id, p])) as Record<string, Part>

export function partsFor(slot: Slot, egyptOnly = false): Part[] {
  return PARTS.filter((p) => p.slot === slot && (!egyptOnly || p.availability === 'egypt'))
}

/** The Milestone 2 prototype as parts. */
export const M2_BUILD: Record<Slot, string> = {
  transducer: 'manorshi40',
  driver: 'l298n',
  amp: 'tl072',
  mcu: 'f411',
  tdc: 'notdc',
  thermistor: 'mf52',
  tube: 'pla',
}
