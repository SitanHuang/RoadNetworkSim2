import type { City } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { accessibility } from '../city/access.ts'
import type { Market } from '../city/development.ts'
import { landAccess } from './access.ts'
import { scoreLand } from './valuation.ts'
export type { LandReading } from './valuation.ts'

export function landStudy(
  city: City,
  sim: Simulation,
  options: { access?: Map<number, number>; market?: Market } = {},
) {
  const links = options.access ?? accessibility(city, sim, undefined, false)
  return scoreLand(city, landAccess(city, sim), links, options.market)
}
