import { create } from 'zustand'

/**
 * UI state shared across pages. The sensor design itself (gas, geometry,
 * electronics) is added in Phase 1 once the physics types exist.
 */
export type DetailMode = 'basic' | 'expert'
export type Theme = 'monitor' | 'report'

interface UIState {
  detail: DetailMode
  theme: Theme
  setDetail: (d: DetailMode) => void
  setTheme: (t: Theme) => void
}

export const useUI = create<UIState>((set) => ({
  detail: 'basic',
  theme: 'monitor',
  setDetail: (detail) => set({ detail }),
  setTheme: (theme) => {
    document.documentElement.dataset.theme = theme === 'report' ? 'report' : ''
    set({ theme })
  },
}))
