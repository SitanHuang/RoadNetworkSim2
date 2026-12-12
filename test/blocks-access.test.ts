import test from 'node:test'
import assert from 'node:assert/strict'
import { accessibility } from '../src/city/access.ts'
import { Simulation } from '../src/core/simulation.ts'
import { service } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

test('activity access responds to direction-dependent grades and disruption times', () => {
  const c = corridor(),
    sim = new Simulation(c)
  const baseline = accessibility(c, sim)
  const edge = sim.graph.edges.get(6)!
  edge.seconds += 300
  const hill = accessibility(c, sim)
  assert.ok(hill.get(8)! < baseline.get(8)!)
  assert.equal(hill.get(9), baseline.get(9))
  edge.disruption = 120
  assert.ok(accessibility(c, sim).get(8)! < hill.get(8)!)
})

test('a car restriction severs commuting access until it ends', () => {
  const c = corridor()
  c.roads[1].policy = { exclude: ['car'], from: 7, to: 9 }
  const sim = new Simulation(c, 8 * 3600)
  assert.equal(accessibility(c, sim).get(8), 0)
  sim.graph.setHour(10)
  assert.ok(accessibility(c, sim).get(8)! > 0.8)
})

test('frequent transit restores access across disconnected districts', () => {
  const c = corridor()
  c.roads[1].closed = true
  c.transit = {
    stops: [
      { id: 20, name: 'South', parking: 0, x: 10, y: 15 },
      { id: 21, name: 'North', parking: 0, x: 1190, y: 15 },
    ],
    lines: [service(30, 'M', 'metro', [20, 21])],
  }
  const quick = accessibility(c, new Simulation(c, 8 * 3600)).get(8)!
  assert.ok(quick > 0.5 && quick < 1)
  c.transit.lines[0].headway = 1200
  assert.ok(accessibility(c, new Simulation(c, 8 * 3600)).get(8)! < quick)
  assert.equal(accessibility(c, new Simulation(c, 2 * 3600)).get(8), 0)
})

test('an isolated residential area can grow around a regional gateway to outside jobs', () => {
  const c = corridor()
  c.zones.pop()
  c.nodes[3].gateway = { name: 'South', inbound: 0, outbound: 500, through: 0 }
  assert.ok(accessibility(c, new Simulation(c)).get(8)! > 0)
})

test('two districts sharing a junction still pay for access at each end', () => {
  const city = corridor()
  const [home, office] = city.zones
  office.polygon = home.polygon.map(({ x, y }) => ({ x, y: -y }))
  const near = accessibility(city, new Simulation(city)).get(home.id)!
  assert.ok(near > 0.9 && near < 1)
  for (const p of office.polygon) p.y -= 100
  assert.ok(accessibility(city, new Simulation(city)).get(home.id)! < near)
})

test('a small office near home competes with a larger one farther away', () => {
  const city = corridor()
  const [home, distant] = city.zones
  const nearby = {
    ...distant,
    id: city.next++,
    occupied: 1,
    polygon: home.polygon.map(({ x, y }) => ({ x, y: -y })),
  }
  const baseline = accessibility(city, new Simulation(city)).get(home.id)
  city.zones.push(nearby)
  const sim = new Simulation(city)
  assert.equal(accessibility(city, sim).get(home.id), baseline)
  nearby.occupied = 2000
  distant.occupied -= 1999
  const improved = accessibility(city, sim).get(home.id)!
  assert.ok(improved > baseline!)
  city.zones.reverse()
  assert.equal(accessibility(city, new Simulation(city)).get(home.id), improved)
})

test('gateway access depends on directional peak flow and excludes through traffic', () => {
  const city = corridor()
  city.zones.pop()
  const gate = { name: 'East', inbound: 900, outbound: 0, through: 1000 }
  city.nodes[3].gateway = gate
  const sim = new Simulation(city)
  assert.equal(accessibility(city, sim).get(8), 0)
  gate.outbound = 1
  const small = accessibility(city, sim).get(8)!
  gate.outbound = 900
  assert.ok(small > 0 && small < accessibility(city, sim).get(8)!)
})

test('a walk across a car restriction requires an enabled path across each barrier', () => {
  const city = corridor()
  city.roads[1].policy = { exclude: ['car'], from: 7, to: 9 }
  city.walk = { enabled: true, share: 1, paths: [] }
  const reach = () => accessibility(city, new Simulation(city, 8 * 3600)).get(8)!
  const walk = reach()
  assert.ok(walk > 0 && walk < 0.5)
  city.walk.share = 0
  assert.equal(reach(), 0)
  city.walk.share = 1
  const a = { ...city.nodes[0], id: city.next++, x: 600, y: -200 }
  const b = { ...a, id: city.next++, y: 200 }
  city.nodes.push(a, b)
  city.roads.push({
    ...city.roads[0],
    kind: 'highway',
    id: city.next++,
    a: a.id,
    b: b.id,
    points: [a, b],
  })
  assert.equal(reach(), 0)
  city.walk.paths.push({
    id: city.next++,
    name: 'Bridge',
    bridge: true,
    points: [
      { x: 560, y: 5 },
      { x: 640, y: 5 },
    ],
  })
  assert.ok(reach() > 0)
})

function interchange() {
  const city = corridor()
  // Separate stops beyond walking range so a direct walk to the
  // second line cannot bypass the transfer under test.
  for (const p of city.zones[1].polygon) p.x += 4800
  city.roads = []
  const stops = [0, 3000, 6000].map((x, i) => ({
    id: 20 + i,
    name: String(i),
    parking: 0,
    x,
    y: 30,
  }))
  const lines = [0, 1].map((i) => ({
    ...service(30 + i, String(i), 'metro', [20 + i, 21 + i]),
    headway: 120,
    last: 8 * 3600,
  }))
  city.transit = { stops, lines }
  return city
}

test('the transfer must be made before the connecting line’s final dispatch', () => {
  const city = interchange()
  const reach = (time: number) => accessibility(city, new Simulation(city, time)).get(8)!
  assert.ok(reach(8 * 3600 - 600) > 0)
  assert.equal(reach(8 * 3600 - 145), 0)
  city.transit!.lines[1].last += 600
  assert.ok(reach(8 * 3600 - 145) > 0)
})

test('the station approach must fit before the final departure', () => {
  const city = interchange()
  city.transit!.lines[1].last += 600
  city.transit!.stops[0].entrance = { x: 200, y: 30 }
  const reach = (time: number) => accessibility(city, new Simulation(city, time)).get(8)!
  assert.ok(reach(8 * 3600 - 600) > 0)
  assert.equal(reach(8 * 3600 - 145), 0)
})

test('a parking surcharge lowers road access without changing walk access', () => {
  const city = corridor()
  city.walk = { enabled: true, paths: [] }
  const sim = new Simulation(city)
  const baseline = accessibility(city, sim).get(8)!
  city.zones[1].parkingSeconds = 2100
  const onFoot = accessibility(city, sim).get(8)!
  assert.ok(onFoot < baseline)
  city.roads[1].closed = true
  sim.replace(city)
  assert.equal(accessibility(city, sim).get(8), onFoot)
})

test('the last train still serves downstream platforms after dispatch closes', () => {
  const city = interchange()
  city.transit!.lines = [{ ...city.transit!.lines[0], stops: [20, 21, 22] }]
  for (const p of city.zones[0].polygon) p.x += 3000
  assert.ok(accessibility(city, new Simulation(city, 8 * 3600)).get(8)! > 0)
  assert.equal(accessibility(city, new Simulation(city, 8 * 3600 + 300)).get(8), 0)
})

test('a downstream platform is unavailable before its first call comes within one headway', () => {
  const city = interchange()
  const start = 8 * 3600
  city.transit!.lines = [
    { ...city.transit!.lines[0], first: start, last: start + 3600, stops: [20, 21, 22] },
  ]
  for (const p of city.zones[0].polygon) p.x += 3000
  assert.equal(accessibility(city, new Simulation(city, start - 100)).get(8), 0)
  assert.ok(accessibility(city, new Simulation(city, start + 240)).get(8)! > 0)
})

test('a rider may transfer to a line which opens during the first ride', () => {
  const city = interchange()
  const start = 8 * 3600
  city.transit!.lines[0].last += 3600
  city.transit!.lines[1].first = start + 240
  city.transit!.lines[1].last += 3600
  assert.ok(accessibility(city, new Simulation(city, start - 1)).get(8)! > 0)
})

test('a slower connection is still useful after the faster line closes', () => {
  const city = interchange()
  city.transit!.lines.push({ ...city.transit!.lines[1], id: 32, last: 9 * 3600, headway: 360 })
  const start = 8 * 3600
  const early = accessibility(city, new Simulation(city, start - 600)).get(8)!
  const late = accessibility(city, new Simulation(city, start - 145)).get(8)!
  assert.ok(early > late && late > 0)
})
