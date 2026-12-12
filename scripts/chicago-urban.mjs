// node --experimental-strip-types scripts/chicago-urban.mjs [urban|starter|beijing] [scale] [minutes] [seed] [local|city|regional]
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { developmentReport } from '../src/city/growth-report.ts'
import { Random } from '../src/core/demand.ts'
import { dt } from '../src/core/simulation.ts'

const key = { urban: 'chicago-urban', starter: 'chicago', beijing: 'beijing-urban' }[
  process.argv[2] ?? 'urban'
]
const minutes = Number(process.argv[4] ?? 75)
const seed = Number(process.argv[5] ?? 7331)
const setup = performance.now()
const start = scenario(key)
const { city } = start
const scale = Number(process.argv[3] ?? start.scale)
const game = prepare({ ...start, scale, minutes: 0, market: process.argv[6] ?? start.market })
const { sim } = game
const save = sim.save()
save.seed = seed
const hazards = new Random(seed ^ 0x1a5d328)
save.incidents.exposure = -Math.log(1 - hazards.draw())
save.hazards = hazards.state
sim.restore(save)
function development() {
  const { residents, jobs, districts, building } = developmentReport(game)
  return {
    residents: Math.round(residents.count),
    jobs: Math.round(jobs.count),
    residentTarget: Math.round(residents.target),
    jobTarget: Math.round(jobs.target),
    housingCapacity: residents.capacity,
    jobCapacity: jobs.capacity,
    building,
    housingProjects: districts.filter(
      (d) => d.zone.use === 'housing' && d.plan.status === 'building',
    ).length,
  }
}
const round = (n) => Math.round(10 * n) / 10
const print = (data) => console.log(JSON.stringify(data))
print({
  name: city.name,
  zones: city.zones.length,
  ...development(),
  market: game.policy.market ?? 'local',
  scale,
  seed,
  setupMs: Math.round(performance.now() - setup),
})
const begin = performance.now()
const roads = new Map()
const timing = []
for (let minute = 1; minute <= minutes; minute++) {
  const start = performance.now()
  for (let t = 0; t < 60 / dt; t++) game.step()
  timing.push(performance.now() - start)
  const sample = sim.history.samples.at(-1)
  for (const [id, t] of sim.traffic) {
    const row = roads.get(id) ?? { id, name: t.edge.road.name, stopped: 0, peak: 0 }
    row.stopped += t.queue
    row.peak = Math.max(t.queue, row.peak)
    roads.set(id, row)
  }
  if (minute % 15 && minute !== minutes) continue
  const tx = sim.transit.frame()
  const { chosen, completed, lost } = tx.totals
  const walk = sim.walk.state.totals
  const driving = Object.keys(sim.transit.state.driving).length
  const road = sim.cars.size + sim.pending.length + sim.completed + sim.failed - driving
  const ms = performance.now() - begin
  const p95 = [...timing].sort((a, b) => a - b)[Math.ceil(0.95 * minute) - 1]
  const busiest = [...roads.values()].sort((a, b) => b.stopped - a.stopped).slice(0, 4)
  print({
    minute,
    ...development(),
    ring: [...sim.traffic.values()].reduce(
      (n, t) => n + (/二环/.test(t.edge.road.name) ? t.count : 0),
      0,
    ),
    losses: sim.losses.counts,
    entryByOrigin: sim.losses.entryByOrigin,
    cars: sample.active,
    stopped: sample.stopped,
    pending: sample.pending,
    kph: round(sample.speed),
    trips: road + chosen + walk.chosen,
    road,
    arrived: sim.completed,
    failed: sim.failed,
    transit: chosen,
    aboard: tx.runs.reduce((sum, r) => sum + r.load, 0),
    transitArrived: completed,
    lost,
    walk: walk.chosen,
    walking: sim.walk.state.walkers.length,
    elapsed: round(ms / 1000),
    realtime: round((minute * 60000) / ms),
    p95ms: Math.round(p95),
    busiest: busiest.map((r) => [r.name, r.id, round(r.stopped / minute), r.peak]),
  })
}
