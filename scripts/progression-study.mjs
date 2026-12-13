// node --experimental-strip-types scripts/progression-study.mjs [seed]
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { compare } from '../src/experiment/compare.ts'
import { corridorEdges } from '../src/junctions/corridor.ts'
import {
  alignGreens,
  balanceGreens,
  bandwidth,
  progression,
  signalRuns,
} from '../src/junctions/progression.ts'

const game = await checkpoint(await readFile('src/presets/chicago-rush.json.gz', 'base64'))
const { sim, city } = game
const edges = corridorEdges(sim.graph, 3282)
const indices = signalRuns(edges)
  .flat()
  .filter((i) => [3226, 3220, 3275, 3500, 3857].includes(edges[i].to.id))
const { outward, back } = progression(sim.graph, edges, indices, 50)
const seed = Number(process.argv[2] ?? 1729)
const selected = new Set(outward.map((s) => s.edge.to.id))
const west = new Set(outward.map((s) => s.edge.id)),
  east = new Set(back.map((s) => s.edge.id))
for (const offsets of [alignGreens(outward), balanceGreens(outward, back)]) {
  const after = structuredClone(city)
  for (const node of after.nodes) if (offsets.has(node.id)) node.offset = offsets.get(node.id)
  const result = compare({
    multimodal: false,
    before: city,
    after,
    start: sim.time,
    minutes: 15,
    scale: game.scale,
    seed,
    demandMinute: game.policy.demandMinute,
    events: sim.demand.events,
  })
  const totals = {}
  for (const plan of ['before', 'after']) {
    const queues = [0, 0, 0]
    const detections = [0, 0, 0]
    const green = [0, 0, 0]
    const expected = [0, 0, 0]
    for (const junction of result.junctions) {
      if (!selected.has(junction.id)) continue
      for (const arm of junction.arms) {
        const index = west.has(arm.edge) ? 0 : east.has(arm.edge) ? 1 : 2
        const row = arm[plan]
        queues[index] += row.queue
        detections[index] += row.arrivals
        green[index] += row.onGreen
        expected[index] += row.expectedGreen
      }
    }
    totals[plan] = {
      arrivals: result[plan].completed,
      capped: result[plan].capped,
      detections,
      green,
      expected: expected.map((x) => +x.toFixed(1)),
      queue: queues.map((x) => +(x / 6).toFixed(1)),
    }
  }
  const bands = [outward, back].map((r) => +bandwidth(r, offsets).width.toFixed(1))
  console.log(
    JSON.stringify({ seed, trips: result.trips, bands, offsets: [...offsets], ...totals }),
  )
}
