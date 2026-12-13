import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { View } from '../src/ui/view.ts'
import { service, type RunFrame } from '../src/transit/model.ts'
import { busPose } from '../src/transit/render.ts'
import type { Car } from '../src/core/driving.ts'
import { corridor } from './fixture.ts'

function scene() {
  const city = corridor()
  const road = city.roads[0]
  road.points = [road.points[0], { x: 100, y: -80 }, { x: 300, y: -80 }, road.points[1]]
  road.lanes = 2
  const line = service(20, 'Bus', 'bus', [10, 11])
  city.transit = {
    lines: [line],
    stops: [
      { id: 10, x: 0, y: 0, name: 'A', parking: 0 },
      { id: 11, x: 400, y: 0, name: 'B', parking: 0 },
    ],
  }
  const game = new Game(city)
  const view = new View()
  view.zoom = 5
  return { game, view, line, id: road.id }
}

test('a moving bus follows the tangent of its lane on curves in either direction', () => {
  const { game, view, line, id } = scene()
  for (const direction of [1, -1])
    for (const x of [50, 190, 370]) {
      const car = { path: [direction * id], lane: 1, x, speed: 10 } as Car
      const run = { direction, index: 0, status: 'moving' } as RunFrame
      const pose = busPose(game, view, run, line, car, 0.2)
      const a = view.locate(game, car, 0.1),
        b = view.locate(game, car, 0.3)
      assert.deepEqual(pose.point, view.locate(game, car, 0.2))
      assert.ok(Math.cos(pose.angle - Math.atan2(b.y - a.y, b.x - a.x)) > 0.9999)
    }
})
test('boarding buses face the first road of the stop pair', () => {
  const { game, view, line, id } = scene()
  for (const direction of [1, -1]) {
    const run = { direction, index: 0, status: 'boarding' } as RunFrame
    const pose = busPose(game, view, run, line, undefined, 0)
    assert.equal(pose.angle, game.sim.graph.edges.get(id * direction)!.start)
  }
})
