import { expose } from 'comlink'
import { mcSummary } from '../physics/budgetView'
import { sweep1D, sweep2D, tornado } from '../physics/sweep'

/** Heavy computations off the main thread so sliders never stutter. */
const api = { sweep1D, sweep2D, tornado, mcSummary }

export type ComputeApi = typeof api

expose(api)
