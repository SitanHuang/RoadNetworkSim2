import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Car } from '../src/core/driving.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Simulation } from '../src/core/simulation.ts'
import { drawQueues, queueSpans, sliceQueue } from '../src/ui/queues.ts'
import { View } from '../src/ui/view.ts'
import type { Game } from '../src/city/game.ts'

const p = (x: number, y: number) => ({ x, y })
function fixture() {
  const city = emptyCity()
  const [road] = addRoad(city, [p(0, 0), p(120, 0), p(120, 120)], 'street')
  const sim = new Simulation(city)
  function driver(x: number, speed = 0, reverse = false, vehicle = 'car') {
    const id = sim.cars.size + 1
    sim.cars.set(id, { id, path: [reverse ? -road.id : road.id], speed, x, vehicle } as Car)
  }
  return { sim, driver, road }
}

test('actual stopped locations are grouped by direction, with no colour between independent queues', () => {
  const { sim, driver, road } = fixture()
  for (const x of [133, 126, 54, 47, 40, 119]) driver(x)
  driver(50, 0, true)
  driver(57, 0, true)
  driver(75, 1.4)
  driver(82, 1.5)
  const spans = queueSpans(sim)
  const forward = spans.filter((s) => s.edge.id === road.id)
  assert.deepEqual(
    forward.map((s) => [s.start, s.end]),
    [
      [33, 54],
      [112, 133],
    ],
  )
  const reverse = spans.find((s) => s.edge.id === -road.id)!
  assert.equal(reverse.start, 183)
  assert.equal(reverse.end, 197)
  assert.deepEqual(sliceQueue(forward[1], 0), [p(112, 0), p(120, 0), p(120, 13)])
  assert.deepEqual(sliceQueue(reverse, 0), [p(120, 63), p(120, 77)])
})

test('separate stops and moving vehicles do not imply a queue, and heavy vehicles occupy more space', () => {
  const { sim, driver } = fixture()
  driver(56)
  driver(160)
  driver(150, 7)
  assert.equal(queueSpans(sim).length, 0)
  driver(42, 0, false, 'truck')
  const span = queueSpans(sim)[0]
  assert.equal(span.start, 28)
  assert.equal(span.end, 56)
})

test('opposing queues are offset to their respective side of a wide road', () => {
  const { sim, driver } = fixture()
  driver(46)
  driver(39)
  driver(215, 0, true)
  driver(208, 0, true)
  const spans = queueSpans(sim)
  const east = spans.find((s) => s.edge.id > 0)!
  const west = spans.find((s) => s.edge.id < 0)!
  assert.equal(sliceQueue(east, 2)[0].y, 2)
  assert.equal(sliceQueue(west, 2)[0].y, -2)
})

test('a stopped platoon on a bend remains on the road when rendered in a regional view', () => {
  const { sim, driver } = fixture()
  for (let i = 0; i < 6; i++) driver(137 - i * 7)
  const pts: { x: number; y: number }[] = []
  const point = (x: number, y: number) => pts.push({ x, y })
  const ctx = {
    beginPath() {},
    moveTo: point,
    lineTo: point,
    stroke() {},
  } as unknown as CanvasRenderingContext2D
  const v = new View()
  v.zoom = 0.05
  drawQueues(ctx, { sim } as Game, v)
  assert.deepEqual(pts, [p(95, 0), p(120, 0), p(120, 17)])
})
