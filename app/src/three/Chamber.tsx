import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import * as THREE from 'three'
import { DRY_AIR, speedOfSound } from '../physics/gas'
import type { Context } from '../physics/sensor'
import { powerLawN } from '../physics/tof'

/**
 * The flow chamber, drawn from the current design.
 *
 * Scale: 1 scene unit = 40 mm along the axis. The bore is drawn 1.6× wider
 * so the gas is visible. Sound is slowed so a pulse crosses 100 mm of air in
 * 1.6 s; the speed ratio between gases is exact. Flow's effect on the waves
 * (v/c ≈ 1.5 % at 120 L/min) is exaggerated ×10 and labelled as such.
 */

const MM = 1 / 40
const BORE_EXAGGERATION = 1.6
const AIR_TRANSIT_S = 1.6
const C_REF = 343.2
const FLOW_ON_WAVES = 10
const PARTICLE_SPEED = 0.35 // scene units per (m/s)
const PARTICLES = 700

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

interface Geo {
  half: number
  radius: number
}

// ── glass tube: fresnel rim shader, cheap and readable on dark ──────────
const glassVertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`
const glassFragment = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
    gl_FragColor = vec4(uColor, 0.04 + 0.55 * f);
  }
`

function Tube({ half, radius }: Geo) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: glassVertex,
        fragmentShader: glassFragment,
        uniforms: { uColor: { value: new THREE.Color('#bfe3ff') } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  )
  const len = half * 2 + 0.5
  const portX = half - 0.35
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} material={mat}>
        <cylinderGeometry args={[radius, radius, len, 64, 1, true]} />
      </mesh>
      {/* end collars */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (len / 2), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[radius, 0.012, 12, 64]} />
          <meshBasicMaterial color="#5d6f7c" />
        </mesh>
      ))}
      {/* inlet and outlet ports */}
      {[-1, 1].map((s) => (
        <mesh key={`p${s}`} position={[s * portX, -radius - 0.22, 0]} material={mat}>
          <cylinderGeometry args={[radius * 0.45, radius * 0.45, 0.45, 32, 1, true]} />
        </mesh>
      ))}
    </group>
  )
}

function Transducer({ x, dir, active }: { x: number; dir: 1 | -1; active: React.RefObject<number> }) {
  const face = useRef<THREE.MeshBasicMaterial>(null)
  const sound = useMemo(() => new THREE.Color(css('--sound') || '#6cc6ff'), [])
  const idle = useMemo(() => new THREE.Color('#24313b'), [])
  useFrame(() => {
    if (!face.current) return
    const a = active.current === dir ? 1 : 0
    face.current.color.lerp(a ? sound : idle, 0.15)
  })
  return (
    <group position={[x, 0, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[-dir * 0.09, 0, 0]}>
        <cylinderGeometry args={[0.2, 0.2, 0.18, 48]} />
        <meshStandardMaterial color="#8a99a6" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh rotation={[0, dir * Math.PI / 2, 0]} position={[0.001 * dir, 0, 0]}>
        <circleGeometry args={[0.17, 48]} />
        <meshBasicMaterial ref={face} color="#24313b" toneMapped={false} />
      </mesh>
    </group>
  )
}

function Thermistor({ x, radius, beadMm }: { x: number; radius: number; beadMm: number }) {
  const r = Math.max(0.02, beadMm * MM * 1.2)
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, radius / 2 + r, 0]}>
        <cylinderGeometry args={[0.006, 0.006, radius - r, 8]} />
        <meshStandardMaterial color="#9aabb8" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, r * 0.6, 0]}>
        <sphereGeometry args={[r, 24, 16]} />
        <meshStandardMaterial color="#f5c451" emissive="#f5c451" emissiveIntensity={0.35} roughness={0.3} />
      </mesh>
    </group>
  )
}

// ── sound pulses ─────────────────────────────────────────────────────────

interface PulseProps {
  geo: Geo
  cScene: number
  cAirScene: number
  vWaveScene: number
  active: React.RefObject<number>
  showGhost: boolean
  still: boolean
}

const RINGS = 4
const RING_GAP = 0.075

function Pulses({ geo, cScene, cAirScene, vWaveScene, active, showGhost, still }: PulseProps) {
  const rings = useRef<THREE.Mesh[]>([])
  const ghost = useRef<THREE.Mesh>(null)
  const state = useRef({ t: 0, dir: 1 as 1 | -1 })
  const color = useMemo(() => new THREE.Color(css('--sound') || '#6cc6ff').multiplyScalar(1.6), [])
  const disc = useMemo(() => new THREE.CircleGeometry(geo.radius * 0.97, 48), [geo.radius])
  const ringGeo = useMemo(() => new THREE.RingGeometry(geo.radius * 0.9, geo.radius * 0.97, 48), [geo.radius])

  useFrame((_, dtRaw) => {
    const dt = still ? 0 : Math.min(dtRaw, 0.05)
    const s = state.current
    const L = geo.half * 2
    const speed = cScene + s.dir * vWaveScene
    const travel = L / speed
    const pause = 0.45
    s.t += dt
    if (s.t > travel + pause) {
      s.t = 0
      s.dir = s.dir === 1 ? -1 : 1
    }
    if (still) s.t = travel * 0.55
    active.current = s.t < 0.12 ? s.dir : 0
    const head = -s.dir * geo.half + s.dir * speed * s.t
    rings.current.forEach((m, i) => {
      if (!m) return
      const x = head - s.dir * i * RING_GAP
      const inside = s.dir === 1 ? x > -geo.half && x < geo.half : x < geo.half && x > -geo.half
      m.visible = inside && s.t <= travel
      m.position.x = x
      const mat = m.material as THREE.MeshBasicMaterial
      mat.opacity = (0.55 - i * 0.12) * (1 - 0.35 * (s.t / travel))
    })
    if (ghost.current) {
      const gx = -s.dir * geo.half + s.dir * (cAirScene + s.dir * vWaveScene) * s.t
      ghost.current.visible = showGhost && Math.abs(gx) < geo.half && s.t <= travel
      ghost.current.position.x = gx
    }
  })

  return (
    <group>
      {Array.from({ length: RINGS }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            if (m) rings.current[i] = m
          }}
          geometry={disc}
          rotation={[0, Math.PI / 2, 0]}
        >
          <meshBasicMaterial color={color} transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      ))}
      <mesh ref={ghost} geometry={ringGeo} rotation={[0, Math.PI / 2, 0]}>
        <meshBasicMaterial color="#eef3f6" transparent opacity={0.45} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

// ── gas molecules ────────────────────────────────────────────────────────

interface GasProps {
  geo: Geo
  composition: { O2: number; N2: number; Ar: number; H2O: number }
  vMean: number
  regime: Context['regime']
  re: number
  still: boolean
}

function Gas({ geo, composition, vMean, regime, re, still }: GasProps) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const seeds = useMemo(() => {
    const rand = mulberry(42)
    return Array.from({ length: PARTICLES }, () => ({
      x: rand() * 2 - 1,
      r: Math.sqrt(rand()) * 0.92,
      th: rand() * Math.PI * 2,
      pick: rand(),
      jx: rand() * 10,
    }))
  }, [])
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const colors = useMemo(
    () => ({
      O2: new THREE.Color(css('--oxygen') || '#eef3f6'),
      N2: new THREE.Color('#4b5c68'),
      Ar: new THREE.Color(css('--pressure') || '#f5c451'),
      H2O: new THREE.Color(css('--water') || '#a78bfa'),
    }),
    [],
  )

  // colour each molecule by species, in proportion to the composition
  useEffect(() => {
    const m = mesh.current
    if (!m) return
    const c = composition
    const cut = [c.O2, c.O2 + c.N2, c.O2 + c.N2 + c.Ar]
    seeds.forEach((s, i) => {
      const sp = s.pick < cut[0] ? 'O2' : s.pick < cut[1] ? 'N2' : s.pick < cut[2] ? 'Ar' : 'H2O'
      m.setColorAt(i, colors[sp])
    })
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [composition, seeds, colors])

  const profile = useMemo(() => {
    const n = powerLawN(re)
    const turbMean = (2 * n * n) / ((n + 1) * (2 * n + 1))
    const lam = (r: number) => 2 * (1 - r * r)
    const turb = (r: number) => Math.pow(Math.max(1 - r, 0), 1 / n) / turbMean
    if (regime === 'laminar') return lam
    if (regime === 'turbulent') return turb
    const w = Math.min(1, Math.max(0, (re - 2300) / 1700))
    return (r: number) => lam(r) * (1 - w) + turb(r) * w
  }, [regime, re])

  useFrame((state, dtRaw) => {
    const m = mesh.current
    if (!m) return
    const dt = still ? 0 : Math.min(dtRaw, 0.05)
    const t = state.clock.elapsedTime
    const L = geo.half * 2
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i]
      s.x += (vMean * PARTICLE_SPEED * profile(s.r) * dt) / geo.half
      if (s.x > 1) s.x -= 2
      const wob = still ? 0 : 0.012 * Math.sin(t * 2.3 + s.jx)
      const rr = s.r * geo.radius
      dummy.position.set(s.x * (L / 2), Math.cos(s.th) * rr + wob, Math.sin(s.th) * rr)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, PARTICLES]}>
      <sphereGeometry args={[0.016, 8, 6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

function mulberry(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Small text label as a camera-facing sprite (canvas texture). */
function Label({ position, children }: { position: [number, number, number]; children: string }) {
  const texture = useMemo(() => {
    const scale = 4
    const font = `${11 * scale}px "Martian Mono", ui-monospace, monospace`
    const c = document.createElement('canvas')
    const g = c.getContext('2d')!
    g.font = font
    const w = Math.ceil(g.measureText(children.toUpperCase()).width) + 8 * scale
    c.width = w
    c.height = 18 * scale
    g.font = font
    g.fillStyle = css('--faint') || '#5d6f7c'
    g.textBaseline = 'middle'
    g.fillText(children.toUpperCase(), 4 * scale, c.height / 2)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [children])
  useEffect(() => () => texture.dispose(), [texture])
  const img = texture.image as HTMLCanvasElement
  const h = 0.075
  return (
    <sprite position={position} scale={[(h * img.width) / img.height, h, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  )
}

function Scene({ ctx, still }: { ctx: Context; still: boolean }) {
  const d = ctx.d
  const half = (d.pathMm * MM) / 2
  const radius = (d.boreMm / 2) * MM * BORE_EXAGGERATION
  const geo = { half, radius }
  const unitsPerMps = (100 * MM) / (C_REF * AIR_TRANSIT_S)
  const cAir = speedOfSound(DRY_AIR, d.tempC)
  const active = useRef(0)

  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[2, 3, 4]} intensity={1.2} />
      <directionalLight position={[-3, -1, -2]} intensity={0.3} color="#6cc6ff" />
      <Tube {...geo} />
      <Transducer x={-half} dir={1} active={active} />
      <Transducer x={half} dir={-1} active={active} />
      <Thermistor x={half * 0.35} radius={radius} beadMm={d.beadMm} />
      <Pulses
        geo={geo}
        cScene={ctx.cTrue * unitsPerMps}
        cAirScene={cAir * unitsPerMps}
        vWaveScene={ctx.vPath * FLOW_ON_WAVES * unitsPerMps}
        active={active}
        showGhost={d.fio2 > 0.23}
        still={still}
      />
      <Gas geo={geo} composition={ctx.gas} vMean={ctx.vMean} regime={ctx.regime} re={ctx.re} still={still} />
      <Label position={[-half - 0.05, radius + 0.28, 0]}>transducer A</Label>
      <Label position={[half + 0.05, radius + 0.28, 0]}>transducer B</Label>
      <Label position={[half * 0.35, radius + 0.2, 0]}>NTC</Label>
      <Label position={[-half + 0.35, -radius - 0.55, 0]}>gas in</Label>
      <Label position={[half - 0.35, -radius - 0.55, 0]}>gas out</Label>
      <EffectComposer multisampling={4}>
        <Bloom luminanceThreshold={0.55} luminanceSmoothing={0.2} intensity={0.9} mipmapBlur />
      </EffectComposer>
      <OrbitControls enableZoom={false} enablePan={false} enableDamping minPolarAngle={Math.PI / 4} maxPolarAngle={(3 * Math.PI) / 4} />
    </>
  )
}

class GLBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function Fallback() {
  return (
    <div className="grid h-full place-items-center p-6 text-center text-sm text-muted">
      3D view unavailable on this device. Every number and control still works.
    </div>
  )
}

export default function Chamber({ ctx }: { ctx: Context }) {
  const [still, setStill] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setStill(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return (
    <GLBoundary fallback={<Fallback />}>
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0.4, 1.0, 4.2], fov: 35 }}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
        fallback={<Fallback />}
        aria-label="3D view of the flow chamber"
      >
        <Scene ctx={ctx} still={still} />
      </Canvas>
    </GLBoundary>
  )
}
