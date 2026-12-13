import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Simulation, dt } from '../src/core/simulation.ts'
import { acceleration } from '../src/core/driving.ts'

const trip = { source: 8, destination: 9, origin: 1, target: 4, start: 0, purpose: 'Work' }
function run(sim: Simulation, seconds: number) {
  for (let i = 0; i < seconds / dt; i++) sim.step(0)
}
test('a driver brakes harder for a closing gap than for a moving leader', () => {
  assert.ok(acceleration(10, 20, 25, 0, 1.4, 1.5) < acceleration(10, 20, 25, 10, 1.4, 1.5))
  assert.ok(acceleration(0, 20, 2, 0, 1.4, 1.5) === 0)
})
test('no overtaking or loss of trips in a one-lane queue at a red light', () => {
  const c = corridor()
  Object.assign(c.nodes[1], { control: 'signal', cycle: 160, split: 0.25, offset: 40 })
  const sim = new Simulation(c, 0, 42)
  for (let i = 0; i < 30; i++) sim.request(trip)
  run(sim, 100)
  assert.equal(sim.cars.size + sim.pending.length, 30)
  assert.equal(sim.completed, 0)
  const positions = [...sim.cars.values()].map((v) => v.x)
  assert.ok(positions[0] > 395 && positions[0] <= 400)
  assert.ok(positions.slice(1).every((x, i) => positions[i] - x >= 5))
  run(sim, 550)
  assert.equal(sim.completed, 30)
  assert.equal(sim.cars.size, 0)
  assert.equal(sim.failed, 0)
})
test('turning an occupied road into a closure does not delete unrelated trips', () => {
  const c = corridor(),
    sim = new Simulation(c, 0, 42)
  sim.request(trip)
  sim.request({ ...trip, origin: 4, target: 3 })
  run(sim, 10)
  const edited = structuredClone(c)
  edited.roads[1].closed = true
  sim.replace(edited)
  run(sim, 180)
  assert.equal(sim.completed, 1)
  assert.equal(sim.failed, 1)
})
test('saving and resuming preserves active cars and the stream of future trips', () => {
  const c = corridor(),
    a = new Simulation(c, 8 * 3600, 21)
  for (let i = 0; i < 360; i++) a.step(2)
  const b = new Simulation(c, 0, 0)
  b.restore(JSON.parse(JSON.stringify(a.save())))
  assert.ok(b.cars.size > 5)
  for (let i = 0; i < 200; i++) {
    a.step(2)
    b.step(2)
  }
  assert.deepEqual(a.save(), b.save())
})

test('drivers keep a valid route across unrelated edits', () => {
  const c = corridor(),
    sim = new Simulation(c, 0, 4)
  sim.request(trip)
  run(sim, 5)
  const first = [...sim.cars.values()][0],
    original = first.path
  const next = structuredClone(c)
  next.roads[0].name = 'Church Street'
  sim.replace(next)
  assert.equal(first.path, original)
})
test('splitting a street preserves distance to the destination driveway', async () => {
  const { addRoad } = await import('../src/core/network.ts')
  const c = corridor(),
    sim = new Simulation(c, 0, 4)
  sim.request({ ...trip, entry: { edge: 5, x: 100 }, exit: { edge: 7, x: 300 } })
  run(sim, 5)
  const next = structuredClone(c)
  addRoad(
    next,
    [
      { x: 950, y: 0 },
      { x: 950, y: 200 },
    ],
    'street',
  )
  sim.replace(next)
  run(sim, 180)
  assert.equal(sim.completed, 1)
  assert.ok(
    Math.abs(sim.history.samples.reduce((n, s) => n + s.distance * s.arrivals, 0) - 1000) < 0.01,
  )
})

test('free-road acceleration retains the fourth-power speed response above and below the limit', () => {
  for (const speed of [0, 0.4, 9.5, 14, 18.75, 34]) {
    const actual = acceleration(speed, 14, Infinity, 0, 1.4, 1.5)
    const expected = 1.5 * (1 - (speed / 14) ** 4)
    assert.ok(Math.abs(actual - expected) < 1e-12)
  }
})
