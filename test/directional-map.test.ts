import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { View } from '../src/ui/view.ts'
import { roadColor, roadHint } from '../src/ui/map/network.ts'
import { flows, speeds } from '../src/ui/map/drawing.ts'
import { mapWindowButtons } from '../src/ui/map/guides.ts'
import { backgroundSettings } from '../src/ui/map.ts'
import { corridor } from './fixture.ts'

function scene() {
  const game = new Game(corridor(), 0)
  const { sim } = game
  const forward = sim.traffic.get(5)!
  const back = sim.traffic.get(-5)!
  Object.assign(forward, { count: 4, speed: 0, flow: 2, queue: 4 })
  Object.assign(back, { count: 8, speed: 11, flow: 16, queue: 0 })
  const v = new View()
  v.layer = 'speed'
  v.zoom = 1
  v.byDirection = true
  const road = game.city.roads[0]
  const color = (id: number) => roadColor(game, road, v, sim.graph.edges.get(id))
  const hint = () => roadHint(game, road, v)
  recordRoadStats(game)
  return { sim, game, forward, back, road, v, color, hint }
}

test('opposing vehicles on the same section can be stopped or free flowing independently', () => {
  const { game, road, v, color, hint } = scene()
  assert.equal(color(5), speeds[0][0])
  assert.equal(color(-5), speeds[3][0])
  assert.match(hint(), /E → 2.*0% of limit.*W → 1.*99% of limit/s)
  v.layer = 'flow'
  assert.equal(color(5), flows[0][0])
  assert.equal(color(-5), flows[2][0])
  assert.match(hint(), /2 veh\/min.*16 veh\/min/s)
  const key = backgroundSettings(v)
  v.byDirection = false
  assert.notEqual(backgroundSettings(v), key)
  assert.match(hint(), /18 veh\/min/)
  assert.equal(roadColor(game, road, v), flows[2][0])
  assert.match(mapWindowButtons(v), /By direction/)
})

test('each direction has its own history, signal evidence and sample size', () => {
  const { game, sim, forward, back, v, color, hint } = scene()
  back.count = 1
  back.speed = 0
  forward.lanes[0] = Array.from(
    { length: 4 },
    () => ({ speed: 0, hold: 'signal' }) as import('../src/core/driving.ts').Car,
  )
  for (let i = 0; i < 6; i++) {
    sim.roadSamples.observe(forward)
    if (i === 0) sim.roadSamples.observe(back)
    sim.roadSamples.endSnapshot()
  }
  sim.roadSamples.greenEnd(5, 4, 2)
  sim.roadSamples.greenEnd(-5, 2, 0)
  for (let i = 0; i < 40; i++) {
    sim.roadSamples.arrival(5, false, 0.4)
    sim.roadSamples.arrival(-5, true, 0.4)
  }
  sim.roadSamples.sample()
  sim.tick = 150
  recordRoadStats(game)
  v.mapMinutes = 15
  assert.equal(color(5), speeds[0][0])
  assert.equal(color(-5), '#d8a496')
  for (const metric of ['queue', 'frequency', 'signals', 'progression'] as const) {
    v.trafficMetric = metric
    assert.notEqual(color(5), color(-5))
    assert.match(hint(), /E → 2.*W → 1/s)
  }
  v.layer = 'flow'
  assert.match(hint(), /2.0 veh\/min.*16.0 veh\/min/s)
  v.zoom = 0.1
  assert.match(hint(), /18.0 veh\/min/)
})
