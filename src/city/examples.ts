import { Game } from './game.ts'
import { linton } from './linton.ts'
import { beijing } from './beijing.ts'
import { metropolis, starter } from './scenarios.ts'
import { emptyCity } from '../core/model.ts'
import { dt } from '../core/simulation.ts'
import { installTransit } from '../transit/scenario.ts'
import { preset } from '../presets/index.ts'

export function example(key: string) {
  const [region, kind] = key.split('-')
  const terrainOnly = kind === 'terrain'
  const geographic =
    region === 'sf' || region === 'vegas' || region === 'capital' || region === 'chicago'
  const layouts: Record<string, () => ReturnType<typeof emptyCity>> = {
    linton,
    beijing,
    millbrook: starter,
    northmoor: () => installTransit(metropolis()),
    empty: emptyCity,
  }
  const city = geographic ? preset(region, terrainOnly) : layouts[key]()
  if (key !== 'beijing') city.boundary = 1
  city.naming = region === 'capital' || region === 'beijing' ? 'zh' : 'en'
  city.walk = { enabled: true, share: 0.6, paths: [] }

  // Populate the network before the first morning inspection.
  const game = new Game(city, 7.25 * 3600)
  if (key !== 'empty' && !terrainOnly) {
    const rates: Record<string, number> = { linton: 1.45, northmoor: 0.4 }
    game.scale = geographic ? 0.7 : (rates[key] ?? 1)
    const warmup = 30 * 60
    for (let elapsed = 0; elapsed < warmup / dt; elapsed++) game.step()
  }
  return game
}
