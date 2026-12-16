import { Appearance, type Theme } from './appearance.ts'
import type { Game } from '../city/game.ts'
import type { Naming } from '../city/names.ts'
import { controls } from './navigation.ts'
import { preferences } from './preferences.ts'
import type { View } from './view.ts'

export let appearance: Appearance
let dark: MediaQueryList

function applyPalette() {
  document.documentElement.dataset.theme = appearance.palette(dark.matches)
}

export function restorePreferences() {
  controls.momentum = Number(preferences.getItem('momentum') ?? 1)
  controls.sensitivity = Number(preferences.getItem('sensitivity') ?? 1)
  appearance = new Appearance(preferences.getItem('theme'))
  dark = matchMedia('(prefers-color-scheme: dark)')
  dark.addEventListener('change', applyPalette)
  applyPalette()
}

export function applySetting(game: Game, v: View, key: string, value: string | number | boolean) {
  if (key.startsWith('mobility/')) {
    const field = key.slice('mobility/'.length)
    game.edit((city) => {
      if (field === 'enabled' && !value) delete city.mobility
      else if (field === 'enabled') city.mobility = {}
      else city.mobility = { ...city.mobility, [field]: Number(value) }
    })
    v.dirty = true
    return
  }
  if (key === 'naming') {
    game.metadata({ type: 'naming', naming: value as Naming })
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
    appearance.choice = value as Theme
    preferences.setItem('theme', appearance.choice)
    applyPalette()
  }
  if (key === 'mode') {
    game.policy.mode = value as typeof game.policy.mode
  }
  if (key === 'rain' || key === 'frequency') game.sim.conditions[key] = Number(value)
  if (key === 'market') game.policy.market = value as typeof game.policy.market
  if (key === 'housingCost' || key === 'investmentScale') game.policy[key] = Number(value)
  if (key === 'localMarkets') game.policy.localMarkets = !!value
  if (key === 'economy') game.policy.economy = !!value
  if (key === 'settlement') game.policy.settlement = value as typeof game.policy.settlement
  if (key === 'competition') game.policy.competition = !!value
  if (key === 'densify') game.policy.densify = !!value
  if (key === 'pace') game.policy.pace = Number(value)
  if (['mode', 'economy', 'pace'].includes(key)) game.updateMarkets()
  if (key === 'scale') game.scale = Number(value)
  if (key === 'holdDemand') {
    if (value) game.policy.demandMinute = Math.floor(game.sim.time / 60) % 1440
    else delete game.policy.demandMinute
  }
  if (key === 'demandTime') {
    const [hours, minutes] = String(value).split(':').map(Number)
    game.policy.demandMinute = hours * 60 + minutes
  }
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
