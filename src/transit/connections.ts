import type { Intent, Line, RunFrame } from './model.ts'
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

function add(total: Record<number, number>, data: Record<number, number>) {
  for (const [id, n] of Object.entries(data)) total[+id] = (total[+id] ?? 0) + n
}

const manifests = new WeakMap<RunFrame[], Map<number, Intent>>()
export function lineIntent(runs: RunFrame[], id: number): Intent {
  let frame = manifests.get(runs)
  if (!frame) manifests.set(runs, (frame = new Map()))
  const cached = frame.get(id)
  if (cached) return cached
  const nextLines: Record<number, number> = {}
  const result: Intent = { destinations: {}, alight: {}, transfer: 0, examples: {}, nextLines }
  for (const run of runs) {
    if (run.line !== id) continue
    const intent = run.intent
    add(result.destinations, intent.destinations)
    add(result.alight, intent.alight)
    add(nextLines, intent.nextLines ?? {})
    result.transfer += intent.transfer
    for (const [key, sample] of Object.entries(intent.examples)) {
      const prior = result.examples[+key]
      if (!prior || sample.legs.length > prior.legs.length) result.examples[+key] = sample
    }
  }
  frame.set(id, result)
  return result
}
