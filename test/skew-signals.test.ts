import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Graph, green } from '../src/core/routes.ts'

function skewCrossing() {
  const city = emptyCity()
  const junction = { x: 0, y: 0 }
  const arm = (x: number, y: number) => addRoad(city, [junction, { x, y }], 'street')[0]
  const east = arm(200, 0)
  const southwest = arm(-180, 110)
  const west = arm(-200, 0)
  const northeast = arm(180, -110)
  const node = city.nodes.find((n) => n.id === east.a)!
  Object.assign(node, { cycle: 80, split: 0.4, offset: 0 })
  return { city, node, east, southwest, west, northeast }
}

test('a skew four-way crossing gives opposite approaches their own green even below 45 degrees', () => {
  const { city, node, east, west, southwest, northeast } = skewCrossing()
  const incoming = new Graph(city).incoming.get(node.id)!
  const allowed = (time: number) => incoming.filter((e) => green(e, time)).map((e) => e.road.id)
  assert.deepEqual(allowed(15), [east.id, west.id])
  assert.deepEqual(allowed(50), [southwest.id, northeast.id])
  assert.deepEqual(allowed(30), [])
})

test('a selected axis through an outbound one-way arm still identifies the opposing approach', () => {
  const { city, node, southwest, northeast } = skewCrossing()
  node.control = 'signal'
  node.priority = northeast.id
  northeast.oneWay = true
  const incoming = new Graph(city).incoming.get(node.id)!
  assert.deepEqual(
    incoming.filter((e) => e.primary).map((e) => e.road.id),
    [southwest.id],
  )
})
