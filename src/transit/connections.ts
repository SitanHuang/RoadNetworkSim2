import type { Game } from '../city/game.ts'
import { boardingIntent, type Scope } from './boarding.ts'
import { editing } from './editor.ts'
import type { Intent, Line, RunFrame, TransitFrame } from './model.ts'
import { emptyIntent, mergeIntent } from './intent.ts'
import type { TransitNetwork } from './network.ts'

interface Connection {
  line: Line
  stop: number
  walk: boolean
  seconds: number
}

// A service can be reached at more than one nearby stop. List its quickest
// transfer once, whether one or both directions leave from that platform.
export function interchanges(network: TransitNetwork, line: Line, origin: number) {
  const changes = new Map<number, Connection>()
  for (const [stop, seconds] of network.connections.get(origin) ?? []) {
    for (const pattern of network.serves.get(stop) ?? []) {
      const other = pattern.line
      if (other.id === line.id || seconds >= (changes.get(other.id)?.seconds ?? Infinity)) continue
      changes.set(other.id, { line: other, stop, seconds, walk: stop !== origin })
    }
  }
  return [...changes.values()].sort((a, b) => a.seconds - b.seconds)
}

const manifests = new WeakMap<RunFrame[], Map<number, Intent>>()
export function lineIntent(runs: RunFrame[], id: number): Intent {
  let frame = manifests.get(runs)
  if (!frame) manifests.set(runs, (frame = new Map()))
  const cached = frame.get(id)
  if (cached) return cached
  const result = emptyIntent()
  for (const run of runs) if (run.line === id) mergeIntent(result, run.intent)
  frame.set(id, result)
  return result
}

export function serviceIntent(
  game: Game,
  frame: TransitFrame,
  scope: Scope,
  id: number,
  editor = editing(game),
) {
  const minutes = editor.window
  if (minutes)
    return boardingIntent(game.sim.transit.state.boardings, frame.time, scope, id, minutes)
  return scope === 'stop' ? frame.platforms[id] : lineIntent(frame.runs, id)
}
