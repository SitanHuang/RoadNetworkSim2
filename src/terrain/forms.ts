import type { Game } from '../city/game.ts'
import type { Paint, TerrainData } from './model.ts'

type Mode = 'edit' | 'align' | 'world' | 'image' | 'flat'
export type DownloadJob = { id: number; controller: AbortController; done: number; total: number }
export interface TerrainForm {
  map?: TerrainData
  mode: Mode
  tool: Paint
  level: number
  world: { lat: number; lon: number; size: number; place: string }
  tie?: { lat: number; lon: number }
  job?: DownloadJob
  ready?: TerrainData
  error?: string
}
const panels = new WeakMap<Game, TerrainForm>()

export function terrainState(game: Game) {
  const map = game.city.terrain
  let state = panels.get(game)
  if (!state) {
    const { lat, lon } = map?.location ?? { lat: 39.915, lon: 116.391 }
    state = {
      mode: map ? 'edit' : 'world',
      map,
      tool: 'water',
      level: 0,
      world: { lat, lon, size: 12, place: 'Beijing' },
    }
    panels.set(game, state)
  } else if (map !== state.map) {
    if (!map || state.mode !== 'align') state.mode = map ? 'edit' : 'world'
    if (
      state.map?.location?.lat !== map?.location?.lat ||
      state.map?.location?.lon !== map?.location?.lon
    )
      state.tie = undefined
    state.map = map
  }
  return state
}

// The inspector is replaced on every map click. Keep coordinate edits while
// choosing a point, changing tools or retrying a failed download.
const bindings = new WeakMap<HTMLElement, TerrainForm>()
export function rememberFields(form: TerrainForm) {
  const host = document.getElementById('panel')
  if (!host) return
  if (!bindings.has(host))
    host.addEventListener('input', (event) => {
      const input = event.target as HTMLInputElement
      const state = bindings.get(host)!
      const id = input.id.slice('terrain-'.length)
      if (!input.id.startsWith('terrain-') || !input.validity.valid) return
      if (id === 'place') state.world.place = input.value
      if (state.mode === 'world' && (id === 'lat' || id === 'lon' || id === 'size'))
        state.world[id] = input.valueAsNumber
      if (id === 'level') state.level = input.valueAsNumber
      if (id === 'tieLat' || id === 'tieLon') {
        const { lat, lon } = state.map!.location!
        state.tie ??= { lat, lon }
        state.tie[id === 'tieLat' ? 'lat' : 'lon'] = input.valueAsNumber
      }
    })
  bindings.set(host, form)
}

export const presets: Record<string, [number, number]> = {
  Beijing: [39.915, 116.391],
  Chongqing: [29.558, 106.557],
  'Hong Kong': [22.302, 114.171],
  'New York': [40.753, -73.983],
  Chicago: [41.888, -87.665],
  'San Francisco': [37.774, -122.419],
  Zürich: [47.374, 8.541],
}

export const field = (id: string) => document.getElementById('terrain-' + id) as HTMLInputElement
export function value(id: string) {
  const input = field(id)
  if (!input.reportValidity()) throw new Error('Check the highlighted field.')
  return input.valueAsNumber
}
