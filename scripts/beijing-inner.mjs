// node --experimental-strip-types scripts/beijing-inner.mjs [minutes] [seed] [beijing-inner|beijing-urban]
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { growthBalance } from '../src/city/development.ts'
import { endpoint } from '../src/core/external.ts'
import { dt } from '../src/core/simulation.ts'

const minutes = Number(process.argv[2] ?? 120)
const seed = Number(process.argv[3] ?? 7331)
const setup = scenario(process.argv[4] ?? 'beijing-inner')
const game = prepare({ ...setup, minutes: 0 })
const { sim, city } = game
const state = sim.save()
state.seed = seed
state.conditions.frequency = 0
sim.restore(state)

const ring = [...sim.traffic.values()].filter((t) => /^[西东南北]二环$/.test(t.edge.road.name))
const round = (n) => Math.round(n * 10) / 10
const km = ring.reduce((s, l) => s + l.edge.length, 0) / 1000
console.log(
  JSON.stringify({
    name: city.name,
    seed,
    minutes,
    km: round(km),
    roads: city.roads.length,
    zones: city.zones.length,
    scale: game.scale,
  }),
)
const start = performance.now()
let samples = 0,
  active = 0,
  vehicles = 0,
  queue = 0,
  speed = 0
for (let minute = 1; minute <= minutes; minute++) {
  for (let tick = 0; tick < 60 / dt; tick++) game.step()
  recordRoadStats(game)
  samples++
  active += sim.cars.size
  for (const link of ring) {
    vehicles += link.count
    queue += link.queue
    speed += link.count * link.speed
  }
  if (minute % 15 && minute !== minutes) continue
  const { residents, jobs } = growthBalance(city)
  const tx = sim.transit.state
  const entries = Object.entries(sim.losses.entryByOrigin)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
  const worst = ring.slice().sort((a, b) => b.queue - a.queue)[0]
  const seconds = (performance.now() - start) / 1000
  console.log(
    JSON.stringify({
      minute,
      samples,
      meanActive: round(active / samples),
      meanOnRing: round(vehicles / samples),
      meanRingQueue: round(queue / samples),
      ringKph: vehicles ? round((3.6 * speed) / vehicles) : null,
      residents: Math.round(residents),
      jobs: Math.round(jobs),
      waiting: sim.pending.length,
      longestRingQueue: [worst.edge.id, worst.edge.road.name, worst.queue],
      completed: sim.completed,
      losses: sim.losses.counts,
      entriesLost: entries.map(([id, n]) => [endpoint(city, Number(id)), n]),
      transit: tx.totals.chosen,
      transfers: tx.totals.transfers,
      boardings: city.transit?.lines.map((l) => [l.name, tx.counts[l.id]?.boarded ?? 0]),
      walk: sim.walk.state.totals.chosen,
      elapsed: round(seconds),
      realtime: round((minute * 60) / seconds),
    }),
  )
  samples = active = vehicles = queue = speed = 0
}
