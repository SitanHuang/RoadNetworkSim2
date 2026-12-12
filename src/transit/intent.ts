import type { Intent, Rider } from './model.ts'

export type Group = 'origins' | 'destinations'

export function emptyIntent(): Intent {
  return {
    origins: {},
    destinations: {},
    board: {},
    alight: {},
    previousLines: {},
    nextLines: {},
    originExamples: {},
    examples: {},
    transfer: 0,
  }
}

function sample(examples: Record<number, Rider>, id: number, rider: Rider) {
  const prior = examples[id]
  if (!prior || prior.legs.length < rider.legs.length) examples[id] = rider
}

function count(data: Record<number, number>, id: number, n = 1) {
  data[id] = (data[id] ?? 0) + n
}

// A transfer changes the current boarding and alighting stops. The journey
// endpoints stay fixed from initial access through the final walk.
export function intents(riders: Rider[], now: number) {
  const result = emptyIntent()
  for (const rider of riders) {
    if (rider.ready > now) continue
    const { source, destination, legs, leg } = rider
    count(result.origins, source)
    count(result.destinations, destination)
    count(result.board, legs[leg].from)
    count(result.alight, legs[leg].to)
    const next = legs[leg + 1],
      previous = legs[leg - 1]
    if (next) {
      result.transfer++
      count(result.nextLines, next.line)
    }
    if (previous) count(result.previousLines, previous.line)
    sample(result.examples, destination, rider)
    sample(result.originExamples, source, rider)
  }
  return result
}

export function mergeIntent(total: Intent, part: Intent) {
  for (const key of [
    'origins',
    'destinations',
    'board',
    'alight',
    'nextLines',
    'previousLines',
  ] as const)
    for (const [id, n] of Object.entries(part[key])) count(total[key], Number(id), n)
  for (const key of ['originExamples', 'examples'] as const)
    for (const [id, rider] of Object.entries(part[key])) sample(total[key], Number(id), rider)
  total.transfer += part.transfer
}

export function grouped(intent: Intent, group: Group, selected?: number) {
  const origins = group === 'origins'
  const examples = origins ? intent.originExamples : intent.examples
  const rider = selected === undefined ? undefined : examples[selected]
  return {
    endpoints: intent[group],
    stops: origins ? intent.board : intent.alight,
    connections: origins ? intent.previousLines : intent.nextLines,
    rider,
    selected: selected !== undefined && intent[group][selected] ? selected : undefined,
  }
}
