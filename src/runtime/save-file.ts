import { growthBalance } from '../city/development.ts'
import type { City } from '../core/model.ts'
import type { Save, StoredSave } from './archive.ts'

export function describe(city: City) {
  const { residents, jobs } = growthBalance(city)
  return {
    residents: Math.round(residents),
    jobs: Math.round(jobs),
    roads: city.roads.length,
    zones: city.zones.length,
    lines: city.transit?.lines.length ?? 0,
    stops: city.transit?.stops.length ?? 0,
  }
}

// The worker has already serialized the simulation. Stream its blob and the
// display attachments together without parsing the traffic on the UI thread.
export async function compressSave({ state, camera, history }: StoredSave) {
  const payload = 'payload' in state ? state.payload : JSON.stringify(state)
  const attachments =
    'payload' in state
      ? {
          roadHistory: state.roadHistory,
          underlay: state.underlay,
          baseline: state.baseline,
          baselineTrips: state.baselineTrips,
        }
      : undefined
  const json = new Blob([
    '{"state":',
    payload,
    ',"display":',
    JSON.stringify({ camera, history, attachments }),
    '}',
  ])
  const data = await new Response(json.stream().pipeThrough(new CompressionStream('gzip'))).blob()
  return data.slice(0, data.size, 'application/gzip')
}

export async function expandSave(data: Blob): Promise<Save> {
  const { state, display } = await new Response(
    data.stream().pipeThrough(new DecompressionStream('gzip')),
  ).json()
  const { camera, history, attachments } = display
  Object.assign(state, attachments)
  return { state, camera, ...(history && { history }) }
}
