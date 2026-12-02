import { Suspense } from 'react'
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom'
import { clsx } from 'clsx'
import { routes } from '../routes'
import { useUI } from '../state/store'
import { useDesignSync } from '../state/useDesignSync'
import { ErrorBoundary } from './ErrorBoundary'
import { Tour, useTour } from './Tour'

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-md py-1" aria-label="FiO2 Studio home">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <circle cx="16" cy="18" r="4" fill="var(--oxygen)" />
        <path d="M8 18a8 8 0 0 1 16 0" fill="none" stroke="var(--sound)" strokeWidth="2" strokeLinecap="round" />
        <path
          d="M4 18a12 12 0 0 1 24 0"
          fill="none"
          stroke="var(--sound)"
          strokeOpacity=".45"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-display text-lg font-semibold tracking-tight">
        FiO<sub className="text-[0.7em]">2</sub> Studio
      </span>
    </Link>
  )
}

function DetailSwitch() {
  const detail = useUI((s) => s.detail)
  const setDetail = useUI((s) => s.setDetail)
  return (
    <div
      data-tour="detail"
      role="radiogroup"
      aria-label="Detail level"
      className="flex rounded-full border border-line bg-panel p-0.5 text-xs"
    >
      {(['basic', 'expert'] as const).map((d) => (
        <button
          key={d}
          role="radio"
          aria-checked={detail === d}
          onClick={() => setDetail(d)}
          className={clsx(
            'min-h-8 rounded-full px-3 capitalize transition-colors duration-150',
            detail === d ? 'bg-panel-2 text-fg' : 'text-muted hover:text-fg',
          )}
        >
          {d}
        </button>
      ))}
    </div>
  )
}

function TourButton() {
  const start = useTour((s) => s.start)
  return (
    <button
      onClick={start}
      className="hidden min-h-8 shrink-0 rounded-full border border-line px-3 text-xs text-muted transition-colors hover:text-fg md:block"
    >
      Tour
    </button>
  )
}

export function Shell() {
  useDesignSync()
  // carry the design (?d=…) across pages so any page's link reproduces the view
  const { search, pathname } = useLocation()
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Brand />
          <nav
            data-tour="nav"
            aria-label="Pages"
            className="-mx-1 flex min-w-0 flex-1 gap-0.5 overflow-x-auto px-1 [scrollbar-width:none]"
          >
            {routes.map((r) => (
              <NavLink
                key={r.path}
                to={{ pathname: r.path, search }}
                className={({ isActive }) =>
                  clsx(
                    'shrink-0 rounded-full px-3 py-1.5 text-sm transition-colors duration-150',
                    isActive ? 'bg-panel-2 text-fg' : 'text-muted hover:text-fg',
                    !r.core && 'italic',
                  )
                }
              >
                {r.label}
              </NavLink>
            ))}
          </nav>
          <TourButton />
          <div className="hidden sm:block">
            <DetailSwitch />
          </div>
        </div>
      </header>
      <Tour />
      <main className="flex-1">
        <Suspense fallback={<div className="p-12 font-mono text-sm text-faint">loading…</div>}>
          <ErrorBoundary resetKey={pathname}>
            <Outlet />
          </ErrorBoundary>
        </Suspense>
      </main>
    </div>
  )
}
