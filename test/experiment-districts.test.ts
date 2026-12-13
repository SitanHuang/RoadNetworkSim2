import test from 'node:test'
import { compare } from '../src/experiment/compare.ts'
import { corridor } from './fixture.ts'
import assert from 'node:assert/strict'
import { emptyCity, type Zone } from '../src/core/model.ts'
import { report } from '../src/experiment/outcomes.ts'
import { districtImpacts, type Metrics } from '../src/experiment/districts.ts'
import { districtResults } from '../src/experiment/district-results.ts'

function square(x: number, size = 10) {
  return [
    { x, y: 0 },
    { x: x + size, y: 0 },
    { x: x + size, y: size },
    { x, y: size },
  ]
}
function zone(id: number, x: number, occupied: number, use: Zone['use'] = 'housing'): Zone {
  return { id, name: 'Zone ' + id, polygon: square(x), use, capacity: 120, occupied }
}

function metrics(jobs: number, potential = 0): Metrics {
  return {
    jobs30: jobs,
    carFreeJobs: jobs / 2,
    jobs,
    workers45: jobs * 3,
    noise: jobs / 1000,
    carDependence: 0.25,
    severance: 0.1,
    value: 80 + jobs / 100,
    pressure: jobs / 1000,
    potential,
  }
}

test('both plans use district boundaries drawn after pinning and the same reference residents', () => {
  const a = emptyCity()
  a.zones = [zone(1, 0, 90), zone(2, 20, 10), zone(3, 30, 50, 'office'), zone(4, 80, 10)]
  const b = structuredClone(a)
  b.districts = [{ id: 7, name: 'Bay & Port', polygon: square(0, 60) }]
  b.zones[0].occupied = 5
  b.zones[1].occupied = 95
  const origins = report(
    a,
    [
      { source: 1, before: 30, after: 45 },
      { source: 2, before: 50, after: null },
      { source: -4, before: 30, after: 30 },
    ],
    5,
  ).origins
  const before = new Map([
    [1, metrics(100, 20)],
    [2, metrics(200)],
    [3, metrics(180, 4)],
    [4, metrics(25)],
  ])
  const after = new Map([
    [1, metrics(120)],
    [2, metrics(220, 5)],
    [3, metrics(180, 3)],
    [4, metrics(25)],
  ])
  const [city, bay, other] = districtImpacts(a, b, before, after, origins)
  assert.equal(city.trips, 3)
  assert.equal(bay.trips, 2)
  assert.equal(bay.after.unserved, 1)
  assert.equal(bay.after.capped, (45 + 300) / 2)
  assert.equal(bay.matchedResidents, 100)
  assert.equal(bay.before.jobs30, 110)
  assert.equal(bay.before.landValue, 81.6)
  assert.equal(bay.before.pressure, 0.16)
  assert.equal(bay.before.value, 81.1)
  assert.equal(bay.after.jobs30, 130)
  assert.equal(bay.after.workers45, 540)
  assert.equal(bay.after.noise, 0.13)
  assert.equal(bay.after.extraResidents, 5)
  assert.equal(bay.before.extraJobs, 4)
  assert.equal(other.matchedResidents, 10)
  assert.equal(other.after.workers45, null)
  assert.equal(other.before.capped, null)
  const html = districtResults([city, bay, other], 7)
  assert.match(html, /Bay &amp; Port/)
  assert.doesNotMatch(html, /NaN|undefined/)
})

test('split parts inherit the reference location and share its weight, with new stock counted separately', () => {
  const a = emptyCity()
  a.zones = [zone(1, 0, 100), zone(2, 10, 20), zone(3, 30, 50, 'office')]
  const b = emptyCity()
  b.districts = [{ id: 9, name: 'North', polygon: square(0, 60) }]
  b.zones = [
    zone(1, 0, 50),
    { ...zone(5, 20, 25), splitFrom: 1 },
    { ...zone(6, 80, 25), splitFrom: 5 },
    zone(7, 10, 30),
    zone(3, 30, 40),
  ]
  const before = new Map([
    [1, metrics(100)],
    [2, metrics(200, 10)],
    [3, metrics(300, 8)],
  ])
  const after = new Map([
    [1, metrics(100)],
    [5, metrics(200)],
    [6, metrics(400, 2)],
    [7, metrics(250, 7)],
    [3, metrics(800, 5)],
  ])
  const [city, north] = districtImpacts(a, b, before, after, [])
  assert.equal(city.matchedResidents, 100)
  assert.equal(north.before.jobs30, 100)
  assert.equal(north.after.jobs30, 200)
  assert.equal(north.after.residents, 170)
  assert.equal(north.before.residents, 120)
  assert.equal(north.after.extraResidents, 14)
  assert.equal(north.matchedJobs, 0)
  assert.equal(north.before.extraJobs, 8)
  assert.equal(north.after.workers45, null)
  assert.equal(north.after.extraJobs, 0)
})

test('all-mode land access uses each network even when no requests were made', () => {
  const before = corridor()
  const after = structuredClone(before)
  after.roads[1].closed = true
  const trial = { before, after, start: 28800, minutes: 1, warmup: 0, scale: 0, seed: 37 }
  const result = compare(trial)
  assert.equal(result.trips, 0)
  const city = result.districts![0]
  assert.equal(city.before.jobs30, 5000)
  assert.equal(city.after.jobs30, 0)
  assert.equal(city.before.workers45, 2750)
  assert.equal(city.after.workers45, 0)
  assert.equal(compare({ ...trial, multimodal: false }).districts, undefined)
})

test('a fractional resident count does not alter the access delta for an unchanged layout', () => {
  const city = emptyCity()
  city.zones = [zone(1, 0, 2.005)]
  const readings = new Map([[1, metrics(250)]])
  const [impact] = districtImpacts(city, city, readings, readings, [])
  assert.deepEqual(impact.before, impact.after)
  impact.after.workers45 = 100
  impact.before.workers45 = 100.1
  assert.doesNotMatch(districtResults([impact]), />-0</)
})
