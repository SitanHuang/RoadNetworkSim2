import { queueRanking } from '../src/ui/roads/history.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'
import {
  firstRoadMinute,
  historicalTotals,
  historicalRoad,
  series,
  recordRoadStats,
} from '../src/ui/roads/history.ts'
import { View } from '../src/ui/view.ts'
import { drawRoads, roadHint } from '../src/ui/map/network.ts'
import { mapWindowButtons } from '../src/ui/map/guides.ts'
import { flows, overlays, speeds } from '../src/ui/map/drawing.ts'
import { historyCharts } from '../src/ui/roads/charts.ts'
import { roadDetail, setRoadStats } from '../src/ui/roads/inspection.ts'

function scene(start = 0) {
  const game = new Game(corridor(), start * 60)
  recordRoadStats(game)
  const sample = (minute: number, flow = minute, count = 1, speed = 10) => {
    game.sim.tick = minute * 150
    Object.assign(game.sim.traffic.get(6)!, { flow, count, queue: count, speed })
    recordRoadStats(game)
  }
  return { game, sample }
}

test('the last three hours retain minute samples including skipped and empty readings', () => {
  const { game, sample } = scene()
  sample(1)
  sample(2, 12, 0)
  sample(181)
  const rows = series(game, 6, 180)
  assert.equal(rows.length, 180)
  assert.equal(rows[0]?.exits, 12)
  assert.equal(rows[0]?.kmh, undefined)
  assert.equal(rows[1], undefined)
  assert.equal(rows.at(-1)?.exits, 181)
  assert.deepEqual(historicalTotals(game, 6, 180), { exits: 193, samples: 2 })
  assert.deepEqual(historicalTotals(game, 6, 15), { exits: 181, samples: 1 })
})

test('quarter hours use recorded minutes for flows and vehicle observations for speed', () => {
  const { game, sample } = scene(9)
  sample(10, 1, 3, 0)
  sample(12, 8, 1, 10)
  sample(15, 3, 0)
  sample(31, 2, 0)
  const rows = series(game, 6, 360)
  assert.equal(rows.length, 3)
  assert.equal(rows[0]?.exits, 4)
  assert.equal(rows[0]?.kmh, 9)
  assert.equal(rows[1], undefined)
  assert.equal(rows[2]?.kmh, undefined)
  assert.equal(firstRoadMinute(game, 360), 10)
  assert.deepEqual(historicalTotals(game, 6, 360), { exits: 14, samples: 4 })
})

test('daily history expires on quarter-hour boundaries without aliasing an earlier day', () => {
  const { game, sample } = scene()
  for (let t = 1; t <= 1440; t++) sample(t, 2)
  assert.equal(series(game, 6, 1440).length, 96)
  assert.equal(firstRoadMinute(game, 1440), 1)
  sample(1441, 12)
  assert.equal(firstRoadMinute(game, 1440), 16)
  assert.deepEqual(historicalTotals(game, 6, 1440), { exits: 2862, samples: 1426 })
  sample(2881, 4)
  assert.deepEqual(historicalTotals(game, 6, 1440), { exits: 4, samples: 1 })
  assert.equal(series(game, 6, 1440).filter(Boolean).length, 1)
})

test('long map periods retain posted limits, skipped samples and distinct observation weights', () => {
  const { game, sample } = scene(9)
  Object.assign(game.sim.traffic.get(-6)!, { flow: 3, count: 2, speed: 10 })
  sample(10, 6, 2, 0)
  game.edit((city) => {
    city.roads[1].speed = 80
  })
  Object.assign(game.sim.traffic.get(-6)!, { flow: 0, count: 0 })
  sample(12, 3, 2, 10)
  sample(15, 0, 0)
  sample(305, 4, 3, 20)
  const road = game.city.roads[1]
  for (const period of [360, 720, 1440]) {
    const result = historicalRoad(game, road, period)!
    assert.equal(result.count, 9)
    assert.equal(result.flow, 4)
    assert.ok(Math.abs(result.ratio - 0.6) < 1e-10)
    assert.equal(historicalRoad(game, road, period), result)
  }
  sample(306, 4, 0)
  assert.equal(historicalRoad(game, road, 1440)?.flow, 4)
  sample(366, 4, 0)
  assert.equal(historicalRoad(game, road, 360)?.count, 3)
  assert.equal(historicalRoad(game, road, 720)?.count, 9)
})

test('the daily map expires whole quarters across midnight and survives gaps longer than a day', () => {
  const { game, sample } = scene()
  const road = game.city.roads[1]
  for (const minute of [1, 15, 16, 821, 1440]) sample(minute, 10, 2, 0)
  assert.equal(historicalRoad(game, road, 1440)?.count, 10)
  sample(1441, 30, 2, 10)
  assert.deepEqual(historicalRoad(game, road, 1440), { count: 8, flow: 15, ratio: 0.225 })
  sample(1442, 5, 0)
  assert.equal(historicalRoad(game, road, 1440)?.flow, 13)
  sample(2882, 4, 1, 10)
  assert.deepEqual(historicalRoad(game, road, 1440), { count: 1, flow: 4, ratio: 0.9 })
})

test('a new direction in mid-quarter averages only minutes when it existed', () => {
  const { game, sample } = scene()
  sample(1)
  game.edit((city) => {
    city.roads[1].oneWay = true
  })
  sample(2, 8, 1, 0)
  game.edit((city) => {
    city.roads[1].oneWay = false
  })
  Object.assign(game.sim.traffic.get(-6)!, { flow: 9, count: 2, speed: 10 })
  sample(3, 3, 0)
  const result = historicalRoad(game, game.city.roads[1], 1440)!
  assert.equal(result.flow, 13)
  assert.equal(result.count, 4)
  assert.equal(result.ratio, 0.675)
})

test('historical maps weight speed by vehicles and average both directions of flow over recorded minutes', () => {
  const { game, sample } = scene()
  const road = game.city.roads[1]
  assert.equal(historicalRoad(game, road, 15), undefined)
  Object.assign(game.sim.traffic.get(-6)!, { flow: 3, count: 1, speed: 10 })
  sample(1, 12, 3, 0)
  const first = historicalRoad(game, road, 15)!
  assert.equal(first.ratio, 0.225)
  assert.equal(first.flow, 15)
  assert.equal(historicalRoad(game, road, 15), first)
  Object.assign(game.sim.traffic.get(-6)!, { flow: 0, count: 0 })
  sample(4, 5, 0)
  assert.equal(historicalRoad(game, road, 15)!.flow, 10)
  sample(16, 7, 0)
  assert.equal(historicalRoad(game, road, 15)!.flow, 6)
  assert.equal(historicalRoad(game, road, 15)!.count, 0)
  assert.equal(historicalRoad(game, road, 60)!.flow, 9)
})

test('speed is relative to the limit at sampling and changed endpoints invalidate both resolutions', () => {
  const { game, sample } = scene()
  sample(1, 15, 1, 10)
  game.edit((city) => {
    city.roads[1].speed = 80
  })
  sample(2, 5, 1, 10)
  assert.equal(historicalRoad(game, game.city.roads[1], 15)?.ratio, 0.675)
  game.edit((city) => {
    city.roads[1].a = 1
  })
  assert.equal(historicalRoad(game, game.city.roads[1], 15), undefined)
  sample(3, 1, 1, 5)
  for (const window of [15, 1440])
    assert.deepEqual(historicalTotals(game, 6, window), { exits: 1, samples: 1 })
})

test('history window controls and clock labels follow the selected period', () => {
  const { game, sample } = scene()
  sample(1)
  sample(18)
  const html = historyCharts(game, [{ id: 6, label: 'E' }], 1440)
  assert.match(html, /data-action="road-window\/1440" class="on"/)
  assert.match(html, /15 min/)
  assert.match(html, /00:15/)
  assert.match(html, /00:18/)
  assert.doesNotMatch(html, /NaN|Infinity/)
})

test('the Traffic and Volume maps use the same window when switching layers', () => {
  const { game, sample } = scene()
  const road = game.city.roads[1]
  const v = new View()
  v.zoom = 0.3
  const ctx = {
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
  } as CanvasRenderingContext2D
  function colour(layer: View['layer']) {
    v.layer = layer
    drawRoads(ctx, game, v, [road], overlays(v))
    return ctx.strokeStyle
  }
  sample(1, 40, 6, 0)
  sample(2, 0, 1, 10)
  assert.equal(colour('speed'), speeds[3][0])
  assert.equal(colour('flow'), flows[0][0])
  v.mapMinutes = 15
  assert.equal(colour('speed'), speeds[0][0])
  assert.equal(colour('flow'), flows[2][0])
})

test('map controls and road hints distinguish history, live and missing observations', () => {
  const { game, sample } = scene()
  const road = game.city.roads[1]
  const v = new View()
  assert.equal(roadHint(game, road, v), 'Main · 40 km/h')
  v.layer = 'speed'
  v.mapMinutes = 1440
  const html = mapWindowButtons(v)
  for (const n of [0, 15, 30, 60, 180, 360, 720, 1440])
    assert.ok(html.includes('data-action="map-window/' + n + '"'))
  assert.match(html, /map-window\/1440" class="on"/)
  assert.match(html, /quarter hour/)
  assert.match(roadHint(game, road, v), /24h · No readings/)
  sample(1, 5, 0)
  assert.match(roadHint(game, road, v), /No vehicles/)
  sample(203, 8, 1, 10)
  assert.match(roadHint(game, road, v), /24h · 90% of limit/)
  v.layer = 'flow'
  assert.match(roadHint(game, road, v), /24h · 6.5 veh\/min/)
  v.mapMinutes = 0
  assert.match(roadHint(game, road, v), /Live · 8 veh\/min/)
})

test('the road inspector shares the selected period between History and Modes', () => {
  const { game, sample } = scene()
  sample(1, 12)
  const road = game.city.roads[1]
  const v = new View()
  v.selection = { type: 'road', id: road.id }
  v.roadMinutes = 720
  for (const name of ['history', 'modes']) {
    setRoadStats(v, name)
    const html = roadDetail(game, road, v)
    assert.match(html, new RegExp('data-action="roadstats/' + name + '" class="on"'))
    assert.match(html, /data-action="road-window\/720" class="on"/)
  }
})

test('rolling map values survive ring wrap, skipped samples and period changes', () => {
  const { game, sample } = scene(1400)
  const road = game.city.roads[1]
  const values = new Map<number, number>()
  for (let i = 1401; i <= 1811; i++) {
    if (i % 113 === 0) continue
    const n = i % 13
    values.set(i, n)
    sample(i, n, n, n)
    const duration = i < 1620 ? 180 : i < 1700 ? 15 : 60
    const subset = [...values].filter(([minute]) => minute > i - duration).map(([, value]) => value)
    const count = subset.reduce((sum, n) => sum + n, 0)
    const expected = subset.reduce((sum, n) => sum + (n * n * 3.6) / 40, 0) / count
    const actual = historicalRoad(game, road, duration)!
    assert.equal(actual.count, count)
    assert.equal(actual.flow, count / subset.length)
    assert.ok(Math.abs(actual.ratio - expected) < 1e-9)
  }
})

test('rolling quarter maps agree with minute observations after days of skipped readings and speed changes', () => {
  const { game, sample } = scene(488)
  const road = game.city.roads[1]
  const values: { minute: number; n: number; relative: number }[] = []
  for (let minute = 489; minute < 3600; minute++) {
    if (minute % 53 < 19) continue
    const n = minute % 8
    road.speed = minute % 47 < 27 ? 30 : 60
    values.push({ minute, n, relative: (n * n * 3.6) / road.speed })
    sample(minute, n, n, n)
    const duration = minute < 1200 ? 360 : minute < 1800 ? 720 : 1440
    const cutoff = Math.ceil((minute - duration) / 15) * 15
    const subset = values.filter((row) => row.minute > cutoff)
    const count = subset.reduce((sum, row) => sum + row.n, 0)
    const ratio = count ? subset.reduce((sum, row) => sum + row.relative, 0) / count : 0
    const actual = historicalRoad(game, road, duration)!
    assert.equal(actual.count, count)
    assert.equal(actual.flow, count / subset.length)
    assert.ok(Math.abs(actual.ratio - ratio) < 1e-9)
  }
})

test('the queue map follows the busier direction and includes quiet minutes in its estimate', () => {
  const { game, sample } = scene()
  const road = game.city.roads[1]
  const v = new View()
  v.layer = 'speed'
  v.trafficMetric = 'queue'
  assert.match(mapWindowButtons(v), /traffic-metric\/queue/)
  sample(1, 0, 1, 0)
  assert.match(roadHint(game, road, v), /1 queued.*1\.8% of storage/)
  Object.assign(game.sim.traffic.get(-6)!, { queue: 30, count: 30, speed: 0 })
  sample(2, 0, 10, 0)
  assert.match(roadHint(game, road, v), /30 queued.*52\.5% of storage/)
  Object.assign(game.sim.traffic.get(-6)!, { queue: 0, count: 0 })
  sample(3, 0, 0)
  for (const minutes of [15, 180, 360, 1440]) {
    v.mapMinutes = minutes
    assert.match(roadHint(game, road, v), /10.0 queued.*17\.5% of storage/)
  }
})

test('a stopped car on a long street is shown as a light speed sample, not a full queue', () => {
  const { game, sample } = scene()
  const road = game.city.roads[1]
  const v = new View()
  v.layer = 'speed'
  v.zoom = 0.3
  const ctx = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} } as CanvasRenderingContext2D
  sample(1, 0, 1, 0)
  drawRoads(ctx, game, v, [road], overlays(v))
  assert.notEqual(ctx.strokeStyle, speeds[0][0])
  assert.match(roadHint(game, road, v), /0% of limit.*1 vehicle/)
  assert.match(roadHint(game, road, v), /1 queued.*1\.8% of storage/)
  sample(2, 0, 10, 0)
  drawRoads(ctx, game, v, [road], overlays(v))
  assert.equal(ctx.strokeStyle, speeds[0][0])
})

test('queue rankings accumulate vehicle-minutes by direction across sparse and grouped readings', () => {
  const { game, sample } = scene()
  for (const minute of [1, 2, 4, 16]) {
    const queue = minute === 1 ? 6 : 0
    Object.assign(game.sim.traffic.get(-6)!, { count: queue, queue, flow: 2 })
    sample(minute, 1, 2)
  }
  const ranking = queueRanking(game, 1440)
  assert.deepEqual(
    ranking.map((r) => r.edge.id),
    [6, -6],
  )
  assert.equal(ranking[0].queue, 8)
  assert.equal(ranking[0].samples, 4)
  assert.equal(ranking[1].exits, 8)
  assert.deepEqual(
    queueRanking(game, 15).map((r) => r.edge.id),
    [6],
  )
  sample(17, 1, 12)
  assert.equal(queueRanking(game, 15)[0].queue, 16)
})
