import test from 'node:test'
import assert from 'node:assert/strict'
import { View } from '../src/ui/view.ts'
import { overlays } from '../src/ui/map/drawing.ts'
import { sampleVehicle } from '../src/ui/map/movement.ts'

test('a stable sample of moving vehicles remains visible on main roads as the map zooms in', () => {
  let highways = 0,
    avenues = 0
  for (let id = 1; id <= 10000; id++) {
    const rank = sampleVehicle(id, 'highway', 0.05)
    if (rank) {
      highways++
      assert.ok(sampleVehicle(id, 'highway', 0.14))
      assert.ok(sampleVehicle(id, 'ramp', 0.05))
    }
    if (sampleVehicle(id, 'avenue', 0.05)) avenues++
    assert.equal(sampleVehicle(id, 'street', 0.05), false)
  }
  assert.ok(highways > 500 && highways < 1500)
  assert.ok(avenues > 50 && avenues < highways / 2)
})

test('sampled traffic is confined to the automatic network overview', () => {
  const v = new View()
  v.zoom = 0.05
  assert.ok(overlays(v).movement)
  v.detail = 'roads'
  assert.ok(overlays(v).aggregate && !overlays(v).movement)
  v.detail = 'auto'
  v.tool = 'transit'
  v.muteRoads = true
  assert.ok(!overlays(v).movement)
  v.tool = 'inspect'
  v.layer = 'speed'
  assert.ok(!overlays(v).movement)
  v.layer = 'network'
  v.zoom = 0.21
  assert.ok(!overlays(v).movement)
})
