import test from 'node:test'
import assert from 'node:assert/strict'
import { View } from '../src/ui/view.ts'
import { backgroundSettings } from '../src/ui/map.ts'
import { softwareRenderer } from '../src/ui/vehicles.ts'

test('software WebGL compositors use the individual Canvas vehicle renderer', () => {
  assert.equal(softwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))'), true)
  assert.equal(softwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)'), true)
  assert.equal(softwareRenderer('ANGLE (Intel, Intel(R) UHD Graphics)'), false)
  assert.equal(softwareRenderer('WebKit WebGL'), false)
})

test('panning can reuse a background until its layer, tool, detail or selection changes', () => {
  const v = new View()
  v.follow = true
  v.zoom = 0.4
  const settings = backgroundSettings(v)
  v.x += 10
  v.y -= 20
  v.zoom = 0.42
  assert.equal(backgroundSettings(v), settings)
  v.layer = 'flow'
  assert.notEqual(backgroundSettings(v), settings)
  const liveVolume = backgroundSettings(v)
  v.mapMinutes = 15
  assert.notEqual(backgroundSettings(v), liveVolume)
  v.mapMinutes = 0
  v.layer = 'network'
  v.tool = 'transit'
  const transit = backgroundSettings(v)
  assert.notEqual(transit, settings)
  v.muteRoads = false
  assert.notEqual(backgroundSettings(v), transit)
  v.tool = 'inspect'
  v.muteRoads = true
  v.zoom = 0.1
  assert.notEqual(backgroundSettings(v), settings)
  v.zoom = 0.4
  v.selection = { type: 'car', id: 4 }
  assert.notEqual(backgroundSettings(v), settings)
  assert.notEqual(backgroundSettings(v, '4/90/6'), backgroundSettings(v, '4/90/5'))
})
