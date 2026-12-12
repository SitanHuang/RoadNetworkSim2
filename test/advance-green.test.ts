import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { Graph, green, redDuration } from '../src/core/routes.ts'
import { addRoad, splitRoad, removeRoad } from '../src/core/network.ts'
import { greenWindow } from '../src/junctions/progression.ts'
import { arrivalProfile } from '../src/junctions/arrival-profile.ts'
import { corridor } from './fixture.ts'

function intersection(road = 5, seconds = 8) {
  const city = corridor()
  const [north, south] = addRoad(
    city,
    [
      { x: 400, y: -200 },
      { x: 400, y: 200 },
    ],
    'street',
  )
  const node = city.nodes[1]
  Object.assign(node, {
    control: 'signal',
    priority: 5,
    cycle: 60,
    offset: 0,
    advanceGreen: { road, seconds },
  })
  return { city, node, north, south }
}

test('an advance green holds only the other approaches on the same axis', () => {
  const { city, north, south } = intersection()
  const graph = new Graph(city)
  const lead = graph.edges.get(5)!,
    held = graph.edges.get(-6)!
  assert.equal(green(lead, 60), true)
  assert.equal(green(held, 67.99), false)
  assert.equal(green(held, 68), true)
  assert.equal(green(held, 87), false)
  assert.equal(green(lead, 87), false)
  assert.equal(redDuration(lead), 33)
  assert.equal(redDuration(held), 41)
  assert.ok(held.controlWait > lead.controlWait)
  assert.deepEqual(greenWindow(held), { start: 8, duration: 19 })
  for (const id of [north.id, -south.id])
    assert.deepEqual(greenWindow(graph.edges.get(id)!), { start: 30, duration: 27 })
})

test('a cross street can lead across the offset boundary with a shared green remaining', () => {
  const { city, node, north, south } = intersection()
  node.advanceGreen = { road: south.id, seconds: 40 }
  node.offset = 53
  const graph = new Graph(city)
  const held = graph.edges.get(north.id)!
  assert.deepEqual(greenWindow(held), { start: 57, duration: 7 })
  assert.deepEqual(greenWindow(graph.edges.get(-south.id)!), { start: 37, duration: 27 })
  const times = Array.from({ length: 600 }, (_, i) => i / 10)
  const counts = arrivalProfile(held, times, new Map([[2, 6]]))
  assert.equal(counts.current, 70)
  assert.equal(counts.draft, 70)
  assert.equal(times.filter((t) => green(held, t)).length, 70)
})

test('advance green follows an approach split, deletion, undo and reload', () => {
  const { city } = intersection()
  const game = new Game(city)
  game.edit((c) => {
    splitRoad(c, 5, 'a', 100)
  })
  const road = game.city.nodes[1].advanceGreen!.road
  assert.notEqual(road, 5)
  assert.equal(green(game.sim.graph.edges.get(-6)!, 3), false)
  game.edit((c) => removeRoad(c, road))
  assert.equal(game.city.nodes.find((n) => n.id === 2)!.advanceGreen, undefined)
  game.undo()
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.equal(green(restored.sim.graph.edges.get(-6)!, 3), false)
  restored.edit((c) => {
    c.nodes[1].actuated = { main: 35, cross: 25 }
  })
  assert.equal(redDuration(restored.sim.graph.edges.get(-6)!), 31)
})

test('a closed leading approach cannot take green from the remaining approach', () => {
  const { city } = intersection()
  city.roads[0].closed = true
  assert.equal(green(new Graph(city).edges.get(-6)!, 0), true)
})

test('each initial queue is observed when its own green begins', () => {
  const { city } = intersection()
  const game = new Game(city, 54)
  const { sim } = game
  for (const [origin, target] of [
    [1, 3],
    [3, 1],
  ]) {
    sim.request({
      origin,
      target,
      source: 8,
      destination: 9,
      purpose: 'Work',
      start: 54,
      vehicle: 'car',
    })
  }
  sim.step(0, true)
  const [east, west] = [5, -6].map((id) => sim.traffic.get(id)!)
  for (const link of [east, west]) {
    const car = link.lanes[0][0]
    car.x = link.edge.length - link.edge.setback
    car.speed = 0
  }
  while (sim.time < 60) sim.step(0, true)
  assert.deepEqual(
    sim.signalQueues.save().map(([id]) => id),
    [5],
  )
  while (sim.time < 67) sim.step(0, true)
  assert.equal(east.lanes[0].length, 0)
  assert.equal(west.lanes[0][0].committed, undefined)
  assert.equal(west.lanes[0][0].hold, 'signal')
  while (sim.time < 68) sim.step(0, true)
  assert.deepEqual(
    sim.signalQueues
      .save()
      .map(([id]) => id)
      .sort((a, b) => a - b),
    [-6, 5],
  )
  while (sim.time < 76) sim.step(0, true)
  assert.equal(west.lanes[0].length, 0)
})

test('whole seconds of shared green survive rounding of a percentage split', () => {
  for (const main of [true, false]) {
    const { city, node, north, south } = intersection()
    node.cycle = main ? 90 : 100
    node.split = main ? 0.7 : 0.55
    node.advanceGreen = { road: main ? 5 : south.id, seconds: 60 }
    const held = new Graph(city).edges.get(main ? -6 : north.id)!
    assert.equal(held.greenDelay, main ? 53 : 35)
  }
})
