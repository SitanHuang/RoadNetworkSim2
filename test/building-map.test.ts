import test from 'node:test'
import assert from 'node:assert/strict'
import { View } from '../src/ui/view.ts'
import { visibleRoads } from '../src/ui/map/network.ts'
import { corridor } from './fixture.ts'
import { buildingProfile, lotOccupied, projectLabel } from '../src/ui/map/buildings.ts'

const hectare = {
  id: 1,
  name: 'Front street',
  use: 'housing' as const,
  capacity: 30,
  occupied: 18,
  polygon: [
    { x: 0, y: 0 },
    { x: 0, y: 100 },
    { x: 100, y: 100 },
    { x: 100, y: 0 },
  ],
}

test('roof mass represents built capacity per hectare, independent of the proposed density', () => {
  const low = buildingProfile(hectare)
  const medium = buildingProfile({ ...hectare, capacity: 90 })
  const high = buildingProfile({ ...hectare, capacity: 240 })
  assert.ok(low.scale < medium.scale && medium.scale < high.scale)
  assert.deepEqual(low, buildingProfile({ ...hectare, density: 'high' }))
  assert.equal(
    high.scale,
    buildingProfile({
      ...hectare,
      capacity: 960,
      polygon: hectare.polygon.map(({ x, y }) => ({ x: x * 2, y: y * 2 })),
    }).scale,
  )
})

test('adding floor space leaves existing footprints occupied at the instant a building expands', () => {
  const before = buildingProfile(hectare)
  const after = buildingProfile({ ...hectare, capacity: 36, floorRatio: 1.2 })
  assert.equal(before.scale, after.scale)
  assert.ok(after.height > before.height)
  assert.equal(after.fill, 0.5)
  for (const rank of [0, 0.2, 0.55, 0.8])
    assert.equal(lotOccupied(before, rank), lotOccupied(after, rank))
  assert.equal(lotOccupied(buildingProfile({ ...hectare, occupied: 0 }), 0), false)
})

test('a closed site keeps its vacancy marks throughout a restoration phase', () => {
  const site = buildingProfile({ ...hectare, occupied: 0, abandoned: true, construction: 43200 })
  assert.equal(site.abandoned, true)
  assert.equal(site.progress, 0.5)
  assert.equal(projectLabel(site), 'Restoration 50%')
  assert.equal(lotOccupied(site, 0.1), false)
})

test('large networks clip roads against the padded rectangular canvas in construction order', () => {
  const city = corridor()
  const edge = city.roads[0]
  city.roads = Array.from({ length: 600 }, (_, i) => ({
    ...edge,
    id: i + 1,
    points: [
      { x: -5000, y: i * 100 },
      { x: 5000, y: i * 100 },
    ],
  }))
  const v = new View()
  v.width = 1440
  v.height = 500
  v.zoom = 1
  assert.deepEqual(
    visibleRoads(city, v).map((r) => r.id),
    [1, 2, 3, 4, 5],
  )
  v.y = 200
  assert.deepEqual(
    visibleRoads(city, v).map((r) => r.id),
    [1, 2, 3, 4, 5, 6, 7],
  )
})
