import { expose } from 'comlink'
import { sweep1D, sweep2D, tornado } from '../physics/sweep'

/** Heavy computations off the main thread so sliders never stutter. */
const api = { sweep1D, sweep2D, tornado }

export type ComputeApi = typeof api

expose(api)
