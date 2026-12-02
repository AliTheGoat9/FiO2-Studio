import { useMemo } from 'react'
import { evaluate } from '../physics/sensor'
import { useDesign } from './design'

/** The current design evaluated by the physics core (about a millisecond). */
export function useEvaluation() {
  const design = useDesign((s) => s.design)
  return useMemo(() => evaluate(design), [design])
}
