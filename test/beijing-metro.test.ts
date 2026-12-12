import assert from 'node:assert/strict'
import test from 'node:test'
import { innerBeijing } from '../src/city/beijing-inner.ts'
import { streetLots } from '../src/core/frontage.ts'
import { Graph } from '../src/core/routes.ts'
import { planJourney } from '../src/transit/planner.ts'
import { TransitSystem } from '../src/transit/system.ts'

const city = innerBeijing()
const { network, state } = new TransitSystem(city, new Graph(city))
const { lines, stops } = city.transit!

test('Beijing metro tracks meet the rail limits and Line 2 closes in both directions', () => {
  assert.deepEqual([...network.issues], [])
  assert.deepEqual(
    [...network.railExceptions].flatMap(([id, issues]) =>
      issues.map(({ index, message }) => [network.lines.get(id)!.name, index, message]),
    ),
    [],
  )
  assert.equal(network.patterns.size, 8)
  const ring = lines.find((line) => line.name === '2号线')!
  assert.equal(new Set(ring.stops).size, 18)
  for (const id of [ring.id, -ring.id]) {
    const { stops, tracks } = network.patterns.get(id)!
    assert.equal(tracks.length, 18)
    assert.equal(stops[0], stops.at(-1))
  }
})

test('Every Beijing platform can be reached on foot from an occupied district', () => {
  const { access } = streetLots(city)
  const reachable = new Set<number>()
  for (const zone of city.zones) {
    if (!zone.occupied) continue
    for (const door of access.get(zone.id)!)
      for (const id of network.walkRoutes(zone.id, door).keys()) reachable.add(id)
  }
  for (const stop of stops) {
    assert.ok(stop.entrance, stop.name)
    assert.ok(network.nodes.has(stop.id), stop.name)
    assert.ok(reachable.has(stop.id), stop.name)
  }
})

test('Passengers can walk in both directions between platforms at all eight Beijing interchanges', () => {
  for (const name of ['西直门', '雍和宫', '建国门', '崇文门', '宣武门', '复兴门', '西单', '东单']) {
    const platforms = stops.filter((s) => s.name.startsWith(name))
    assert.equal(platforms.length, 2, name)
    const [a, b] = platforms
    assert.deepEqual(a.entrance, b.entrance, name)
    assert.ok(network.transfers.get(a.id)?.has(b.id), name)
    assert.ok(network.transfers.get(b.id)?.has(a.id), name)
  }
})

test('A morning passenger from Beixinqiao can change at Dongdan for Tiananmen West', () => {
  function junction(name: string) {
    const stop = stops.find((s) => s.name === name)!
    return network.nodes.get(stop.id)!
  }
  const origin = junction('北新桥')
  const target = junction('天安门西')
  const trip = {
    origin,
    target,
    source: -origin,
    destination: -target,
    purpose: 'Work',
    start: 8 * 3600,
  }
  const journey = planJourney(network, state, {}, trip)!
  assert.deepEqual(
    journey.legs.map(({ from, to }) => [
      network.stops.get(from)!.name,
      network.stops.get(to)!.name,
    ]),
    [
      ['北新桥', '东单 · 5'],
      ['东单 · 1', '天安门西'],
    ],
  )
})
