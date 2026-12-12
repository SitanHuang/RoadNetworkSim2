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
