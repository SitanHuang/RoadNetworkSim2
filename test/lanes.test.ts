import test from 'node:test'
import assert from 'node:assert/strict'
import { changeLane } from '../src/core/driving.ts'
import { corridor } from './fixture.ts'
import { Simulation } from '../src/core/simulation.ts'

function queue() {
  const c = corridor()
  c.roads[0].lanes = 2
  const sim = new Simulation(c, 0, 17)
  const t = sim.traffic.get(5)!
  const driver = (id: number, x: number, speed: number, lane: number) => ({
    id,
    x,
    speed,
    lane,
    gap: 1.2,
    power: 1.5,
    factor: 1,
    path: [5, 6, 7],
  })
  t.lanes[0].push(driver(1, 210, 6, 0), driver(2, 180, 10, 0))
  return { t, driver, sim }
}

test('a driver passes a slower leader if the adjacent lane is clear', () => {
  const { t, sim } = queue()
  const car = t.lanes[0][1]
  changeLane(t, car, 1, sim.time, sim.graph.edges.get(6))
  assert.equal(car.lane, 1)
  assert.equal(t.lanes[0].length, 1)
  assert.equal(t.lanes[1][0], car)
})
test('an approaching follower can prevent a lane change', () => {
  const { t, driver, sim } = queue()
  t.lanes[1].push(driver(3, 164, 15, 1))
  const car = t.lanes[0][1]
  changeLane(t, car, 1, sim.time, sim.graph.edges.get(6))
  assert.equal(car.lane, 0)
})
