import { innerBeijing } from './beijing-inner.ts'
import { prepare, type Scenario } from './prepare.ts'
import { linton } from './linton.ts'
import { populatedBeijing } from './beijing-urban.ts'
import { populatedChicago } from './chicago-urban.ts'
import { beijing } from './beijing.ts'
import { metropolis, starter } from './scenarios.ts'
import { emptyCity } from '../core/model.ts'
import { installTransit } from '../transit/scenario.ts'
import { preset } from '../presets/index.ts'

export function scenario(key: string): Scenario {
  const [region, kind] = key.split('-')
  const terrainOnly = kind === 'terrain'
  const geographic =
    region === 'sf' || region === 'vegas' || region === 'capital' || region === 'chicago'
  const layouts: Record<string, () => ReturnType<typeof emptyCity>> = {
    linton,
    beijing,
    'beijing-urban': populatedBeijing,
    'beijing-inner': innerBeijing,
    'chicago-urban': populatedChicago,
    millbrook: starter,
    northmoor: () => installTransit(metropolis()),
    empty: emptyCity,
  }
  const city = geographic && kind !== 'urban' ? preset(region, terrainOnly) : layouts[key]()
  if (key !== 'beijing') city.boundary = 1
  city.naming = region === 'capital' || region === 'beijing' ? 'zh' : 'en'
  // Linton starts with a 1.45× morning peak and no scheduled service.
  city.mobility = key === 'linton' ? { parkingRate: 75 } : {}
  city.walk = { enabled: true, share: 0.6, paths: [] }

  const rates: Record<string, number> = {
    linton: 1.45,
    northmoor: 0.4,
    'beijing-urban': 0.6,
    'beijing-inner': 0.55,
  }
  const minutes = key === 'empty' || terrainOnly ? 0 : 30
  const urban = kind === 'urban' || key === 'beijing-inner'
  return {
    city,
    market: key === 'beijing-inner' ? 'regional' : urban ? 'city' : undefined,
    ongoingProjects: urban,
    scale: geographic ? 0.7 : (rates[key] ?? 1),
    minutes,
  }
}

export function example(key: string) {
  const game = prepare(scenario(key))
  if (key === 'millbrook') game.policy.settlement = 'organic'
  return game
}
