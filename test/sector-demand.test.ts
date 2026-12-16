import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Game } from '../src/city/game.ts'
import { developmentReport } from '../src/city/growth-report.ts'
import { marketStudy, adjustExpectations, sectors } from '../src/economy/markets.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'

function town() {
  const city = corridor()
  const [home, work] = city.zones
  Object.assign(home, { occupied: 10000, capacity: 11000 })
  Object.assign(work, { occupied: 3000, capacity: 4200 })
  city.zones.push({
    ...work,
    id: city.next++,
    use: 'retail',
    name: 'High Street',
    occupied: 1200,
    capacity: 2000,
  })
  city.zones.push({
    ...work,
    id: city.next++,
    use: 'industry',
    name: 'Mill',
    occupied: 700,
    capacity: 800,
  })
  const game = new Game(city)
  game.measureLand()
  game.scale = 0
  return game
}

test('reachable vacancies and disconnected capacity give different advice without counting the same gap twice', () => {
  const game = town()
  // Isolate site access from competition for mobile investment.
  game.policy.economy = false
  const shop = game.city.zones[2]
  game.access.set(shop.id, 1)
  const full = marketStudy(game).rows.retail
  assert.ok(full.gap < 0)
  assert.equal(full.accessGap, 0)
  game.access.set(shop.id, 0)
  const disconnected = marketStudy(game).rows.retail
  assert.equal(disconnected.gap, full.gap)
  assert.equal(disconnected.accessGap, disconnected.expected)
  shop.capacity = 600
  shop.occupied = 400
  const scarce = marketStudy(game).rows.retail
  assert.ok(scarce.gap > 0)
  assert.equal(scarce.accessGap + scarce.gap, scarce.expected)
})

test('shoppers, supplier orders, business services and jobs support distinct uses', () => {
  const game = town()
  const before = marketStudy(game)
  game.city.zones[0].occupied += 500
  assert.ok(marketStudy(game).rows.retail.desired > before.rows.retail.desired)
  game.city.zones[0].occupied -= 500
  game.city.zones[2].occupied += 500
  const after = marketStudy(game)
  for (const use of ['office', 'industry', 'housing'] as const)
    assert.ok(after.rows[use].desired > before.rows[use].desired)
  assert.ok(after.goods.unfilled > 0)
  assert.equal(after.goods.imported, 0)
  for (const r of game.land.readings.values()) r.importAccess = 0.6
  const trade = marketStudy(game)
  assert.ok(trade.goods.imported > 0)
  assert.ok(trade.goods.imported < after.goods.unfilled)
  assert.ok(trade.rows.retail.desired > after.rows.retail.desired)
})

test('missing sectors can attract investment and the market constraint reduces excessive development', () => {
  const game = town()
  game.city.zones.pop()
  assert.ok(marketStudy(game).rows.industry.gap > 0)
  const shop = game.city.zones[2]
  shop.capacity = 50000
  const estimate = () =>
    developmentReport(game).districts.find((d) => d.zone.id === shop.id)!.plan.target
  const capped = estimate()
  assert.ok(capped <= marketStudy(game).rows.retail.expected + 1e-6)
  game.policy.localMarkets = false
  assert.ok(estimate() > capped)
  game.policy.mode = 'planned'
  game.policy.localMarkets = true
  assert.equal(estimate(), shop.capacity)
})

test('expectations lag orders, survive saves and reach the display without sampling twice', () => {
  const game = town()
  const original = marketStudy(game)
  game.expectations = adjustExpectations(original, 300)
  game.city.zones[1].occupied = 100
  const now = marketStudy(game)
  const next = adjustExpectations(now, 300)
  assert.ok(next.housing < game.expectations.housing && next.housing > now.rows.housing.desired)
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  for (let i = 0; i < 750; i++) game.step()
  const saved = Game.load(JSON.parse(JSON.stringify(game.save())))
  applyFrame(display, structuredClone(writer.write(game)))
  for (const copy of [display, saved]) {
    assert.deepEqual(copy.expectations, game.expectations)
    assert.deepEqual(copy.households, game.households)
    assert.deepEqual(copy.development.at(-1), game.development.at(-1))
    for (const key of sectors)
      assert.equal(copy.development.at(-1)!.gap![key], game.development.at(-1)!.gap![key])
  }
})

test('imports require an inbound truck route, even when a customer can drive out', () => {
  function study(inbound: boolean) {
    const city = corridor()
    city.nodes[inbound ? 0 : 3].gateway = { name: 'Gate', inbound: 200, outbound: 200, through: 0 }
    for (const road of city.roads) road.oneWay = true
    const game = new Game(city)
    game.measureLand()
    return game.land.readings.get(city.zones[1].id)!.importAccess
  }
  assert.ok(study(true)! > 0)
  assert.equal(study(false), 0)
})

test('households still order goods when there are no commercial sites', () => {
  const city = corridor()
  city.zones[1].use = 'industry'
  const game = new Game(city)
  game.measureLand()
  assert.ok(marketStudy(game).goods.local > 0)
})

test('the same regional jobs cannot be claimed once per residential block', () => {
  const game = town()
  const market = game.city.next++
  game.city.markets = [
    { id: market, name: 'Regional', profile: 'commuter', outbound: 900, inbound: 0, links: [] },
  ]
  const home = game.city.zones[0]
  game.connections.set(home.id, [
    { group: 'Work', link: 10, destination: -market, cost: 300, share: 1 },
  ])
  const once = marketStudy(game).outside
  assert.ok(once > 0 && once < 900)
  const copy = { ...home, id: game.city.next++ }
  game.city.zones.push(copy)
  game.connections.set(copy.id, [
    { group: 'Work', link: 11, destination: -market, cost: 600, share: 1 },
  ])
  assert.equal(marketStudy(game).outside, once)
})

test('a hold reserves occupied places and prevents unused space being attributed to access', () => {
  const game = town()
  const shop = game.city.zones[2]
  game.city.districts = [
    { id: game.city.next++, polygon: shop.polygon, name: 'Centre', development: 'hold' },
  ]
  const retail = marketStudy(game).rows.retail
  assert.equal(retail.held, shop.capacity - shop.occupied)
  assert.equal(retail.accessGap, 0)
  assert.equal(retail.reserved, shop.occupied)
})

test('unlinked highway jobs contribute only when reachable as a work destination', () => {
  const city = corridor()
  city.zones.pop()
  city.nodes[3].gateway = { name: 'East', inbound: 0, outbound: 300, through: 0 }
  const connected = new Game(city)
  assert.ok(marketStudy(connected).outside > 0)
  city.roads[1].closed = true
  const isolated = new Game(city)
  assert.equal(marketStudy(isolated).outside, 0)
})

test('housing near an outbound gateway can fill with commuters without local employers', () => {
  const city = corridor()
  city.zones.pop()
  city.nodes[3].gateway = { name: 'East', inbound: 0, outbound: 900, through: 0 }
  const game = new Game(city)
  const report = developmentReport(game)
  assert.ok(report.residents.target > 5000)
  assert.ok(report.residents.change > 0)
})

test('a small local factory cannot supply the output of an isolated industrial district', () => {
  const city = corridor()
  city.roads[1].closed = true
  const distant = city.zones[1]
  distant.use = 'industry'
  const corner = {
    ...distant,
    id: city.next++,
    occupied: 1,
    polygon: distant.polygon.map((p) => ({ ...p, x: p.x - 800 })),
  }
  city.zones.push(corner)
  const game = new Game(city)
  game.measureLand()
  const { goods } = marketStudy(game)
  assert.ok(goods.local > 0 && goods.local <= 1.2)
  assert.ok(goods.unfilled > 0.98 * goods.orders)
})

test('a closed project must have enough excess demand to reopen before it takes tenants', () => {
  const city = corridor()
  const office = city.zones[1]
  office.capacity = 2000
  office.occupied = 1500
  city.zones.push({ ...office, id: city.next++, capacity: 25000, occupied: 0, abandoned: true })
  const game = new Game(city)
  game.policy.economy = false
  game.measureLand()
  assert.ok(developmentReport(game).districts[1].plan.target > 1400)
  assert.equal(developmentReport(game).districts[2].plan.status, 'abandoned')
  city.zones[2].capacity = 500
  game.expectations = { housing: 6000, industry: 0, retail: 0, office: 2400 }
  assert.equal(developmentReport(game).districts[2].plan.status, 'restoring')
})

test('pausing the development clock preserves the previous forecast without recording false samples', () => {
  const game = town()
  game.expectations = { housing: 1234, industry: 300, retail: 400, office: 500 }
  game.policy.pace = 0
  for (let i = 0; i < 750; i++) game.step()
  assert.equal(game.expectations?.housing, 1234)
  assert.equal(game.development.at(-1)?.gap, undefined)
})
