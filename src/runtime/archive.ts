import type { Archive as CityHistory } from '../history/book.ts'
import type { Game } from '../city/game.ts'
import { dt } from '../core/simulation.ts'

type State = ReturnType<Game['save']>
type Camera = { x: number; y: number; zoom: number }
export type Save = { state: State; camera: Camera; history?: CityHistory }

type Archive = Pick<State, 'underlay' | 'baseline' | 'baselineTrips' | 'roadHistory'> & {
  payload: Blob
  name: string
  time: number
}
export type Snapshot = State | Archive
export type StoredSave = { state: Snapshot; camera: Camera; history?: CityHistory }

// Large saves can contain millions of route entries. Keep those objects
// off the rendering thread until the player reopens the city.
export function archive(state: State): Archive {
  return {
    roadHistory: state.roadHistory,
    underlay: state.underlay,
    baseline: state.baseline,
    baselineTrips: state.baselineTrips,
    name: state.city.name,
    time: state.simulation.tick * dt,
    payload: new Blob(
      [
        JSON.stringify({
          ...state,
          underlay: undefined,
          baseline: undefined,
          baselineTrips: undefined,
          roadHistory: undefined,
        }),
      ],
      {
        type: 'application/json',
      },
    ),
  }
}

export async function unpack({ state, camera, ...metadata }: StoredSave): Promise<Save> {
  if (!('payload' in state)) return { state, camera, ...metadata }
  const restored: State = JSON.parse(await state.payload.text())
  restored.roadHistory = state.roadHistory
  restored.underlay = state.underlay
  restored.baseline = state.baseline
  restored.baselineTrips = state.baselineTrips
  return { state: restored, camera, ...metadata }
}
