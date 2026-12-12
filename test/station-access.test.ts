import { accessPanel } from '../src/transit/access-panel.ts'
import { View } from '../src/ui/view.ts'
import type { Point } from '../src/core/model.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { innerBeijing } from '../src/city/beijing-inner.ts'
import { distance } from '../src/core/geometry.ts'
import { previewAccess, stationAccess, accessTotals, stationRange } from '../src/transit/access.ts'
import { corridor } from './fixture.ts'

test('an entrance inside the circle can lack a route to Fuchengmen until a bridge connects both sidewalks', () => {
  const game = new Game(innerBeijing())
  const station = game.city.transit!.stops.find((s) => s.name === '阜成门')!
  const site = game.city.zones.find((z) => z.name === '月坛北里')!
  const before = stationAccess(game, station.id, 800)
  const west = before.find((r) => r.zone.id === site.id)!
  assert.equal(west.total, 9)
  assert.equal(west.nearby.length, 5)
  assert.equal(west.reached, 0)
  assert.equal(stationAccess(game, station.id, 800), before)
  const old = accessTotals(before)
  game.edit((city) => {
    city.walk = {
      enabled: true,
      paths: [
        {
          id: city.next++,
          name: '西二环天桥',
          bridge: true,
          points: [{ x: 15250, y: 11709 }, station.entrance!],
        },
      ],
    }
  })
  const after = stationAccess(game, station.id, 800)
  const connected = after.find((r) => r.zone.id === site.id)!
  assert.equal(connected.reached, 2)
  assert.ok(accessTotals(after).residents > old.residents)
  for (const door of connected.nearby.filter((d) => d.status === 'reached')) {
    assert.deepEqual(door.route?.points.at(-1), station)
    assert.ok(door.route!.metres <= 800)
    assert.ok(door.route!.points.some((p) => p.x === 15250 && p.y === 11709))
  }
})

test('bus and rail coverage agree with the planner at each sampled driveway, including platform access', () => {
  const game = new Game(innerBeijing())
  const { sim } = game
  const network = sim.transit.network
  const station = Array.from(network.stops.values()).find((s) => s.name === '阜成门')!
  assert.equal(stationRange(network, station), 800)
  assert.equal(
    stationRange(network, { id: -1, x: 0, y: 0, name: '', parking: 0, platform: 'bus' }),
    400,
  )
  for (const limit of [400, 800] as const) {
    const rows = stationAccess(game, station.id, limit)
    let checked = 0
    for (const z of game.city.zones) {
      const doors = sim.demand.driveways.get(z.id)!
      const served = doors.filter(
        (d) => (network.walkRoutes(z.id, d).get(station.id)?.metres ?? Infinity) <= limit,
      )
      const row = rows.find((r) => r.zone.id === z.id)
      assert.equal(row?.reached ?? 0, served.length, z.name)
      const inside = doors.filter((d) => distance(network.foot.doorway(d)!, station) <= limit)
      assert.equal(row?.nearby.length ?? 0, inside.length, z.name)
      checked += served.length
    }
    assert.ok(checked > 0)
  }
})

test('a district without a driveway uses the same fallback as transit trips and growth updates its weight', () => {
  const city = corridor()
  city.roads = []
  city.transit = { lines: [], stops: [{ id: 10, name: 'South', x: 0, y: 50, parking: 0 }] }
  const game = new Game(city)
  const rows = stationAccess(game, 10, 400)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].fallback, true)
  assert.equal(rows[0].total, 1)
  assert.equal(rows[0].reached, 1)
  assert.equal(accessTotals(rows).residents, 5000)
  game.city.zones[0].occupied = 4000
  assert.equal(accessTotals(rows).residents, 4000)
})

test('a proposed span can land on an isolated sidewalk even when the endpoints look close', () => {
  const game = new Game(innerBeijing())
  const station = game.city.transit!.stops.find((s) => s.name === '阜成门')!
  const before = stationAccess(game, station.id, 800)
  const original = accessTotals(before)
  const candidate = (points: Point[]) =>
    previewAccess(game, station.id, 800, { id: game.city.next, name: '', bridge: true, points })
  assert.equal(
    candidate([
      { x: 15310, y: 11709 },
      { x: 15520, y: 11709 },
    ]).reached,
    original.reached,
  )
  const points = [{ x: 15250, y: 11709 }, station.entrance!]
  const forecast = candidate(points)
  assert.equal(forecast.reached, original.reached + 7)
  assert.equal(game.city.walk, undefined)
  assert.equal(stationAccess(game, station.id, 800), before)
  game.edit((city) => {
    city.walk = { enabled: true, paths: [{ id: city.next++, name: '', bridge: true, points }] }
  })
  assert.deepEqual(accessTotals(stationAccess(game, station.id, 800)), forecast)
})

test('walking links snap to the station entrance while Alt retains the pointer position', () => {
  const city = corridor()
  const entrance = { x: 410, y: 10 }
  city.transit = {
    lines: [],
    stops: [{ id: 10, x: 430, y: 10, parking: 0, name: 'Central', entrance }],
  }
  const game = new Game(city)
  const v = new View()
  v.stationWalk = { stop: 10, limit: 800 }
  v.tool = 'walk'
  const point = { x: 415, y: 10 }
  v.aim(game, point, false, false)
  assert.deepEqual(v.snap, entrance)
  assert.match(v.snapName, /Central/)
  v.aim(game, point, true, false)
  assert.deepEqual(v.snap, point)
})

test('longer walk reports include the Beijing Gymnasium without changing the rail reference distance', () => {
  const game = new Game(innerBeijing())
  const station = game.city.transit!.stops.find((s) => s.name === '天坛东门')!
  const rows = (limit: number) => stationAccess(game, station.id, limit)
  const stadium = (limit: number) => rows(limit).find((r) => r.zone.name === '北京体育馆')
  assert.equal(stadium(800), undefined)
  assert.equal(stadium(1600)?.reached, 2)
  assert.equal(stadium(2500)?.reached, 5)
  assert.equal(stationRange(game.sim.transit.network, station), 800)
  for (const e of stadium(2500)!.nearby) {
    assert.ok(e.route!.metres > 1400 && e.route!.metres < 2100)
    assert.deepEqual(e.route!.points.at(-1), station)
  }
  const html = accessPanel(game, { stop: station.id, limit: 2500 })
  assert.match(html, /北京体育馆/)
  assert.match(html, /study\/range\/1600/)
  assert.match(html, /study\/range\/2500/)
  assert.doesNotMatch(html, /hypothetical|No enabled line/)
})

test('a walk outside the selected band is distinguished from one with no route in the planner search', () => {
  const city = corridor()
  city.roads = []
  city.transit = {
    lines: [],
    stops: [{ id: 10, name: 'Station', x: 300, y: 50, parking: 0, entrance: { x: 700, y: 50 } }],
  }
  const game = new Game(city)
  const within = stationAccess(game, 10, 400)[0].nearby[0]
  assert.equal(within.status, 'detour')
  assert.ok(within.route!.metres > 800)
  const long = stationAccess(game, 10, 1600)[0].nearby[0]
  assert.equal(long.status, 'reached')
  city.transit.stops[0].entrance = { x: 1600, y: 50 }
  const unreachable = stationAccess(new Game(city), 10, 400)[0].nearby[0]
  assert.equal(unreachable.status, 'gap')
})
