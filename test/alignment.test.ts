import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Graph } from '../src/core/routes.ts'
import { raster } from '../src/terrain/model.ts'
import { speedAt } from '../src/core/alignment.ts'
import { Simulation } from '../src/core/simulation.ts'

test('drivers brake locally for a bend and accelerate on the straight', () => {
  const c = corridor(),
    r = c.roads[0]
  r.speed = 100
  r.points = [
    { x: 0, y: 0 },
    { x: 190, y: 0 },
    { x: 200, y: 5 },
    { x: 210, y: 20 },
    { x: 210, y: 400 },
  ]
  const g = new Graph(c),
    e = g.edges.get(5)!,
    rev = g.edges.get(-5)!
  assert.ok(speedAt(e, 5) > speedAt(e, 140))
  assert.ok(speedAt(e, 140) > speedAt(e, 200))
  assert.ok(speedAt(e, 200) < 10)
  assert.ok(speedAt(e, 520) > 25)
  assert.ok(Math.abs(speedAt(e, 200) - speedAt(rev, e.length - 200)) < 1)
  assert.ok(e.seconds > e.length / e.limit)
})

test('a steep climb costs more time and the effect is larger for a truck', () => {
  const c = corridor()
  c.roads[0].speed = 90
  c.terrain = raster(
    { cols: 50, rows: 1, x: -5, y: -5, cell: 10 },
    Float32Array.from({ length: 50 }, (_, i) => i),
    new Uint8Array(50),
  )
  const graph = new Graph(c)
  const e = graph.edges.get(5)!,
    rev = graph.edges.get(-5)!
  assert.ok(e.seconds > rev.seconds)
  assert.ok(speedAt(e, 100, true) < speedAt(e, 100))
  function run(vehicle: 'truck' | 'car', origin: number, target: number) {
    const sim = new Simulation(c, 0, 4)
    sim.request({ vehicle, source: 8, destination: 9, origin, target, start: 0, purpose: 'Work' })
    for (let i = 0; i < 40; i++) sim.step(0)
    return sim.cars.get(1)!.x
  }
  assert.ok(run('truck', 1, 2) < run('truck', 2, 1))
  assert.ok(run('car', 1, 2) < run('car', 2, 1))
})
