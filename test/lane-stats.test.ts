import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { addRoad } from '../src/core/network.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { laneReport } from '../src/junctions/lane-report.ts'
import { corridor } from './fixture.ts'

function journey(reverse = false) {
  const game = new Game(corridor(), 0)
  game.sim.rng.state = 42
  game.sim.request({
    source: 8,
    destination: 9,
    origin: reverse ? 4 : 1,
    target: reverse ? 1 : 4,
    purpose: 'Work',
    start: 0,
  })
  game.sim.step(0)
  return game
}

test('only completed connector crossings appear in the last full minute, including after reload and worker frames', () => {
  const game = journey(true)
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  while (game.sim.time < 55) game.sim.step(0)
  const edge = game.sim.graph.edges.get(-7)!
  assert.equal(game.sim.laneStats.read(edge), undefined)
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  for (const g of [game, loaded]) {
    while (g.sim.time < 60) g.sim.step(0)
  }
  applyFrame(display, structuredClone(writer.write(game)))
  for (const g of [game, loaded, display, Game.load(JSON.parse(JSON.stringify(game.save())))]) {
    const lane = g.sim.laneStats.read(edge)![0]
    assert.deepEqual(lane.movements, [{ exit: -6, to: 0, count: 1 }])
    assert.equal(lane.crossed, 1)
    assert.equal(g.sim.laneStats.read(g.sim.graph.edges.get(7)!)![0].crossed, 0)
    assert.match(laneReport(g, g.sim.graph.edges.get(-7)!), /00:00–00:01/)
  }
  while (game.sim.time < 120) game.sim.step(0)
  assert.equal(game.sim.laneStats.read(edge)![0].crossed, 0)
})

test('a lane change, a missed turn and a crossing are separate observations', () => {
  const game = journey()
  const { sim } = game
  const edge = sim.graph.edges.get(5)!
  const exit = sim.graph.edges.get(6)!
  const car = sim.traffic.get(5)!.lanes[0][0]
  sim.laneStats.miss(edge, car, exit)
  sim.laneStats.change(edge, car.lane)
  sim.laneStats.sample()
  const lane = sim.laneStats.read(edge)![0]
  assert.equal(lane.required, 1)
  assert.equal(lane.missed, 1)
  assert.equal(lane.crossed, 0)
  assert.deepEqual(lane.movements, [{ exit: 6, to: undefined, count: 1 }])
})

test('through time is sampled only for slow followers held by a different movement while the signal permits travel', () => {
  const game = journey()
  game.edit((city) =>
    addRoad(
      city,
      [
        { x: 400, y: 0 },
        { x: 400, y: 200 },
      ],
      'ramp',
    ),
  )
  const { sim } = game
  const link = sim.traffic.get(5)!
  sim.laneStats.sample()
  const [first] = link.lanes[0]
  const ramp = link.edge.next.find((e) => e.road.kind === 'ramp')!
  Object.assign(first, { path: [5, ramp.id], speed: 0, hold: 'storage' })
  const second = { ...first, id: 20, path: [5, 6], blockedBy: first.id, hold: 'leader' as const }
  link.lanes[0].push(second, { ...second, id: 21, blockedBy: second.id })
  sim.laneStats.observe(link, sim.graph, 0)
  link.edge.control = 'signal'
  link.edge.primary = true
  sim.laneStats.observe(link, sim.graph, 50)
  sim.laneStats.sample()
  assert.equal(sim.laneStats.read(link.edge)![0].throughSeconds, 20)
})

test('a mid-minute lane edit invalidates just the affected approaches until a full minute has elapsed', () => {
  const game = journey()
  while (game.sim.time < 65) game.sim.step(0)
  game.edit((city) => {
    city.roads[1].lanes = 2
  })
  const { sim } = game
  for (const time of [65, 120, 180]) {
    while (sim.time < time) sim.step(0)
    for (const id of [5, 6, -6, -7]) {
      assert.equal(!!sim.laneStats.read(sim.graph.edges.get(id)!), time === 180)
    }
    assert.ok(sim.laneStats.read(sim.graph.edges.get(7)!))
  }
})

test('a stopped driver yielding at a lane drop contributes ten vehicle-seconds at each reading', () => {
  const game = journey()
  game.edit((city) => {
    city.roads[0].lanes = 2
  })
  const { sim } = game
  sim.laneStats.sample()
  const link = sim.traffic.get(5)!
  const car = link.lanes.flat()[0]
  car.speed = 0
  car.hold = 'yield'
  sim.laneStats.observe(link, sim.graph, 10)
  sim.laneStats.observe(link, sim.graph, 20)
  car.hold = 'leader'
  sim.laneStats.observe(link, sim.graph, 30)
  car.hold = 'yield'
  car.speed = 10
  sim.laneStats.observe(link, sim.graph, 40)
  sim.laneStats.sample()
  assert.equal(sim.laneStats.read(link.edge)![car.lane].mergeSeconds, 20)
})

test('an older save without counters waits for a complete minute before reporting zero movements', () => {
  const game = journey()
  const save = JSON.parse(JSON.stringify(game.save()))
  delete save.simulation.laneStats
  const sim = Game.load(save).sim
  const edge = sim.graph.edges.get(5)!
  while (sim.time < 60) sim.step(0)
  assert.equal(sim.laneStats.read(edge), undefined)
  while (sim.time < 120) sim.step(0)
  assert.equal(sim.laneStats.read(edge)![0].crossed, 0)
})

test('a required lane change is counted on the lane that the driver left before crossing', () => {
  const city = corridor()
  city.roads[0].lanes = 2
  city.nodes[1].connectors = { 5: { 6: [0, 1] } }
  const game = new Game(city, 0)
  const { sim } = game
  sim.rng.state = 42
  sim.request({ source: 8, destination: 9, origin: 1, target: 4, purpose: 'Work', start: 0 })
  sim.step(0)
  const car = sim.cars.get(1)!
  const link = sim.traffic.get(5)!
  link.lanes = [[car], []]
  Object.assign(car, { x: 200, lane: 0 })
  while (sim.time < 60) sim.step(0)
  const [left, right] = sim.laneStats.read(link.edge)!
  assert.equal(left.required, 1)
  assert.equal(left.crossed, 0)
  assert.equal(right.required, 0)
  assert.deepEqual(right.movements, [{ exit: 6, to: 0, count: 1 }])
  game.edit((c) => {
    delete c.nodes[1].connectors
  })
  assert.equal(sim.laneStats.read(link.edge), undefined)
})
