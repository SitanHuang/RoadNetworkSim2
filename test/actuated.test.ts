import type { Car } from '../src/core/driving.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { green, redDuration } from '../src/core/routes.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'

function crossing() {
  const city = emptyCity()
  const center = { x: 0, y: 0 }
  const arm = (x: number, y: number) => addRoad(city, [center, { x, y }], 'street')[0]
  const east = arm(200, 0),
    south = arm(0, 200)
  const west = arm(-200, 0),
    north = arm(0, -200)
  const node = city.nodes.find((n) => n.id === east.a)!
  node.priority = east.id
  node.actuated = { main: 24, cross: 12 }
  const game = new Game(city, 0)
  const sim = game.sim
  const main = sim.traffic.get(-east.id)!,
    cross = sim.traffic.get(-south.id)!
  function demand(time: number, horizontal: boolean, vertical: boolean) {
    main.lanes[0] = horizontal ? [{ x: 190, path: [-east.id, west.id] } as Car] : []
    cross.lanes[0] = vertical ? [{ x: 190, path: [-south.id, north.id] } as Car] : []
    sim.signals.update(time, sim.traffic)
    return [green(main.edge, time), green(cross.edge, time)]
  }
  return { game, sim, node, cross, main, demand }
}

test('a green rests without a competing call and clears before serving a side street', () => {
  const { demand, main, cross } = crossing()
  assert.deepEqual(demand(120, false, false), [true, false])
  assert.deepEqual(demand(121, false, true), [false, false])
  assert.deepEqual(demand(123.9, false, true), [false, false])
  assert.deepEqual(demand(124, false, true), [false, true])
  assert.deepEqual(demand(130, true, false), [false, true])
  assert.deepEqual(demand(131, true, false), [false, false])
  assert.equal(redDuration(main.edge), 18)
  assert.equal(redDuration(cross.edge), 30)
})

test('a passing platoon extends green until its gap or the maximum after a call', () => {
  const { demand } = crossing()
  demand(45, true, false)
  assert.deepEqual(demand(46, true, true), [true, false])
  assert.deepEqual(demand(69, true, true), [true, false])
  assert.deepEqual(demand(70, true, true), [false, false])
  assert.deepEqual(demand(73, true, true), [false, true])
  assert.deepEqual(demand(80, true, true), [false, true])
  assert.deepEqual(demand(82.9, true, false), [false, true])
  assert.deepEqual(demand(83, true, false), [false, false])
})

test('vehicles that finish on this arm, are already crossing or are upstream do not request a change', () => {
  const { cross, sim, main } = crossing()
  for (const car of [
    { x: 190, path: [1] },
    { x: 190, path: [1, 2], committed: 0 },
    { x: 100, path: [1, 2] },
  ]) {
    cross.lanes[0] = [car as Car]
    sim.signals.update(120, sim.traffic)
    assert.ok(green(main.edge, 120))
  }
})

test('a pending phase change survives a save, a street edit and a worker frame', () => {
  const { game, sim, node, demand, main, cross } = crossing()
  demand(8, false, true)
  main.lanes[0] = []
  cross.lanes[0] = []
  sim.tick = 20
  const fresh = crossing().game
  fresh.sim.restore(JSON.parse(JSON.stringify(sim.save())))
  const state = (game: Game) =>
    game.sim.graph.incoming.get(node.id)!.map((e) => green(e, game.sim.time))
  assert.deepEqual(state(fresh), [false, false, false, false])
  fresh.edit((c) => {
    c.roads[0].name = 'First'
  })
  assert.deepEqual(state(fresh), state(game))
  for (let i = 0; i < 8; i++) fresh.sim.step(0, true)
  applyFrame(game, structuredClone(new FrameWriter().write(fresh)))
  assert.deepEqual(state(game), [false, true, false, true])
  assert.deepEqual(state(game), state(fresh))
})

test('changing the main axis preserves the physical green and the previous phase label', () => {
  const { game, sim, demand, node, main, cross } = crossing()
  demand(8, false, true)
  demand(11, false, true)
  cross.lanes[0] = []
  sim.tick = 30
  game.edit((c) => {
    c.nodes.find((n) => n.id === node.id)!.priority = cross.edge.road.id
  })
  const next = sim.graph.edges.get(cross.edge.id)!
  assert.ok(green(next, sim.time))
  assert.equal(green(sim.graph.edges.get(main.edge.id)!, sim.time), false)
  assert.equal(next.phase!.last!.main, false)
})

test('enabling detection during fixed cross green retains that green', () => {
  const { game, sim, node, cross } = crossing()
  const edit = (on: boolean) =>
    game.edit((c) => {
      const n = c.nodes.find((n) => n.id === node.id)!
      n.actuated = on ? { main: 35, cross: 25 } : undefined
    })
  sim.tick = 100
  edit(false)
  assert.equal(green(sim.graph.edges.get(cross.edge.id)!, sim.time), true)
  edit(true)
  assert.equal(green(sim.graph.edges.get(cross.edge.id)!, sim.time), true)
})

test('a continuous flow on the main road still lets a cross street driver get through', () => {
  const { sim, main, cross } = crossing()
  sim.rng.state = 42
  const request = (edge: typeof main.edge) => ({
    origin: edge.from.id,
    target: edge.next.find((e) => e.to.y === -edge.from.y && e.to.x === -edge.from.x)!.to.id,
    source: 22,
    destination: 23,
    purpose: 'Work',
    start: 0,
  })
  for (let i = 0; i < 30; i++) sim.pending.push(request(main.edge))
  sim.pending.push(request(cross.edge))
  for (let i = 0; i < 450; i++) sim.step(0, true)
  assert.equal(sim.completed, 31)
  assert.equal(sim.failed, 0)
  assert.ok(cross.edge.phase!.last)
})

test('enabling detection while paused reads vehicles already waiting at red', () => {
  const { game, sim, node, cross } = crossing()
  game.edit((c) => {
    delete c.nodes.find((n) => n.id === node.id)!.actuated
  })
  sim.rng.state = 42
  sim.pending.push({
    origin: cross.edge.from.id,
    target: cross.edge.next.find((e) => e.to.y < 0)!.to.id,
    source: 8,
    destination: 9,
    purpose: 'Work',
    start: 0,
  })
  for (let i = 0; i < 60; i++) sim.step(0, true)
  assert.equal(sim.cars.size, 1)
  game.edit((c) => {
    c.nodes.find((n) => n.id === node.id)!.actuated = { main: 35, cross: 25 }
  })
  assert.equal(sim.graph.edges.get(cross.edge.id)!.phase!.clearing, sim.time)
})

test('queue observations on demand-responsive signals end only when clearance begins', () => {
  const { sim, cross, main, demand } = crossing()
  const queued = { id: 42, x: 190, path: [cross.edge.id, 1], speed: 0 } as Car
  const observe = (time: number) => {
    sim.signals.update(time, sim.traffic)
    sim.signalQueues.update(time, sim.roadSamples)
  }
  demand(20, false, true)
  cross.lanes[0] = [queued]
  sim.signalQueues.update(20, sim.roadSamples)
  observe(23)
  observe(65)
  assert.equal(sim.roadSamples.save().rows.length, 0)
  main.lanes[0] = [{ id: 43, x: 190, path: [main.edge.id, 1], speed: 0 } as Car]
  observe(66)
  observe(78)
  const [[id, row]] = sim.roadSamples.save().rows
  assert.equal(id, cross.edge.id)
  assert.equal(row.greens, 1)
  assert.equal(row.missed, 1)
})
