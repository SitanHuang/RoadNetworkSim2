// node --experimental-strip-types scripts/simulation-study.mjs [chicago|beijing] [minutes] [runs]
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { scenario } from '../src/city/examples.ts'
import { Simulation, dt } from '../src/core/simulation.ts'

const [map = 'chicago', duration = '4', runs = '3'] = process.argv.slice(2)
const minutes = Number(duration)
const warmup = map === 'chicago' ? 1 : 5
async function initial() {
  if (map === 'chicago') {
    const game = await checkpoint(await readFile('src/presets/chicago-rush.json.gz', 'base64'))
    return { sim: game.sim, scale: game.scale }
  }
  assert.equal(map, 'beijing')
  const { city, scale } = scenario('beijing-inner')
  return { sim: new Simulation(city, 7.25 * 3600, 7331), scale }
}

const { sim, scale } = await initial()
const ticks = Math.round((minutes * 60) / dt)
const step = (n) => {
  for (let i = 0; i < n; i++) sim.step(scale)
}
step((warmup * 60) / dt)
const state = structuredClone(sim.save())
const readings = []
let expected
for (let i = 0; i < Number(runs); i++) {
  sim.restore(structuredClone(state))
  const start = performance.now()
  step(ticks)
  const elapsed = performance.now() - start
  readings.push(Number(elapsed.toFixed(1)))
  const snapshot = sim.save()
  // Ignore property insertion order when comparing vehicle state across versions.
  snapshot.cars = snapshot.cars.map((car) =>
    Object.fromEntries(
      Object.keys(car)
        .sort()
        .map((key) => [key, car[key]]),
    ),
  )
  const digest = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
  expected ??= digest
  assert.equal(digest, expected)
}
const sorted = [...readings].sort((a, b) => a - b)
const median =
  (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
console.log(
  JSON.stringify({
    map,
    minutes,
    warmup,
    scale,
    readings,
    median,
    msPerStep: median / ticks,
    vehicles: sim.cars.size,
    completed: sim.completed,
    digest: expected,
  }),
)
