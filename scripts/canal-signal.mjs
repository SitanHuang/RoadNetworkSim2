// node --experimental-strip-types scripts/canal-signal.mjs [offset in seconds]
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { firstRoadMinute, history } from '../src/city/road-history.ts'
import { compare } from '../src/experiment/compare.ts'
import { arrivalProfile } from '../src/junctions/arrival-profile.ts'

const game = await checkpoint(await readFile('src/presets/chicago-rush.json.gz', 'base64'))
const { sim, city } = game
const junction = 3230
const offset = Number(process.argv[2] ?? 37)
const log = history(game)
const offsets = new Map([[junction, offset]])
const arms = sim.graph.incoming.get(junction)
const replay = arms.map((edge) => {
  const times = log.constraints.arrivalTimes(edge.id, firstRoadMinute(game, 60), log.minute)
  const { current, draft } = arrivalProfile(edge, times, offsets)
  return { road: edge.road.name, from: edge.from.id, detections: times.length, current, draft }
})
console.table(replay)
const after = structuredClone(city)
after.nodes.find((n) => n.id === junction).offset = offset
const result = compare({
  multimodal: false,
  before: city,
  after,
  start: sim.time,
  minutes: 15,
  scale: game.scale,
  seed: 1729,
  demandMinute: game.policy.demandMinute,
  events: sim.demand.events,
})
const signals = result.junctions.find((j) => j.id === junction)
console.table(
  signals.arms.map((arm) => ({
    road: arm.name,
    from: arm.from,
    before: arm.before.onGreen + '/' + arm.before.arrivals,
    after: arm.after.onGreen + '/' + arm.after.arrivals,
    queueA: (arm.before.queue / 6).toFixed(1),
    queueB: (arm.after.queue / 6).toFixed(1),
  })),
)
console.log(
  result.trips,
  'requests,',
  result.before.completed,
  '→',
  result.after.completed,
  'timely arrivals',
)
