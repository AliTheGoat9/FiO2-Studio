# Datasheet and guide library

Sources found so far for every part and standard in the Milestone 2 design. Figures marked *(listing)* come from distributor pages or search snippets and must be checked against the PDF before we put them in the app or the report.

Local copies are in `../datasheets/` (international parts) and `../datasheets/egypt-local/` (parts sold in Egypt). Added by hand: `Murata_MA40S4S_MA40S4R.pdf` (Doc. DM-U16-483 Rev.2), `Airmar_AT200.pdf`, `TDK_B57540G_glass_bead_NTC.pdf`, `ScioSense_TDC-GP22.pdf` (DB_GP22_en V0.9), `Murata_MA_series_catalogue_MA200A1_MA400A1.pdf`, `Cubic_Gasboard-7500K-OAQ_technical_specification.pdf` (full 13-page spec; the older cover-only file is kept but superseded), and in `egypt-local/`: `Cantherm_MF52_NTC.pdf`, `Infineon_IR2110.pdf`, `Manorshi_MSO-P1040H07T_40kHz_TX.pdf`.

### Figures read from these datasheets

| Part | Figures (from the PDF) | What it changes for us |
|---|---|---|
| TDK B57540G1103 (glass bead, 10 kΩ) | Bead Ø0.8 mm; thermal time constant **≈ 3 s in still air**; dissipation 0.4 mW/K; heat capacity 1.3 mJ/K; B25/100 = 3625 K ±1 %; max 18 mW; up to 250 °C | Milestone 2 assumed τ ≈ 1 s for the prototype bead. 3 s is a still-air figure; in moving gas τ falls with flow, so the app should model τ(flow) rather than a constant. Self-heating: 0.1 mW → 0.25 K error, so keep bridge current low. |
| Cantherm MF52 (local epoxy bead) | Epoxy (ethoxyline) bead Ø2–4 mm; **τ ≤ 7 s in still air**; dissipation ≥ 2.0 mW/°C; tolerances ±1…±10 % | About 2× slower than the glass bead: dynamic-lag error roughly doubles. A clear trade-off figure: local and cheap vs fast and imported. |
| Manorshi MSO-P1040H07T (local 40 kHz TX) | 40 ± 1 kHz; SPL ≥ 115 dB; 2200 pF ±25 %; directivity 80° ± 15° (−6 dB); max 40 Vpp; −20…+80 °C; SPL curve −6 dB width ≈ 39–41 kHz (Q ≈ 15–20) | Usable for the prototype; wide beam means wall reflections in a 22 mm tube must be considered. |
| Murata MA series catalogue | MA40S4S SPL ~120 dB and MA40S4R sensitivity ~−63 dB at 40 kHz; also **MA200A1 (200 kHz) and MA400A1 (400 kHz)** with acoustic matching layer, aluminium case, ±2–3° beam | A sharper-beam high-frequency premium tier from the same maker. Check current availability; this is an older catalogue. |
| ScioSense TDC-GP22 | 2-channel TDC dedicated to ultrasonic heat/water meters (resolution details inside) | TDC alternative for the configuration tool. |
| Infineon IR2110 | High/low-side gate driver | Discrete MOSFET H-bridge option. |

## Parts available in Egypt (December 2026 listings — confirm price and stock before buying)

| Subsystem | Local part | Price | Shop | Datasheet (local copy) | Fit for our design |
|---|---|---|---|---|---|
| Transducers | MSO-SAZ1040DH07TR 40 kHz transceiver | 60 EGP | [Makers Electronics](https://makerselectronics.com/product/ultrasonic-piezo-t-mso-saz1040dh07tr/) | none found — measure f₀ and bandwidth ourselves | Prototype option |
| Transducers | HC-SR04 module (contains a 40 kHz TX/RX pair, TCT40-16 class) | 40 EGP | [Makers Electronics](https://makerselectronics.com/product/hc-sr04-ultrasonic-sensor-detector/) | `HC-SR04_ElecFreaks.pdf` (module) + `../TCT40-16_TR.pdf` (transducers) | Desolder the two cans; the module's own timing is threshold-based and unusable for us |
| MCU | Black Pill STM32F411CEU6 | 385–460 EGP | [Future Electronics](https://store.fut-electronics.com/products/black-pill-v2-0-stm32f411ceu6) · [Pricena](https://eg.pricena.com/en/product/black-pill-v3-1-stm32f411ceu6-default-title-price-in-Egypt-27122468) | `ST_STM32F411xC_xE.pdf` | **Recommended**: 12-bit ADC up to 2.4 MS/s, DMA, 100 MHz |
| MCU | Black Pill STM32F401RCT6 | 225 EGP | [Makers Electronics](https://makerselectronics.com/product/stm32f401rct6-stm32-development-boa/) | `ST_STM32F401xB_xC.pdf` | OK: 2.4 MS/s ADC, 84 MHz |
| MCU | Blue Pill STM32F103C8T6 | 125–200 EGP | [Makers Electronics](https://makerselectronics.com/product/stm32f103c8t6-blue-pill-development/) | `ST_STM32F103x8_xB.pdf` | Marginal: 1 MS/s ADC, just meets the ≥ 1 MS/s spec |
| Analog switch | CD4053B (PDIP-16) | 15 EGP | [Makers Electronics](https://makerselectronics.com/ar/product/4053-single-8-channel-analog-multiplexer-or-demultiplexer-with-logic-level-conversion/) | `../TI_CD4053B.pdf` | As designed |
| Op-amp | TL072 (dual, 3 MHz GBW) | 8 EGP | [Makers Electronics](https://makerselectronics.com/product-tag/tl072/) | `TI_TL072.pdf` | **Use this**: two stages of ~30 dB each need ~1.3 MHz GBW at 40 kHz |
| Op-amp | LM358 (dual, 0.7 MHz GBW) | 3.5–6 EGP | [Makers Electronics](https://makerselectronics.com/product/lm358) | `TI_LM358.pdf` | **Not enough bandwidth** for 40–60 dB at 40 kHz |
| Driver | L298N dual full bridge | 50–65 EGP | [Makers Electronics](https://makerselectronics.com/product/l298n-dual-full-bridge-driver-ics-46v-4a-multiwatt15-v) | `ST_L298.pdf` | Works as a 12–20 Vpp burst H-bridge at 40 kHz (slow, but adequate for 8 cycles) |
| Driver | IR2110 high/low-side gate driver | 95 EGP | [Makers Electronics](https://makerselectronics.com/product-category/ics/drivers/) | link: [Infineon IR2110](https://www.infineon.com/dgdl/Infineon-IR2110-DataSheet-v01_00-EN.pdf?fileId=5546d462533600a4015355c80333167e) | For a discrete MOSFET H-bridge |
| Thermistor | MF52A103J3950 10 kΩ ±5 %, β 3950 | 2 EGP | [Makers Electronics](https://makerselectronics.com/product/ntc-thermistor-10k-%c2%b15-3950k-p1-7mm-mf52a103j3950/) | link only | Epoxy bead, slower (τ several s); needs 2-point calibration |
| Thermistor | 10 kΩ 1 % β 3950 waterproof probe | 40–50 EGP | [Makers Electronics](https://makerselectronics.com/product/ntc-thermistor-temperature-sensor-probe-10k-1-3950-waterproof-1m/) | link only | Too slow for in-breath tracking (metal sleeve) — static reference only |

Not found locally: TDC1000 / TDC7200, STM32G474, glass-bead fast NTC, 200 kHz air transducers → these stay "import" options in the configuration tool, flagged as not locally available.

## Transducers

| Part | Role | Key figures | Source |
|---|---|---|---|
| Murata MA40S4S / MA40S4R | 40 kHz open-type TX / RX (prototype choice) | 40 kHz, 120 dB max SPL (TX), −40…+85 °C; not for outdoor use or water *(listing)* | [Murata datasheet (Mouser copy)](https://www.mouser.com/datasheet/3/76/1/MA40S4S.pdf) · [Murata ultrasonic catalogue](https://www.murata.com/products/productdata/8797589340190/MASPOPSE.pdf) · [Murata technology guide](https://www.murata.com/products/sensor/ultrasonic/design-development/technology) · [Murata application note (TTI)](https://www.ttieurope.com/content/dam/tti-europe/manufacturers/murata/resources/applinote_maopn.pdf) |
| TCT40-16T / R | 40 kHz low-cost alternative (locally available) | 40 ± 0.5 kHz (T), ≥117 dB SPL, RX sensitivity ≥ −65 dB (0 dB = 1 V/Pa), max drive 80 V, −20…70 °C; no beam angle given | [TCT40-16 datasheet (SparkFun)](https://docs.sparkfun.com/SparkFun_Ultrasonic_Distance_Sensor-Qwiic/assets/component_documentation/TCT40-16-T-R.pdf) |
| Unictron A200 series | 200 kHz gas-flow transducers (premium tier) | A200M7: 1.6 MPa, −30…+70 °C, IP68 *(listing)* | [A200M7 spec sheet](https://d3ua1wm7iroa4g.cloudfront.net/ultrasonic-transducers/wp-content/uploads/sites/8/2024/12/A200M7_specsheet_V02-en-1.pdf) · [A200D1 spec sheet](https://d3ua1wm7iroa4g.cloudfront.net/ultrasonic-transducers/wp-content/uploads/sites/8/2022/07/A200D1_specsheet_V0.2-en.pdf) · [Gas-flow transducer brochure](https://d3ua1wm7iroa4g.cloudfront.net/ultrasonic-transducers/wp-content/uploads/sites/8/2025/08/Ultrasonic-Gas-Flow-Meter-Transducer-Brochure.pdf) |
| CeramTec 200 kHz gas sensor | 200 kHz alternative | 210 ± 10 kHz; ≥17 mVpp received at 150 mm with 20 Vpp, 30-cycle drive | [CeramTec datasheet](https://ceramtec-group.com/fileadmin/user_upload/Corporate/11_Downloads/17_Measurement_and_Sensors/Datasheet_CeramTec_GasSensor_EN_09-2024.pdf) |
| Airmar AT200 | 200 kHz air transducer | not yet read | [AT200 datasheet](https://www.mouser.com/datasheet/3/59/1/AT200.pdf) |

## Timing front ends

| Part | Role | Source |
|---|---|---|
| TI TDC1000 + TDC7200 | Ultrasonic AFE + picosecond stopwatch (TDC option) | [TDC7200 datasheet, application section](https://www.ti.com/document-viewer/TDC7200/datasheet/application_and_implementation) · [SNAA284: analog design for ultrasonic gas flow meters](https://ti.com/lit/pdf/snaa284) · [SNAA220: ultrasonic sensing intro](https://ti.com/lit/pdf/snaa220) · [SNIA020: ToF flow sensing](https://ti.com/lit/an/snia020/snia020.pdf) · [SLAA958: gas-metering transducer selection (200 vs 400/500 kHz)](https://ti.com/lit/pdf/SLAA958) |
| ScioSense TDC-GP22 | Alternative TDC | to find |

## Microcontroller

| Part | Key figures | Source |
|---|---|---|
| STM32G474 | 5 × 12-bit ADCs at 4 MS/s (0.25 µs), 16-bit with hardware oversampling, 16-channel DMA | [ST product page](https://www.st.com/en/microcontrollers-microprocessors/stm32g474re.html) — datasheet + reference manual RM0440 on the same page |

## Temperature sensors

| Part | Key figures | Source |
|---|---|---|
| TDK B57540G1103F005 | 10 kΩ glass bead ±1 %, B25/85 = 3612 K, −55…200 °C *(listing)*; time constant not in listing | [Digi-Key listing](https://www.digikey.com.br/en/products/detail/tdk/B57540G1103F005/2803358) |
| Analog Technologies ATH10KR55B3950K | 10 kΩ, 0.55 mm glass bead, β = 3950 K *(listing)* | [Digi-Key listing](https://www.digikey.com.br/en/products/detail/analog-technologies-inc/ATH10KR55B3950K/26254588) |
| Steinhart & Hart 1968 | Calibration equation | Milestone 2 ref [14] |

Still needed: a datasheet that states the **time constant in moving air** (TDK B57540 series catalogue or Semitec).

## Reference product

| Product | Key figures | Source |
|---|---|---|
| Cubic Gasboard-7500 family | 7500H: ±1.5 % FS O₂, ±0.2 L/min flow, response <1.5 s (O₂) / <0.3 s (flow); 7500HA-BC: 0–100 % O₂, 0–2 L/min *(listing)* | [7500K technical specification](https://pdf.medicalexpo.com/pdf/cubic-sensor-instrument-co-ltd/gasboard-7500k-technical-specification/100101-245597.html) · [7500E/C catalogue](https://pdf.directindustry.com/pdf/cubic-sensor-instrument-co-ltd/ultrasonic-gas-flow-oxygen-sensor-gasboard7500e-c/54752-763254.html) · [7500H listing](https://www.directindustry.com/prod/cubic-sensor-and-instrument-co-ltd/product-54752-2354334.html) |

These give us a real-world benchmark to compare our ±5 % / ±2 % tiers against.

### Gasboard-7500K-OAQ (full spec V1.0, 2 Aug 2020 — `Cubic_Gasboard-7500K-OAQ_technical_specification.pdf`)

Replaces `Cubic_Gasboard-7500K_spec_cover_only.pdf`.

| Item | Figure |
|---|---|
| Measures | **Flow and gas temperature only** — the UART frame has no O₂ field (DF7–DF8 reserved) |
| Flow range | 0–20 L/min (volume flow at actual T and p) |
| Flow accuracy | ±3 % of reading or ±0.3 L/min, whichever applies, at 5–45 °C |
| Resolution | 0.01 L/min; temperature 0.1 °C |
| Response time | ≤ 0.3 s; streams a frame every 0.5 s (2 Hz) by default |
| Compensation | "Full-scale matrix" temperature + humidity compensation (factory lookup table); self-calibrating, no drift claimed |
| Operating | −20…60 °C, 0–95 %RH non-condensing |
| Supply | 4.75–12.5 V DC, ripple < 50 mV, ≤ 35 mA |
| Interface | UART TTL 5 V, 9600 8N1; frame `11 LEN CMD DATA CS`, CS = 256 − Σ; read = `11 01 01 ED`; flow = (DF3·256+DF4)/100, T = (DF5·256+DF6)/10 |
| Mechanics | Board 120 × 30 × 22 mm; tube Ø12 mm; transducers at the tube ends (axial path); ports 84 mm apart; JST PH2.0 connectors |
| Reliability | Flow tested at 3/5/8 L/min, n = 70, 0 failures; 96 h cold/hot storage and operation; 10 thermal-shock cycles; 500 h at 40 °C/95 %RH |
| Cautions | Keep away from compressor heat; no use in steam, abnormal pressure or low temperature **without compensation** |

What it means for us:
- Same principle as ours (axial ultrasonic ToF in a straight tube), but sized for an oxygen concentrator: 20 L/min in a 12 mm bore, against our 120 L/min in 22 mm. Its peak velocity (~2.9 m/s) is about half of ours (~5.3 m/s).
- Commercial flow benchmark: ±3 %, ≤ 0.3 s. The O₂ benchmark stays the 7500H figures above (±1.5 % FS, < 1.5 s).
- Its own warnings about humidity, pressure and temperature confirm our cross-sensitivity list. Its "matrix compensation" is the 2-D calibration table our Configuration tool should offer.
- The UART frame is simple enough that the Studio can emit the same frame format from simulated readings (a "virtual sensor" output).

## Standards and physics references

| Item | Use | Source |
|---|---|---|
| ISO 80601-2-55:2018 | Respiratory gas monitors, O₂ measurement accuracy clause 201.12.1.101 (exact numbers need the standard) | [ISO page](https://www.iso.org/standard/67241.html) |
| ISO 80601-2-12:2020 | Critical-care ventilators (Milestone 2 ref [17]) | — |
| ISO 9613-1 | Air absorption; tables stop at 10 kHz, so 40 kHz is an extrapolation of its formula | [ISO 9613-1 sample](https://cdn.standards.iteh.ai/samples/17426/3a2d69b767024b74805b83b063a91445/ISO-9613-1-1993.pdf) · [formula summary](https://sengpielaudio.com/AirdampingFormula.htm) |
| Cramer 1993 | Speed of sound in humid air with CO₂ | Milestone 2 ref [15] |
| Knapp & Carter 1976 | Generalised cross-correlation | Milestone 2 ref [13] |
