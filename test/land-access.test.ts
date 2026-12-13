import assert from 'node:assert/strict'
import test from 'node:test'
import { Simulation } from '../src/core/simulation.ts'
import { landAccess } from '../src/land/access.ts'
import { service } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected)
}

test('access to jobs and inbound workers respects one-way streets, turn bans and time costs', () => {
  const city = corridor()
  city.roads[1].oneWay = true
  const [home, work] = city.zones
  const result = landAccess(city, new Simulation(city))
  const discount = Math.exp(-(108 + 15 + 210) / 1200)
  near(result.get(home.id)!.jobs, 5000 * discount)
  near(result.get(home.id)!.jobs30, 5000)
  near(result.get(work.id)!.workers, 2750 * discount)
  near(result.get(work.id)!.customers, 5000 * discount)
  near(result.get(work.id)!.workers45, 2750)
  near(result.get(work.id)!.carDependence, 1)
  city.nodes[1].banned = [[5, 6]]
  const blocked = landAccess(city, new Simulation(city))
  near(blocked.get(home.id)!.jobs, 0)
  near(blocked.get(work.id)!.workers, 0)
})

test('household car access and destination parking constrain the same trips in both directions', () => {
  const city = corridor()
  city.mobility = { availability: 40 }
  const sim = new Simulation(city)
  near(landAccess(city, sim).get(8)!.jobs30, 2000)
  near(landAccess(city, sim).get(9)!.workers45, 1100)
  city.zones[1].parkingSpaces = 0
  near(landAccess(city, sim).get(8)!.jobs, 0)
  near(landAccess(city, sim).get(9)!.customers, 0)
})

test('walk and scheduled service improve access without doubling opportunities or changing state', () => {
  const city = corridor()
  city.mobility = { availability: 0 }
  const stops = [0, 1200].map((x, i) => ({ id: 20 + i, name: String(i), x, y: 30, parking: 0 }))
  city.transit = { stops, lines: [service(22, 'Local', 'metro', [20, 21])] }
  const sim = new Simulation(city, 8 * 3600, 321)
  const before = structuredClone(sim.save())
  const result = landAccess(city, sim)
  const jobs = result.get(8)!.carFreeJobs
  assert.ok(jobs > 0 && jobs < 5000)
  near(result.get(8)!.jobs, jobs)
  near(result.get(9)!.carFreeWorkers, 0.55 * jobs)
  near(result.get(8)!.carDependence, 0)
  assert.deepEqual(sim.save(), before)
  near(landAccess(city, new Simulation(city, 2 * 3600)).get(8)!.jobs, 0)
  city.walk = { enabled: true, paths: [] }
  const walk = landAccess(city, new Simulation(city, 2 * 3600)).get(8)!
  assert.ok(walk.carFreeJobs > 0 && walk.carFreeJobs < jobs)
})

test('retail employment and local services are counted separately, by occupied site', () => {
  const city = corridor()
  const site = city.zones[1]
  site.use = 'retail'
  site.occupied = 500
  const values = () => landAccess(city, new Simulation(city)).get(8)!
  const retail = values()
  near(retail.retail, (Math.pow(0.5, 0.15) * retail.jobs) / 500)
  near(retail.services, 0)
  site.use = 'school'
  const school = values()
  near(school.services, retail.retail)
  near(school.jobs, 0)
  near(school.retail, 0)
})

test('road noise is local and freight access follows truck permissions', () => {
  const city = corridor()
  city.nodes[3].gateway = { name: 'Port', inbound: 1, outbound: 1, through: 0 }
  const sim = new Simulation(city)
  const first = landAccess(city, sim).get(8)!
  near(first.noise, 0)
  assert.ok(first.freight > 0 && first.freight < 1)
  sim.traffic.get(5)!.flow = 12
  const result = landAccess(city, sim)
  assert.ok(result.get(8)!.noise > result.get(9)!.noise)
  city.roads[1].policy = { exclude: ['truck'], from: 0, to: 0 }
  const limited = landAccess(city, new Simulation(city)).get(8)!
  near(limited.freight, 0)
  near(limited.jobs30, 5000)
})

test('short trips blocked by an expressway are reconnected by a footbridge', () => {
  const city = corridor()
  city.roads = [
    {
      ...city.roads[0],
      kind: 'highway',
      points: [
        { x: 250, y: -500 },
        { x: 250, y: 500 },
      ],
    },
  ]
  city.nodes = city.nodes.slice(0, 2)
  Object.assign(city.nodes[0], city.roads[0].points[0])
  Object.assign(city.nodes[1], city.roads[0].points[1])
  for (const p of city.zones[1].polygon) p.x -= 700
  city.walk = { enabled: true, paths: [] }
  const before = landAccess(city, new Simulation(city)).get(8)!
  near(before.severance, 1)
  near(before.carFreeJobs, 0)
  city.walk.paths.push({
    id: city.next++,
    name: 'Crossing',
    points: [
      { x: 0, y: 30 },
      { x: 500, y: 30 },
    ],
    bridge: true,
  })
  const after = landAccess(city, new Simulation(city)).get(8)!
  near(after.severance, 0)
  assert.ok(after.carFreeJobs > 0)
})

test('footfall follows nearby active walkers at each observation', () => {
  const city = corridor()
  const sim = new Simulation(city)
  const count = () => landAccess(city, sim).get(8)!.footfall
  near(count(), 0)
  sim.walk.state.walkers.push({
    id: 1,
    source: 8,
    destination: 9,
    start: sim.time,
    purpose: 'Work',
    points: [
      { x: 5, y: 0 },
      { x: 1200, y: 0 },
    ],
    metres: 1195,
    seconds: 1195 / 1.35,
  })
  near(count(), 1)
  sim.walk.state.walkers[0].start -= 300
  near(count(), 0)
})

test('sampling preserves the full opportunity mass on a uniformly accessible corridor', () => {
  const city = corridor()
  let total = 5000
  for (let i = 1; i <= 23; i++) {
    city.zones.push({ ...city.zones[1], id: city.next++, occupied: i * 10 })
    total += i * 10
  }
  const access = (quick: boolean) => landAccess(city, new Simulation(city), quick).get(8)!
  near(access(false).jobs30, total)
  near(access(true).jobs30, total)
  const before = access(false)
  city.zones.reverse()
  assert.deepEqual(access(false), before)
})

test('travel impedance responds to measured traffic and keeps job and worker thresholds distinct', () => {
  const city = corridor()
  const sim = new Simulation(city)
  const access = () => landAccess(city, sim)
  const before = access().get(8)!
  sim.graph.edges.get(6)!.delay = 1800
  const during = access()
  assert.ok(during.get(8)!.jobs < before.jobs)
  near(during.get(8)!.jobs30, 0)
  near(during.get(9)!.workers45, 2750)
  sim.graph.edges.get(6)!.delay = 2500
  near(access().get(9)!.workers45, 0)
})

test('a transfer provides inbound workers only while the second service is running', () => {
  const city = corridor()
  for (const n of city.nodes) n.x *= 5
  for (const p of city.zones[1].polygon) p.x += 4800
  const stops = [0, 3000, 6000].map((x, i) => ({
    id: 20 + i,
    name: String(i),
    x,
    y: 30,
    parking: 0,
  }))
  const lines = [service(23, 'West', 'metro', [20, 21]), service(24, 'East', 'rail', [21, 22])]
  city.transit = { stops, lines }
  const access = () => landAccess(city, new Simulation(city, 8 * 3600))
  const full = access()
  const jobs = full.get(8)!.carFreeJobs
  assert.ok(jobs > 0)
  near(full.get(9)!.carFreeWorkers, 0.55 * jobs)
  lines[1].enabled = false
  near(access().get(9)!.carFreeWorkers, 0)
  near(access().get(8)!.carFreeJobs, 0)
})
