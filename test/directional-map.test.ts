import assert from 'node:assert/strict'
import test from 'node:test'
import { queueReport } from '../src/ui/roads/queue-report.ts'
import { Game } from '../src/city/game.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { speedSummary } from '../src/ui/roads/speed.ts'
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
  const { game, sim, forward, back, v, color, hint, road } = scene()
  assert.match(speedSummary(game, road, 15), /No history/)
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
  const report = speedSummary(game, road, 15)
  const cells = report.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  assert.match(cells, /E → 2 0% 2 6\/6/)
  assert.match(cells, /W → 1 0% 16 0\/6/)
  assert.match(report, /24 vehicle observations/)
  assert.match(report, /1 vehicle observation ·/)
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

test('a quiet one-way road has one row and no measured speed', () => {
  const city = corridor()
  city.roads[0].oneWay = true
  const game = new Game(city, 0)
  recordRoadStats(game)
  game.sim.roadSamples.endSnapshot()
  game.sim.roadSamples.sample()
  game.sim.tick = 150
  recordRoadStats(game)
  const report = speedSummary(game, game.city.roads[0], 1440)
  assert.doesNotMatch(report, /Both directions|W → 1/)
  assert.match(report.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '), /E → 2 — 0 0\/1 0.0%/)
})

test('opposing speeds are ranked by waiting time and require observations in both directions', () => {
  const game = new Game(corridor(), 0)
  const { sim } = game
  recordRoadStats(game)
  for (const id of [5, -6, 7]) {
    const slow = sim.traffic.get(id)!
    const fast = sim.traffic.get(-id)!
    const count = id === -6 ? 5 : 2
    Object.assign(slow, { count, queue: count, speed: 0 })
    slow.lanes[0] = Array.from(
      { length: count },
      () => ({ speed: 0, hold: 'yield' }) as import('../src/core/driving.ts').Car,
    )
    Object.assign(fast, { count: 1, queue: 0, speed: 11 })
  }
  for (let i = 0; i < 6; i++) {
    for (const link of sim.traffic.values()) {
      if (link.edge.id === -7 && i > 0) continue
      sim.roadSamples.observe(link)
    }
    sim.roadSamples.endSnapshot()
  }
  sim.roadSamples.sample()
  sim.tick = 150
  recordRoadStats(game)
  const report = queueReport(game, 15).split('class="opposing-report"')[1]
  assert.ok(report)
  const table = report.split('</section>')[0]
  assert.match(table, /focus\/6.*W → 2.*0\.0%.*99\.0%.*focus\/5.*E → 2/s)
  assert.doesNotMatch(table, /focus\/7/)
})
