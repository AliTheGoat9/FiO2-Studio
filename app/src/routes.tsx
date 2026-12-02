import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

export interface RouteDef {
  path: string
  label: string
  /** One line shown under the page title and in tooltips. */
  blurb: string
  /** Part of the Milestone 3 core, or an extra built if time allows. */
  core: boolean
  Page: LazyExoticComponent<ComponentType>
}

// Each page is its own chunk so the landing page stays light.
export const routes: RouteDef[] = [
  {
    path: '/lab',
    label: 'Lab',
    blurb: 'Change the design and watch the sensor respond.',
    core: true,
    Page: lazy(() => import('./pages/Lab')),
  },
  {
    path: '/signal',
    label: 'Signal',
    blurb: 'The received waveform, the correlation peak and cycle-skip.',
    core: true,
    Page: lazy(() => import('./pages/Signal')),
  },
  {
    path: '/sweep',
    label: 'Sweeps',
    blurb: 'Vary one or two settings across a range and plot the error.',
    core: true,
    Page: lazy(() => import('./pages/Sweep')),
  },
  {
    path: '/budget',
    label: 'Error budget',
    blurb: 'Where every percentage point of FiO₂ error comes from.',
    core: true,
    Page: lazy(() => import('./pages/Budget')),
  },
  {
    path: '/configure',
    label: 'Build',
    blurb: 'Pick parts by budget and accuracy, with Egyptian prices.',
    core: true,
    Page: lazy(() => import('./pages/Configure')),
  },
  {
    path: '/breath',
    label: 'Breath',
    blurb: 'A ventilator breath through the sensor, in real time.',
    core: false,
    Page: lazy(() => import('./pages/Breath')),
  },
  {
    path: '/compare',
    label: 'Compare',
    blurb: 'Two designs side by side.',
    core: false,
    Page: lazy(() => import('./pages/Compare')),
  },
  {
    path: '/ml',
    label: 'ML',
    blurb: 'A learned correction against the physics model.',
    core: false,
    Page: lazy(() => import('./pages/ML')),
  },
  {
    path: '/present',
    label: 'Present',
    blurb: 'The story in eight scenes, for the class demo. Arrow keys to move.',
    core: false,
    Page: lazy(() => import('./pages/Present')),
  },
  {
    path: '/theory',
    label: 'Theory',
    blurb: 'Equations, datasheets and the parts we can buy locally.',
    core: true,
    Page: lazy(() => import('./pages/Theory')),
  },
]
