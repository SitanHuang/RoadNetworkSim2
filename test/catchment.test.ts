import { scenario } from '../src/city/examples.ts'
import { View } from '../src/ui/view.ts'
import { Game } from '../src/city/game.ts'
import { accessAction } from '../src/ui/catchment.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Catchment, catchmentPanel } from '../src/ui/catchment.ts'
import { corridor } from './fixture.ts'

function sample() {
  const { zones } = corridor()
  zones.push(
    { ...zones[0], id: 10, occupied: 1500, name: 'West End' },
    { ...zones[1], id: 11, occupied: 4000, name: 'Business Park' },
  )
  zones[1].name = 'Hospital & labs'
  const map = new Catchment(
    zones,
    9,
    8 * 3600,
    new Map([
      [8, { car: 1800, walk: 1900, transit: 1200 }],
      [10, {}],
      [11, { car: 100 }],
    ]),
  )
  return { map, zones }
}

test('a resident with two options within the cutoff contributes once to combined coverage', () => {
  const { map, zones } = sample()
  assert.equal(map.residents, 6500)
  assert.deepEqual(map.coverage(), { best: 5000, car: 5000, transit: 5000, walk: 0 })
  map.minutes = 15
  assert.equal(map.coverage().best, 0)
  map.minutes = 45
  zones[0].occupied = 1000
  assert.equal(map.coverage().walk, 5000)
  assert.ok(catchmentPanel(map).includes('Hospital &amp; labs'))
})

test('the map distinguishes an unavailable mode, a trip over budget and the destination', () => {
  const { map } = sample()
  map.mode = 'transit'
  assert.equal(map.band(8), 1)
  assert.equal(map.band(10), 3)
  assert.equal(map.band(9), 4)
  map.minutes = 15
  assert.equal(map.band(8), 2)
  map.mode = 'car'
  assert.equal(map.band(11), 0)
  assert.match(map.hint(8), /Car.*30.*Transit.*20/)
  assert.match(map.hint(10), /West End/)
})

test('the access snapshot shows parking cost and preserves the inspection camera', () => {
  const game = new Game(corridor(), 28800)
  const v = new View()
  Object.assign(v, {
    x: 23,
    y: 56,
    zoom: 0.9,
    width: 950,
    height: 640,
    selection: { type: 'zone', id: 9 },
  })
  accessAction(game, v, 'reach', 'open')
  const report = v.catchment!
  assert.match(catchmentPanel(report), /3.5 min.*parking/)
  assert.equal(v.pick(game, { x: 1200, y: 32 })?.type, 'zone')
  assert.equal(v.pick(game, { x: 400, y: 0 }), undefined)
  accessAction(game, v, 'reach', 'close')
  assert.deepEqual([v.x, v.y, v.zoom], [23, 56, 0.9])
})

test('an over-limit transit trip stays separate from an origin with no service', () => {
  const { map } = sample()
  map.mode = 'transit'
  map.minutes = 15
  map.origin = 8
  const text = catchmentPanel(map)
  assert.match(text, /5.0 min over/)
  assert.match(text, /Over limit · 5,000 residents/)
  assert.match(text, /No route · 1,500 residents/)
  map.mode = 'walk'
  assert.equal(map.legend[3][1], 'No walk ≤4 km')
})

test('resident shares follow each entrance and remain disjoint across modes', () => {
  const { zones } = corridor()
  const map = new Catchment(
    zones,
    9,
    28800,
    new Map([
      [
        8,
        {
          walk: 1200,
          transit: 900,
          entrances: [
            { walk: 1200, transit: 900 },
            { walk: 2400, transit: 1000 },
            { walk: 1300 },
            {},
          ],
        },
      ],
    ]),
  )
  assert.deepEqual(map.coverage(), { best: 3750, car: 0, transit: 2500, walk: 2500 })
  map.minutes = 15
  assert.deepEqual(map.coverage(), { best: 1250, car: 0, transit: 1250, walk: 0 })
  map.mode = 'transit'
  map.origin = 8
  const panel = catchmentPanel(map)
  assert.match(panel, /1 of 4 entrances/)
  assert.match(panel, /Over limit · 1,250 residents/)
  assert.match(panel, /No route · 2,500 residents/)
})

test('Beijing Stadium has a rail connection to Guanyuan and nearby homes have walking access', () => {
  const game = new Game(scenario('beijing-inner').city, 16 * 3600 + 37 * 60)
  const v = new View()
  const [origin, target] = ['北京体育馆', '官园'].map(
    (name) => game.city.zones.find((z) => z.name === name)!.id,
  )
  Object.assign(v, { width: 950, height: 640, selection: { type: 'zone', id: target } })
  accessAction(game, v, 'reach', 'open')
  const report = v.catchment!
  report.origin = origin
  report.mode = 'transit'
  assert.ok(report.coverage().walk > 0)
  const trip = report.trips.get(origin)!
  assert.equal(trip.entrances!.length, game.sim.demand.driveways.get(origin)!.length)
  assert.ok(trip.transitPlan!.accessMetres > 800)
  assert.ok(trip.transitPlan!.egressMetres > 0)
  const panel = catchmentPanel(report)
  assert.match(panel, /崇文门/)
  assert.match(panel, /Walk to first stop/)
  assert.match(panel, /Walk from last stop/)
  assert.match(panel, /min over/)
  report.minutes = 60
  assert.match(catchmentPanel(report), /1 of 5 entrances/)
  const { network } = game.sim.transit
  const plan = trip.transitPlan!
  for (const [zone, point, stop, metres] of [
    [origin, plan.accessPoint, plan.legs[0].from, plan.accessMetres],
    [target, plan.egressPoint, plan.legs.at(-1)!.to, plan.egressMetres],
  ] as const) {
    const door = game.sim.demand.driveways.get(zone)!.find((door) => {
      const p = network.foot.doorway(door)!
      return point?.x === p.x && point.y === p.y
    })
    assert.ok(door)
    const link = network.walkRoutes(zone, door).get(stop)!
    assert.ok(Math.abs(link.metres - metres) < 1e-6)
  }
})

test('a missing transit connection is explained even when the car route is usable', () => {
  const { zones } = corridor()
  for (const [gap, reason] of [
    ['from', /from the origin/],
    ['to', /of the destination/],
    ['unavailable', /Check line hours/],
    ['shorter', /direct walk/],
  ] as const) {
    const report = new Catchment(zones, 9, 28800, new Map([[8, { car: 340, transitGap: gap }]]))
    report.origin = 8
    const panel = catchmentPanel(report)
    assert.match(panel, /<b>Transit<\/b>/)
    assert.match(panel, reason)
    assert.match(panel, /min under/)
  }
})
