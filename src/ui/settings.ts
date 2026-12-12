import type { Game } from '../city/game.ts'
import { renameGenerated } from '../city/names.ts'
import type { Naming } from '../city/names.ts'
import { controls } from './navigation.ts'
import { preferences } from './preferences.ts'
import type { View } from './view.ts'

export function restorePreferences() {
  controls.momentum = Number(preferences.getItem('momentum') ?? 1)
  controls.sensitivity = Number(preferences.getItem('sensitivity') ?? 1)
  document.documentElement.dataset.theme = preferences.getItem('theme') ?? 'light'
}

export function applySetting(game: Game, v: View, key: string, value: string | number | boolean) {
  if (key === 'naming') {
    game.edit((city) => {
      city.naming = value as Naming
      renameGenerated(city)
    })
    v.dirty = true
  }
  if (key === 'boundary') {
    game.edit((city) => (city.boundary = Number(value)))
    v.dirty = true
  }
  if (key === 'sensitivity' || key === 'momentum') {
    controls[key] = Number(value)
    preferences.setItem(key, String(value))
  }
  if (key === 'theme') {
    preferences.setItem('theme', String(value))
    document.documentElement.dataset.theme = String(value)
  }
  if (key === 'mode') {
    game.policy.mode = value as typeof game.policy.mode
  }
  if (key === 'rain' || key === 'frequency') game.sim.conditions[key] = Number(value)
  if (key === 'pace') game.policy.pace = Number(value)
  if (key === 'scale') game.scale = Number(value)
  if (key === 'detail') {
    v.detail = value as typeof v.detail
    v.dirty = true
  }
  if (
    key === 'labels' ||
    key === 'vehicles' ||
    key === 'nodes' ||
    key === 'lots' ||
    key === 'lanesVisible'
  ) {
    v[key] = !!value
    v.dirty = true
  }
}
