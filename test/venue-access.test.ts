import assert from 'node:assert/strict'
import test from 'node:test'
import { service } from '../src/transit/model.ts'
import { Graph } from '../src/core/routes.ts'
import { addRoad } from '../src/core/network.ts'
import { VenueAccess } from '../src/events/access.ts'
import { corridor } from './fixture.ts'

test('a venue can draw transit supply beyond the rail reference band but one line counts only once', () => {
  const city = corridor()
  city.roads = []
  const site = city.zones[1]
  site.use = 'stadium'
  const line = service(14, 'Express', 'metro', [12, 13])
  const gate = { id: 13, name: 'Lower', x: 1200, y: 50, parking: 0 }
  city.transit = { stops: [{ ...gate, id: 12, name: 'Upper' }, gate], lines: [line] }
  const supply = (x: number) => {
    for (const stop of city.transit!.stops) stop.x = x
    return new VenueAccess(city, new Graph(city)).supply(site, 12 * 3600).transit
  }
  const close = supply(1200)
  assert.ok(close <= ((line.capacity * 3600) / line.headway) * 0.55)
  const far = supply(2700)
  assert.ok(far > 0 && far < close)
  assert.equal(supply(3800), 0)
})

test('an expressway between the platform and the venue requires a walking connection', () => {
  const city = corridor()
  city.roads = []
  const site = city.zones[1]
  site.use = 'stadium'
  addRoad(
    city,
    [
      { x: 1300, y: -1500 },
      { x: 1300, y: 1500 },
    ],
    'highway',
  )
  const line = service(14, 'East Line', 'metro', [12, 13])
  city.transit = {
    lines: [line],
    stops: [
      { id: 12, x: 1400, y: 30, name: 'East Gate', parking: 0 },
      { id: 13, x: 4000, y: 30, name: 'End', parking: 0 },
    ],
  }
  const supply = () => new VenueAccess(city, new Graph(city)).supply(site, 12 * 3600).transit
  assert.equal(supply(), 0)
  city.walk = {
    enabled: true,
    paths: [
      {
        id: city.next++,
        bridge: true,
        points: [
          { x: 1220, y: 30 },
          { x: 1390, y: 30 },
        ],
        name: 'Gate bridge',
      },
    ],
  }
  assert.ok(supply() > 0)
})
