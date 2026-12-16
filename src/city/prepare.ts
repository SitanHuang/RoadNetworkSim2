import { developmentBalance } from '../economy/markets.ts'
import { densityPlan } from './density.ts'
import { Random } from '../core/demand.ts'
import { type Market, growthTarget, phaseSeconds } from './development.ts'
import type { City } from '../core/model.ts'
import { dt } from '../core/simulation.ts'
import { recordRoadStats } from './road-history.ts'
import { Game } from './game.ts'

export type Scenario = {
  city: City
  scale: number
  minutes: number
  market?: Market
  ongoingProjects?: boolean
}

export function prepare(
  { city, scale, minutes, market, ongoingProjects }: Scenario,
  progress?: (minutes: number) => void,
) {
  const game = new Game(city, 7.25 * 3600)
  game.scale = scale
  if (market) game.policy.market = market
  game.measureLand()
  if (ongoingProjects) {
    // A separate stream keeps opening construction dates independent of trip generation.
    const phases = new Random(1211)
    const labour = developmentBalance(game)
    for (const zone of city.zones) {
      const progress = Math.floor(phases.draw() * phaseSeconds)
      const plan = growthTarget(
        zone,
        game.policy,
        labour,
        game.access.get(zone.id),
        densityPlan(city, zone),
        game.land.readings.get(zone.id)?.bid,
      )
      if (plan?.status === 'building') zone.construction = progress
    }
  }
  recordRoadStats(game)
  for (let minute = 1; minute <= minutes; minute++) {
    for (let tick = 0; tick < 60 / dt; tick++) game.step()
    recordRoadStats(game)
    progress?.(minute)
  }
  return game
}
