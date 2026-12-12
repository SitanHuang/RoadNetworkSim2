import type { City } from '../core/model.ts'
import { dt } from '../core/simulation.ts'
import { Game } from './game.ts'

export type Scenario = { city: City; scale: number; minutes: number }

export function prepare({ city, scale, minutes }: Scenario, progress?: (minutes: number) => void) {
  const game = new Game(city, 7.25 * 3600)
  game.scale = scale
  for (let minute = 1; minute <= minutes; minute++) {
    for (let tick = 0; tick < 60 / dt; tick++) game.step()
    progress?.(minute)
  }
  return game
}
