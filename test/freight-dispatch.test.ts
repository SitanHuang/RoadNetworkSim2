import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { district } from '../src/city/growth.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { distance } from '../src/core/geometry.ts'
import { emptyCity } from '../src/core/model.ts'
import { Dispatch } from '../src/freight/dispatch.ts'
import type { Hub } from '../src/freight/hubs.ts'
import { drawFreight, freightHit } from '../src/freight/render.ts'
import { service } from '../src/transit/model.ts'
import { View } from '../src/ui/view.ts'

const point = { x: 2000, y: 30 }
const rail: Hub = { id: 71, kind: 'rail', line: 20, stop: 8, exit: 9, point }
const dock: Hub = { id: 72, kind: 'dock', berth: { x: 2000, y: 100 }, point }

function layout() {
  const city = emptyCity()
  const line = service(20, 'North', 'rail', [7, 8, 9])
  line.guides = [[], [{ x: 3000, y: 250 }]]
  city.transit = {
    stops: line.stops.map((id, i) => ({
      id,
      name: String(id),
      x: i * 2000,
      y: 0,
      angle: 0,
      parking: 0,
    })),
    lines: [line],
  }
  return city
}

function terminal(...hubs: Hub[]) {
  const dispatch = new Dispatch()
  dispatch.configure(layout(), hubs)
  return dispatch
}

test('only loads delivered before the slot can leave and excess loads wait', () => {
  const d = terminal(rail)
  d.step(86400)
  assert.equal(d.report(71).departures, 0)
  for (let i = 0; i < 13; i++) d.arrive(71, 86401 + i)
  assert.equal(d.report(71).next, 87300)
  d.arrive(71, 87300)
  assert.deepEqual(d.report(71), {
    queued: 4,
    dispatched: 10,
    departures: 1,
    exported: 0,
    next: 88200,
  })
  d.step(87800)
  assert.equal(d.report(71).exported, 10)
  d.step(90000)
  assert.equal(d.report(71).dispatched, 14)
  assert.equal(d.report(71).exported, 14)
  assert.equal(d.report(71).departures, 2)
  assert.equal(d.report(71).next, undefined)
})

test('the train follows the guide, has six cars and clears the platform on arrival', () => {
  const d = terminal(rail)
  d.arrive(71, 42)
  d.step(900)
  const [train] = d.trains(900)
  assert.equal(train.cars.length, 6)
  assert.equal(train.load, 1)
  const mid = d.trains((900 + train.until) / 2)[0]
  for (const car of mid.cars) assert.ok(Math.abs(car.point.y - 250) < 5)
  for (let i = 1; i < mid.cars.length; i++)
    assert.ok(Math.abs(distance(mid.cars[i].point, mid.cars[i - 1].point) - 23) < 0.2)
  const before = train.until - 0.01
  d.step(before)
  assert.equal(d.report(71).exported, 0)
  assert.ok(Math.abs(d.trains(before)[0].cars[0].point.x - 4057.5) < 0.01)
  d.step(train.until)
  assert.equal(d.report(71).exported, 1)
  assert.deepEqual(d.trains(train.until), [])
})

test('reverse freight uses the right-hand track and passes intermediate stops', () => {
  const d = terminal({ ...rail, stop: 9, exit: 7 })
  d.arrive(71, 100)
  d.step(900)
  const [train] = d.trains(900)
  assert.ok(Math.abs(train.cars[0].point.y + 2.4) < 0.01)
  assert.ok(train.cars[0].point.x < 4000)
  assert.ok(d.trains(train.until - 1)[0].cars[0].point.x < 0)
})

function canvas() {
  const positions: number[][] = []
  const ctx = new Proxy(
    {
      translate(x: number, y: number) {
        positions.push([x, y])
      },
    },
    {
      get(target, key) {
        return Reflect.get(target, key) ?? (() => {})
      },
    },
  ) as unknown as CanvasRenderingContext2D
  return { ctx, positions }
}

test('the train is drawn at car positions at street scale and once at city scale', () => {
  const d = terminal(rail)
  d.arrive(71, 120)
  d.step(930)
  const view = new View()
  const { ctx, positions } = canvas()
  view.x = 2200
  view.width = 1000
  view.height = 800
  drawFreight(ctx, d, view, 930)
  const [train] = d.trains(930)
  assert.deepEqual(
    positions,
    train.cars.map(({ point }) => [point.x, point.y]),
  )
  positions.length = 0
  view.zoom = 0.05
  drawFreight(ctx, d, view, 930)
  assert.equal(positions.length, 1)
  positions.length = 0
  view.x = -60000
  drawFreight(ctx, d, view, 930)
  assert.equal(positions.length, 0)
  view.x = 2200
  view.vehicles = false
  drawFreight(ctx, d, view, 930)
  assert.equal(positions.length, 0)
})

test('a ship at the mapped berth carries up to forty loads every half hour', () => {
  const d = terminal(dock)
  for (let i = 0; i < 43; i++) d.arrive(72, 1000 + i)
  const view = new View()
  view.x = 2000
  view.y = 100
  const { ctx, positions } = canvas()
  drawFreight(ctx, d, view, 1000)
  assert.ok(positions.some(([x, y]) => x === 2000 && y === 100))
  d.step(1800)
  assert.deepEqual(d.report(72), {
    queued: 3,
    departures: 1,
    dispatched: 40,
    exported: 40,
    next: 3600,
  })
  d.step(3600)
  assert.equal(d.report(72).exported, 43)
  positions.length = 0
  drawFreight(ctx, d, view, 3600)
  assert.equal(positions.length, 0)
})

test('save and restore preserve the train position and the next batch across layout edits', () => {
  const d = terminal(rail, dock)
  for (let i = 0; i < 11; i++) d.arrive(71, 20 + i)
  d.arrive(72, 90)
  d.step(950)
  const data = d.save()
  const restored = terminal(dock, rail)
  restored.restore(JSON.parse(JSON.stringify(data)))
  assert.deepEqual(restored.trains(950), d.trains(950))
  restored.configure(layout(), [rail])
  restored.step(1900)
  assert.equal(restored.report(71).departures, 2)
  assert.equal(restored.report(72).exported, 0)
  assert.equal(d.report(71).departures, 1)
  restored.restore(data)
  assert.deepEqual(restored.trains(950), d.trains(950))
  restored.restore()
  assert.equal(restored.report(71).queued, 0)
  assert.equal(restored.report(71).dispatched, 0)
})

test('the oldest slot goes first when a long train holds up other freight on the same track', () => {
  const city = layout()
  city.transit!.stops[2].x = 40000
  city.transit!.lines[0].guides = []
  const d = new Dispatch()
  const hubs = [rail, { ...rail, id: 72 }, { ...rail, id: 73, stop: 9, exit: 7 }]
  d.configure(city, hubs)
  for (let i = 0; i < 22; i++) d.arrive(71, 20)
  d.arrive(72, 40)
  d.arrive(73, 50)
  d.step(900)
  const trains = d.trains(900)
  assert.equal(trains.length, 2)
  assert.equal(d.report(72).queued, 1)
  const clear = trains[0].until
  assert.ok(clear > 1800)
  assert.equal(d.report(72).next, clear)
  d.step(clear)
  assert.equal(d.report(72).departures, 1)
  assert.equal(d.report(71).departures, 1)
  d.step(50000)
  assert.equal(d.report(71).exported, 22)
  assert.equal(d.report(72).exported, 1)
  assert.equal(d.report(73).exported, 1)
})

test('a worker frame and a saved city place the same freight train on the regional line', () => {
  const city = layout()
  city.next = 71
  const site = district(
    city,
    [
      { x: 1970, y: 20 },
      { x: 2030, y: 20 },
      { x: 2030, y: 80 },
      { x: 1970, y: 80 },
    ],
    'industry',
    3,
  )
  site.hub = 'rail'
  city.markets = [
    {
      id: city.next++,
      name: 'North',
      profile: 'intercity',
      inbound: 0,
      outbound: 100,
      links: [{ id: city.next++, kind: 'rail', ref: 20, stop: 9, minutes: 25 }],
    },
  ]
  const game = new Game(city, 899)
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  const { sim } = game
  sim.dispatch.arrive(site.id, sim.time)
  for (let i = 0; i < 40; i++) sim.step(0)
  const trains = sim.dispatch.trains(sim.time)
  assert.equal(trains.length, 1)
  applyFrame(display, structuredClone(writer.write(game)))
  assert.deepEqual(display.sim.dispatch.trains(sim.time), trains)
  const saved = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(saved.sim.dispatch.trains(sim.time), trains)
})

test('clicking a moving wagon or a ship at berth opens its dispatching terminal', () => {
  const d = terminal(rail, dock)
  d.arrive(71, 300)
  d.arrive(72, 370)
  d.step(901)
  const view = new View()
  view.zoom = 1
  view.vehicles = true
  const wagon = d.trains(901)[0].cars[4]
  assert.equal(freightHit(d, view, 901, wagon.point), 71)
  assert.equal(freightHit(d, view, 901, dock.berth!), 72)
  assert.equal(freightHit(d, view, 901, { x: 2000, y: 48 }), undefined)
  view.vehicles = false
  assert.equal(freightHit(d, view, 901, dock.berth!), undefined)
})
