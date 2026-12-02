import { expose } from 'comlink'
import { mcSummary } from '../physics/budgetView'
import { runMlExperiment } from '../physics/mlLag'
import { scanBuilds, upgradeFromCheapest } from '../physics/parts'
import { sweep1D, sweep2D, tornado } from '../physics/sweep'

/** Heavy computations off the main thread so sliders never stutter. */
const api = { sweep1D, sweep2D, tornado, mcSummary, scanBuilds, upgradeFromCheapest, runMlExperiment }

export type ComputeApi = typeof api

expose(api)
