import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Simulation } from '../src/core/simulation.ts'

function crossing(lanes: number, count: number) {
  const city = emptyCity()
  const [approach] = addRoad(
    city,
    [
      { x: -500, y: 0 },
      { x: 0, y: 0 },
    ],
    'street',
  )
  const [exit] = addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 500, y: 0 },
    ],
    'street',
  )
  addRoad(
    city,
    [
      { x: 0, y: -200 },
      { x: 0, y: 200 },
    ],
    'avenue',
    { lanes },
  )
  const signal = city.nodes.find((n) => n.id === approach.b)!
  Object.assign(signal, { cycle: 144, split: 1 / 3, offset: 48, priority: approach.id })
  const sim = new Simulation(city, 0, 123)
  for (let i = 0; i < count; i++)
    sim.request({
      origin: approach.a,
      target: exit.b,
      source: 1,
      destination: 2,
      start: 0,
      purpose: 'Work',
      vehicle: 'car',
      entry: { edge: approach.id, x: 470 - 10 * i },
    })
  while (sim.time < 96) sim.step(0)
  assert.equal(sim.cars.size, count)
  return { sim, approach: sim.traffic.get(approach.id)!, exit: sim.traffic.get(exit.id)! }
}

test('a queue discharges on green without stopping each driver behind a moving car in the exit', () => {
  for (const lanes of [1, 2, 3]) {
    const { sim, exit } = crossing(lanes, 30)
    const times: number[] = []
    while (sim.time < 141) {
      sim.step(0)
      if (times.length < exit.lanes[0].length) times.push(sim.time)
    }
    assert.ok(times.length >= 12)
    // Measure discharge headways from the fourth departure to exclude startup.
    const headway = (times.at(-1)! - times[3]) / (times.length - 4)
    assert.ok(headway < 3.5, `Mean headway was ${headway} s on a crossing ${2 * lanes} lanes wide.`)
  }
})

test('a moving tail backed by a stopped queue cannot offer space in the exit', () => {
  const { sim, approach, exit } = crossing(2, 1)
  const driver = approach.lanes[0][0]
  const leader = {
    ...driver,
    id: 2,
    path: [exit.edge.id],
    x: 5,
    speed: 6,
    approach: approach.edge.id,
    approachLane: 0,
  }
  exit.lanes[0].push({ ...leader, id: 3, x: 17, speed: 0 }, leader)
  sim.step(0)
  assert.equal(driver.hold, 'storage')
  assert.equal(driver.committed, undefined)
})
