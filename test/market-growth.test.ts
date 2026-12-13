import assert from 'node:assert/strict'
import test from 'node:test'
import { accessibility } from '../src/city/access.ts'
import { Game } from '../src/city/game.ts'
import { growthBalance, growthTarget } from '../src/city/growth.ts'
import type { City } from '../src/core/model.ts'
import type { Market } from '../src/region/model.ts'
import { service } from '../src/transit/model.ts'
import { connectionsPanel } from '../src/ui/market.ts'
import { corridor } from './fixture.ts'

function addMarket(city: City, profile: Market['profile'] = 'commuter') {
  const market: Market = {
    id: city.next++,
    profile,
    name: 'East & West',
    inbound: 2000,
    outbound: 2000,
    links: [],
  }
  city.markets = [market]
  return market
}

function road(city: City, market: Market, node: number, minutes: number) {
  city.nodes[node - 1].gateway = { name: 'East gate', inbound: 900, outbound: 900, through: 500 }
  const link = { id: city.next++, kind: 'road' as const, ref: node, minutes }
  market.links.push(link)
  return link
}

test('linked gateways take their size and outside time from a single commuter market', () => {
  const city = corridor()
  city.zones.pop()
  const market = addMarket(city)
  const first = road(city, market, 4, 5)
  const game = new Game(city)
  const connection = () => game.connections.get(8)![0]
  assert.equal(connection().cost, 7.5 + 108 + 300)
  assert.equal(connection().destination, -market.id)
  assert.equal(connection().link, first.id)
  assert.equal(connection().mode, 'Car')
  assert.equal(connection().penalty, 0)
  const original = game.access.get(8)!
  const target = () =>
    growthTarget(city.zones[0], game.policy, growthBalance(city), game.access.get(8))!.target
  const before = target()

  // The second road saves 36 seconds in town and costs 36 seconds more outside it.
  const second = road(city, market, 3, 5.6)
  game.refreshAccess()
  assert.equal(game.access.get(8), original)
  second.minutes = 2
  game.refreshAccess()
  assert.equal(connection().link, second.id)
  assert.ok(target() > before)
  assert.deepEqual(game.access, accessibility(city, game.sim))
  assert.equal(growthBalance(city).jobs, 0)
  market.outbound = 0
  game.refreshAccess()
  assert.equal(game.access.get(8), 0)
  assert.equal(game.connections.get(8), undefined)
})

test('inbound demand serves businesses and an intercity visitor never counts as a job', () => {
  const city = corridor()
  city.zones.shift()
  const work = city.zones[0]
  const market = addMarket(city)
  road(city, market, 1, 4)
  const game = new Game(city)
  const access = () => game.access.get(work.id)!
  assert.ok(access() > 0)
  market.inbound = 0
  game.refreshAccess()
  assert.equal(access(), 0)
  market.profile = 'intercity'
  market.inbound = 2000
  game.refreshAccess()
  assert.equal(game.connections.get(work.id)![0].group, 'Visitors')
  const visitorAccess = access()
  assert.ok(visitorAccess > 0)
  work.use = 'industry'
  game.refreshAccess()
  assert.equal(access(), 0)
  work.use = 'housing'
  game.refreshAccess()
  assert.equal(access(), 0)
})

test('a market train requires its own final ride and a feasible transfer before closure', () => {
  const city = corridor()
  city.zones.pop()
  city.roads = []
  const stops = [0, 3000, 6000].map((x) => ({
    id: city.next++,
    name: String(x),
    parking: 0,
    x,
    y: 30,
  }))
  const local = service(city.next++, 'Local', 'metro', [stops[0].id, stops[1].id])
  const linked = service(city.next++, 'Regional', 'rail', [stops[1].id, stops[2].id])
  const other = service(city.next++, 'Other', 'metro', [stops[0].id, stops[2].id])
  city.transit = { stops, lines: [local, linked, other] }
  const market = addMarket(city)
  const link = {
    id: city.next++,
    kind: 'rail' as const,
    ref: linked.id,
    minutes: 8,
    stop: stops[2].id,
  }
  market.links.push(link)
  const game = new Game(city, 8 * 3600)
  const trip = game.connections.get(8)![0]
  const patterns = game.sim.transit.network.patterns
  const ride = patterns.get(local.id)!.duration[0] + patterns.get(linked.id)!.duration[0]
  const expected = 8 * 60 + ride + 0.9 * (local.headway + linked.headway) + 1.7 * 45 + 120
  assert.ok(Math.abs(trip.cost - expected) < 1e-6)
  assert.equal(trip.destination, -market.id)
  assert.equal(trip.link, link.id)
  assert.equal(trip.mode, 'Transit')
  assert.deepEqual(Game.load(JSON.parse(JSON.stringify(game.save()))).connections, game.connections)
  assert.equal(new Game(city, 2 * 3600).access.get(8), 0)
  linked.enabled = false
  assert.equal(new Game(city, 8 * 3600).access.get(8), 0)
  linked.enabled = true
  local.enabled = false
  assert.equal(new Game(city, 8 * 3600).access.get(8), 0)
})

test('air seats bound visitor reach and several local connections compete for the same customers', () => {
  const city = corridor()
  const [shop, airport] = city.zones
  shop.use = 'retail'
  airport.use = 'airport'
  const market = addMarket(city, 'intercity')
  const flight = { id: city.next++, kind: 'air' as const, ref: airport.id, minutes: 12, seats: 200 }
  market.links.push(flight)
  const game = new Game(city)
  const trip = () => game.connections.get(shop.id)![0]
  const penalty = 180 * Math.log(2000 / 200)
  assert.ok(Math.abs(trip().penalty! - penalty) < 1e-6)
  assert.equal(trip().link, flight.id)
  const before = game.access.get(shop.id)!
  flight.seats = 2000
  game.refreshAccess()
  assert.ok(game.access.get(shop.id)! > before)
  const gate = road(city, market, 4, 4)
  game.refreshAccess()
  assert.equal(trip().link, gate.id)
  assert.equal(game.connections.get(shop.id)!.length, 1)
  const panel = connectionsPanel(game, shop.id)
  assert.match(panel, /East &amp; West/)
  assert.match(panel, new RegExp('region/' + market.id))
  assert.match(panel, /4.0 min outside/)
})

test('a shorter local trip wins while the inspector retains a comparable outside cost', () => {
  const city = corridor()
  const market = addMarket(city)
  const link = road(city, market, 4, 20)
  const game = new Game(city)
  const [job] = game.connections.get(8)!
  assert.equal(job.destination, 9)
  assert.equal(job.alternative?.destination, -market.id)
  assert.equal(job.alternative?.link, link.id)
  assert.equal(job.alternative?.cost, 108 + 7.5 + 20 * 60)
  assert.equal(game.access.get(8), Math.exp(-job.cost / 1200))
  assert.match(connectionsPanel(game, 8), /Outside alternative/)
  city.zones[1].use = 'retail'
  game.refreshAccess()
  assert.equal(game.connections.get(9)![0].alternative, undefined)
})
