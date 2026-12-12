// node --experimental-strip-types scripts/merge-study.mjs [Chicago rush checkpoint] [signed entrance ID]
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { dt } from '../src/core/simulation.ts'
import { conflicts } from '../src/junctions/conflicts.ts'
import { mergeLane } from '../src/core/ramps.ts'

const file = process.argv[2] ?? 'src/presets/chicago-rush.json.gz'
const id = Number(process.argv[3] ?? 4409)
const game = await checkpoint(await readFile(file, 'base64'))
const { sim } = game
const ramp = sim.traffic.get(id)
const { edge } = ramp
const main = edge.next.find((e) => e.road.kind === 'highway')
const receiving = mergeLane(edge, main)
const lanes = []
for (const approach of sim.graph.incoming.get(edge.to.id)) {
  if (approach.road.kind !== 'highway') continue
  for (const exit of approach.next) {
    if (exit.road.kind !== 'highway') continue
    const competing = []
    for (let lane = 0; lane < exit.road.lanes; lane++) {
      if (
        conflicts(
          edge,
          main,
          receiving,
          approach,
          exit,
          lane,
          0,
          Math.min(lane, approach.road.lanes - 1),
        )
      )
        competing.push(lane + 1)
    }
    lanes.push({ from: approach.id, to: exit.id, competing })
  }
}

const steps = 600 / dt
let peak = 0,
  exits = 0,
  stopped = 0
const lead = {}
for (let i = 1; i <= steps; i++) {
  game.step()
  const count = ramp.lanes.reduce((n, lane) => n + lane.filter((c) => c.speed < 1.4).length, 0)
  peak = Math.max(peak, count)
  stopped += count
  if (i % (60 / dt) === 0) exits += ramp.flow
  for (const [first] of ramp.lanes) {
    if (first && first.speed < 1.4) lead[first.hold] = (lead[first.hold] ?? 0) + 1
  }
}
console.dir(
  {
    file,
    id,
    road: edge.road.name,
    receiving: receiving + 1,
    lanes,
    exits,
    peak,
    vehicleMinutes: +((stopped * dt) / 60).toFixed(2),
    stoppedFrontSeconds: Object.fromEntries(
      Object.entries(lead).map(([k, n]) => [k, +(n * dt).toFixed(1)]),
    ),
  },
  { depth: 4 },
)
