import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { service } from '../src/transit/model.ts'
import { View } from '../src/ui/view.ts'
import { inspectPassenger, transitInspect, transitWalkerHit } from '../src/transit/inspect.ts'
import { transitAction, transitPanel } from '../src/transit/ui.ts'
import { walkerPoint } from '../src/transit/walking.ts'
import { corridor } from './fixture.ts'

function connection() {
  const city = corridor()
  city.nodes[3].x = 3700
  const stops = [80, 1200, 1280, 3600].map((x, i) => ({
    id: city.next++,
    x,
    y: 0,
    name: ['North', 'Hall', 'Plaza', 'Airport'][i],
    parking: 0,
  }))
  const ids = stops.map((s) => s.id)
  const lines = [
    service(city.next++, 'Blue', 'metro', ids.slice(0, 2)),
    service(city.next++, 'Express', 'rail', ids.slice(2)),
  ]
  for (const l of lines) {
    l.first = 120
    l.headway = 180
  }
  city.transit = { stops, lines }
  const game = new Game(city, 0)
  const trip = { source: -1, destination: -4, origin: 1, target: 4, start: 0, purpose: 'Flight' }
  const sim = game.sim.transit
  assert.deepEqual(sim.assign([trip], { state: 0, draw: () => 0 }), [])
  return { game, sim, trip, ids }
}

test('one watched passenger retains identity during transfer, final walk and arrival', () => {
  const { game, sim } = connection()
  sim.step(10, [])
  const frame = sim.frame()
  assert.equal(frame.walkerIds.length, 1)
  const id = frame.walkerIds[0]
  assert.equal(frame.watched, undefined)
  sim.watch(id)
  const states = new Set<string>()
  for (let t = 11; t <= 900; t++) {
    sim.step(t, [])
    const f = sim.frame()
    assert.equal(f.walkerIds.length, f.walkers.length / 4)
    const w = f.watched!
    assert.equal(w.id, id)
    assert.equal(w.rider!.id, id)
    if (w.phase === 'onboard') assert.ok(f.runs.some((r) => r.id === w.run))
    states.add(w.phase)
    if (t === 270) {
      const loaded = Game.load(JSON.parse(JSON.stringify(game.save()))).sim.transit
      loaded.watch(id)
      assert.deepEqual(loaded.frame().watched, w)
    }
  }
  assert.deepEqual([...states], ['access', 'waiting', 'onboard', 'transfer', 'egress', 'arrived'])
  sim.watch(undefined)
  assert.equal(sim.frame().watched, undefined)
})

test('a cancelled passenger is explicitly stranded and the watcher cannot switch to a neighbour', () => {
  const { game, sim } = connection()
  sim.step(20, [])
  const id = sim.frame().walkerIds[0]
  sim.watch(id)
  assert.equal(sim.frame().watched?.phase, 'access')
  game.edit((city) => {
    city.transit!.lines[1].enabled = false
  })
  assert.equal(sim.frame().watched?.phase, 'lost')
  assert.equal(sim.frame().watched?.id, id)
  assert.equal(sim.frame().walkerIds.length, 0)
})

test('picking matches the interpolated walking point and takes precedence over stations', () => {
  const { game, sim, ids } = connection()
  const v = new View()
  v.zoom = 12
  v.fraction = 0.35
  sim.step(57, [])
  const frame = sim.frame()
  game.sim.tick = 145
  const point = walkerPoint(frame, 0, game.sim.time + v.fraction)
  const id = frame.walkerIds[0]
  assert.deepEqual(transitWalkerHit(game, v, point), { id, distance: 0 })
  v.vehicles = false
  assert.equal(transitWalkerHit(game, v, point), undefined)
  v.vehicles = true
  v.zoom = 0.15
  assert.equal(transitWalkerHit(game, v, point), undefined)
  v.zoom = 1
  v.tool = 'transit'
  assert.ok(transitInspect(game, v, point))
  assert.equal(sim.watching, id)
  const panel = transitPanel(game, v)
  for (const word of ['Passenger ' + id, 'North', 'Hall', 'Plaza', 'Airport', 'Express'])
    assert.ok(panel.includes(word), word)
  transitAction(game, v, 'tx/stop/' + ids[0])
  assert.equal(sim.watching, undefined)
  v.tool = 'inspect'
  inspectPassenger(game, v, id)
  assert.equal(v.tool, 'transit')
  for (let t = 58; t <= 900; t++) sim.step(t, [])
  assert.match(transitPanel(game, v), /Arrived/)
})

test('a final walk keeps its geometry when the alighting station is removed or a save is restored', () => {
  const { game, sim } = connection()
  let t = 0
  while (!sim.state.walking.length && t < 900) sim.step(t++, [])
  const rider = sim.state.walking[0]
  sim.watch(rider.id)
  sim.step(t + 8, [])
  const before = sim.frame().walkers
  assert.equal(before.length, 4)
  game.edit((city) => {
    city.transit = { lines: [], stops: [] }
  })
  assert.deepEqual(sim.frame().walkers, before)
  const saved = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(saved.sim.transit.frame().walkers, before)
  sim.step(t + 120, [])
  assert.equal(sim.frame().watched?.phase, 'arrived')
})

test('an inaccessible transfer after a station move strands the passenger at the alighting point', () => {
  const { game, sim } = connection()
  for (let t = 0; t <= 130; t++) sim.step(t, [])
  game.edit((city) => {
    city.transit!.stops[2].y += 750
  })
  for (let t = 131; t <= 900; t++) sim.step(t, [])
  assert.equal(sim.state.totals.completed, 0)
  assert.equal(sim.state.totals.lost, 1)
})

test('a relocated starting platform does not take its approaching pedestrians along', () => {
  const { game, sim } = connection()
  sim.step(20, [])
  sim.watch(sim.frame().walkerIds[0])
  assert.equal(sim.frame().watched?.phase, 'access')
  game.edit((city) => {
    city.transit!.stops[0].x += 500
  })
  assert.equal(sim.frame().watched?.phase, 'lost')
  assert.equal(sim.state.totals.lost, 1)
})

test('a floating passenger keeps travelling when the sidebar changes passengers', () => {
  const { sim, trip } = connection()
  sim.assign([trip], { state: 0, draw: () => 0 })
  sim.step(10, [])
  const [a, b] = sim.frame().walkerIds
  assert.notEqual(a, b)
  sim.watch(a, [b])
  assert.equal(sim.frame().watched?.id, a)
  assert.equal(sim.frame().comparisons?.[0].id, b)
  sim.watch(undefined, [a, b])
  for (let t = 11; t <= 900; t++) {
    sim.step(t, [])
    const frame = sim.frame()
    assert.equal(frame.watched, undefined)
    assert.deepEqual(
      frame.comparisons?.map((p) => p.rider?.id),
      [a, b],
    )
  }
  assert.ok(sim.frame().comparisons?.every((p) => p.phase === 'arrived'))
  sim.watch()
  assert.equal(sim.frame().comparisons, undefined)
})
