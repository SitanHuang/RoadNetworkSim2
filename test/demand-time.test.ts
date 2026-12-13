import { unpack, type Snapshot } from '../src/runtime/archive.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { Demand, Random } from '../src/core/demand.ts'
import { Graph } from '../src/core/routes.ts'
import { compare } from '../src/experiment/compare.ts'
import type { Request } from '../src/runtime/worker.ts'
import { applySetting } from '../src/ui/settings.ts'
import { View } from '../src/ui/view.ts'
import { corridor } from './fixture.ts'

const rush = 8 * 60
const evening = 18 * 3600

test('a held morning produces the same local and gateway requests at sunset with current timestamps', () => {
  const city = corridor()
  city.nodes[0].gateway = { name: 'West', inbound: 900, outbound: 20, through: 600 }
  city.nodes[3].gateway = { name: 'East', inbound: 0, outbound: 0, through: 0 }
  const demand = new Demand(city, new Graph(city))
  const sample = (time: number, minute?: number) =>
    demand.generate(time, 600, 1, new Random(32), minute)
  const morning = sample(rush * 60)
  for (const purpose of ['Work', 'Inbound', 'Through'])
    assert.ok(morning.some((trip) => trip.purpose === purpose))
  const live = sample(evening)
  const held = sample(evening, rush)
  assert.deepEqual(
    held,
    morning.map((trip) => ({ ...trip, start: evening })),
  )
  assert.deepEqual(sample(evening), live)
  assert.deepEqual(
    sample(evening, 0),
    sample(0).map((trip) => ({ ...trip, start: evening })),
  )
})

test('bookings and one-time waves start and end once while routine demand is held', () => {
  const city = corridor()
  city.calendar = {
    intensity: 1,
    disabled: [],
    bookings: [
      {
        id: 10,
        name: 'Evening meeting',
        site: 9,
        start: evening,
        volume: 100,
        duration: 60,
        stay: 0,
        repeat: 'once',
        direction: 'in',
      },
    ],
  }
  const demand = new Demand(city, new Graph(city))
  demand.events.push({ zone: 9, start: evening + 60, duration: 60, volume: 100, outbound: true })
  const events = (time: number) =>
    demand.generate(time, 30, 1, new Random(5), rush).filter((trip) => trip.purpose === 'Event')
  assert.equal(events(evening - 30).length, 0)
  assert.ok(events(evening).some((trip) => trip.destination === 9))
  assert.ok(events(evening + 90).some((trip) => trip.source === 9))
  assert.equal(events(evening + 120).length, 0)
  assert.equal(events(evening + 86400).length, 0)
})

test('the city setting can freeze, change and release the profile across midnight and a reload', () => {
  const game = new Game(corridor(), 2 * 86400 - 2)
  const view = new View()
  applySetting(game, view, 'holdDemand', true)
  assert.equal(game.policy.demandMinute, 1439)
  applySetting(game, view, 'demandTime', '00:00')
  assert.equal(game.policy.demandMinute, 0)
  applySetting(game, view, 'demandTime', '08:03')
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.equal(restored.policy.demandMinute, rush + 3)
  restored.sim.rng = new Random(20)
  restored.sim.conditions.frequency = 0
  for (let i = 0; i < 600; i++) restored.step()
  assert.equal(restored.sim.time, 2 * 86400 + 238)
  assert.ok(restored.sim.history.pairs['8/9'] > 5)
  assert.equal(restored.sim.history.pairs['9/8'], undefined)
  applySetting(restored, view, 'holdDemand', false)
  assert.equal(restored.policy.demandMinute, undefined)
})

test('comparisons draw demand at the held time even when departures are measured at midnight', () => {
  const city = corridor()
  const spec = { before: city, after: city, minutes: 5, warmup: 0, seed: 75, scale: 1 }
  const morning = compare({ ...spec, start: rush * 60, demandMinute: rush })
  const night = compare({ ...spec, start: 0, demandMinute: rush })
  assert.ok(morning.trips > 20)
  assert.equal(night.trips, morning.trips)
  assert.deepEqual(night.before, night.after)
})

test('a worker applies demand changes to new trips and keeps the original clock in its snapshot', async (t) => {
  const game = new Game(corridor(), evening)
  game.sim.rng = new Random(55)
  game.sim.conditions.frequency = 0
  const snapshots: Snapshot[] = []
  const scope: {
    onmessage?: (event: { data: Request }) => void
    postMessage: (data: { type: string; state: Snapshot }) => void
  } = {
    postMessage: ({ type, state }) => {
      if (type === 'snapshot') snapshots.push(structuredClone(state))
    },
  }
  Object.assign(globalThis, { self: scope })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'self')
  })
  await import('../src/runtime/worker.ts')
  const post = (data: Request) => scope.onmessage!({ data: structuredClone(data) })
  post({ type: 'init', state: game.save() })
  post({
    type: 'settings',
    settings: {
      name: game.city.name,
      scale: 1,
      events: [],
      conditions: game.sim.conditions,
      policy: { ...game.policy, demandMinute: rush },
    },
  })
  for (let i = 0; i < 30; i++) post({ type: 'advance', steps: 10 })
  post({ type: 'snapshot', id: 1 })
  const { state } = await unpack({ state: snapshots[0], camera: { x: 0, y: 0, zoom: 1 } })
  const saved = Game.load(state)
  assert.equal(saved.policy.demandMinute, rush)
  assert.ok(saved.sim.time > evening)
  assert.ok(saved.sim.cars.size > 0)
  assert.ok([...saved.sim.cars.values()].every((car) => car.source === 8 && car.start >= evening))
})
