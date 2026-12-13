import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { compare } from '../src/experiment/compare.ts'

const game = await checkpoint(await readFile('src/presets/chicago-rush.json.gz', 'base64'))
const before = game.city,
  after = structuredClone(before)
const id = 3275
const signal = after.nodes.find((node) => node.id === id)
signal.split = 0.6
const seconds = Number(process.env.HEAD_START ?? 0)
if (seconds) signal.advanceGreen = { road: 3282, seconds }
const seeds = process.argv.slice(2).map(Number)
for (const seed of seeds.length ? seeds : [1729]) {
  const result = compare({
    multimodal: false,
    before,
    after,
    minutes: 15,
    seed,
    scale: game.scale,
    start: game.sim.time,
    events: game.sim.demand.events,
  })
  const junction = result.junctions.find((j) => j.id === id)
  const { trips, before: a, after: b } = result
  console.log(JSON.stringify({ seed, seconds, trips, a: a.capped, b: b.capped, junction }))
}
