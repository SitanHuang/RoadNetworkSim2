import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { corridor } from './fixture.ts'
import { View } from '../src/ui/view.ts'
import { timelineColor, timelineHint } from '../src/ui/map/timeline.ts'
import { flows } from '../src/ui/map/drawing.ts'
import {
  approachQuarter,
  rankedSections,
  roadQuarter,
  trafficDay,
  peakQuarter,
  constrainPeriod,
} from '../src/ui/roads/timeline.ts'
import { timelinePanel } from '../src/ui/roads/timeline-panel.ts'

function scene(start = 0) {
  const game = new Game(corridor(), start * 60)
  recordRoadStats(game)
  function sample(minute: number, queue = 0, exits = 0) {
    game.sim.tick = minute * 150
    Object.assign(game.sim.traffic.get(6)!, { flow: exits, queue, count: queue })
    recordRoadStats(game)
  }
  return { game, sample }
}

test('city and road profiles keep empty minutes, intervals without readings and partial quarters distinct', () => {
  const { game, sample } = scene(12)
  assert.equal(trafficDay(game).length, 0)
  Object.assign(game.sim.traffic.get(-6)!, { flow: 1, queue: 2, count: 2 })
  sample(13, 4, 7)
  Object.assign(game.sim.traffic.get(-6)!, { flow: 0, queue: 0, count: 0 })
  sample(15)
  Object.assign(game.sim.traffic.get(5)!, { flow: 20, queue: 6, count: 6 })
  sample(31, 1, 3)
  const all = trafficDay(game)
  assert.deepEqual(
    all.map((p) => p?.queue),
    [3, undefined, 7],
  )
  assert.deepEqual(
    all.map((p) => p?.flow),
    [4, undefined, 23],
  )
  assert.equal(trafficDay(game), all)
  assert.equal(peakQuarter(all, 'speed'), 2)
  const road = trafficDay(game, 6)
  assert.equal(peakQuarter(road, 'speed'), 0)
  assert.deepEqual(
    road.map((p) => p?.flow),
    [4, undefined, 3],
  )
  assert.equal(road[0]?.samples, 2)
  assert.equal(road[0]?.start, 12)
  assert.equal(road[0]?.end, 15)
  assert.equal(road[2]?.end, 31)
  assert.deepEqual(roadQuarter(game, 6, 0), road[0])
  assert.equal(roadQuarter(game, 6, 1), undefined)
  assert.equal(roadQuarter(game, 6, 3), undefined)
})

test('a new section has no readings before it opened and its first mean only includes its own minutes', () => {
  const { game, sample } = scene()
  sample(15, 4, 1)
  sample(17, 3, 3)
  const before = trafficDay(game)
  game.edit((city) => {
    const road = city.roads[1]
    road.a = 1
    road.points = [city.nodes[0], city.nodes[2]]
  })
  assert.notEqual(before, trafficDay(game))
  assert.equal(roadQuarter(game, 6, 0), undefined)
  sample(18, 10, 12)
  const road = roadQuarter(game, 6, 1)!
  assert.equal(road.samples, 1)
  assert.equal(road.queue, 10)
  assert.equal(road.flow, 12)
  assert.equal(road.start, 17)
  assert.equal(trafficDay(game)[1]?.queue, 5)
})

test('old days expire by absolute quarter even when their slot is reused across midnight', () => {
  const { game, sample } = scene()
  sample(1, 22, 5)
  sample(1440, 4, 10)
  sample(1441, 2, 16)
  assert.equal(roadQuarter(game, 6, 0), undefined)
  const day = trafficDay(game)
  assert.equal(day.length, 2)
  assert.equal(peakQuarter(day, 'flow'), 96)
  assert.equal(peakQuarter(day, 'speed'), 95)
  assert.equal(day[1]?.queue, 2)
})

test('the map and rankings show the same interval and separate speed from queue size', () => {
  const { game, sample } = scene()
  const v = new View()
  v.timeline = 0
  v.layer = 'speed'
  Object.assign(game.sim.traffic.get(5)!, { queue: 2, count: 2, flow: 18 })
  Object.assign(game.sim.traffic.get(-6)!, { queue: 4, count: 4, flow: 6 })
  sample(1, 5, 2)
  sample(20, 0, 40)
  assert.equal(rankedSections(game, 0, v.layer)[0].road.id, 6)
  assert.equal(approachQuarter(game, 6, 0)?.queue, 5)
  assert.equal(approachQuarter(game, -6, 0)?.queue, 4)
  assert.match(timelineHint(game, game.city.roads[1], v), /9.0 mean queued/)
  v.layer = 'flow'
  assert.equal(rankedSections(game, 0, v.layer)[0].road.id, 5)
  assert.equal(timelineColor(game, game.city.roads[1], v), flows[1][0])
  assert.equal(rankedSections(game, 1, v.layer)[0].road.id, 6)
  v.tool = 'inspect'
  assert.equal(v.pick(game, { x: 400, y: 0 })?.type, 'road')
  v.timeline = undefined
  assert.equal(v.pick(game, { x: 400, y: 0 })?.type, 'node')
})

test('an expired selection advances to the oldest available quarter and a gap retains its clock label', () => {
  const { game, sample } = scene()
  const view = new View()
  view.layer = 'speed'
  sample(1, 2)
  sample(16, 2)
  sample(1441, 3)
  assert.equal(constrainPeriod(game, 0), 1)
  assert.match(timelinePanel(game, view, 2), /Day 1 · 00:30–00:45 · No readings/)
  assert.match(timelinePanel(game, view, 96), /Day 2 · 00:00–00:01/)
})

test('a closed road remains identifiable without assigning current traffic to its former geometry', () => {
  const { game, sample } = scene()
  const view = new View()
  sample(1, 3)
  view.selection = { type: 'road', id: 6 }
  game.edit((city) => {
    city.roads[1].closed = true
  })
  const report = timelinePanel(game, view, 0)
  assert.match(report, /Main · 6/)
  assert.match(report, /Closed · No retained readings/)
  assert.equal(rankedSections(game, 0, 'speed').length, 0)
})
