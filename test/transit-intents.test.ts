import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import type { Car } from '../src/core/driving.ts'
import { corridor } from './fixture.ts'
import { View } from '../src/ui/view.ts'
import { service } from '../src/transit/model.ts'
import { transitAction, transitChange, transitClick, transitPanel } from '../src/transit/ui.ts'
import { transitStats } from '../src/transit/stats.ts'
import { transitInspect, transitItinerary } from '../src/transit/inspect.ts'
import { platform, trainCars } from '../src/transit/rail.ts'
import { editing, snapStop } from '../src/transit/editor.ts'

const rng = { state: 1, draw: () => 0 }

function flight() {
  const city = corridor()
  const stops = [1200, 4800, 9000].map((x, i) => ({
    x,
    y: 0,
    name: ['Quarry', 'Central', 'Airport'][i],
    id: city.next++,
    parking: i === 0 ? 50 : 0,
  }))
  const metro = service(city.next++, 'Red', 'metro', [stops[0].id, stops[1].id])
  const rail = service(city.next++, 'Air Train', 'rail', [stops[1].id, stops[2].id])
  city.transit = { stops, lines: [metro, rail] }
  const z = city.zones[1]
  z.name = 'Terminal'
  z.polygon.forEach((p) => (p.x += 7800))
  const game = new Game(city, metro.first - 180)
  const trip = {
    source: -1,
    origin: 1,
    destination: z.id,
    target: 4,
    start: game.sim.time,
    purpose: 'Flight',
  }
  return { game, trip, stops, metro }
}

test('roadside stations follow the curb, expose a walk entrance and support manual rotation', () => {
  const game = new Game(corridor()),
    v = new View()
  v.tool = 'transit'
  transitAction(game, v, 'tx/tab/stops')
  transitAction(game, v, 'tx/place/rail')
  transitClick(game, v, { x: 160, y: 25 })
  const [s] = game.city.transit!.stops
  assert.equal(s.platform, 'rail')
  assert.equal(s.angle, 0)
  assert.equal(s.entrance!.x, 160)
  assert.ok(s.entrance!.y > 0 && s.entrance!.y < s.y)
  assert.ok(platform(s).length >= 120)
  transitChange(game, v, 'tx/angle', 35)
  assert.equal(game.city.transit!.stops[0].angle, 35)
  transitAction(game, v, 'tx/tab/stops')
  v.zoom = 1
  const northEnd = { x: s.x + 50, y: s.y + 35 }
  assert.equal(snapStop(game, v, northEnd)?.existing?.id, s.id)
  assert.ok(transitInspect(game, v, northEnd))
  assert.equal(editing(game).stop, s.id)
})

test('the driver itinerary continues past the car leg, then the same group appears aboard a train', () => {
  const { game, trip, stops, metro } = flight()
  const v = new View()
  const system = game.sim.transit
  const road = system.assign([trip, trip, trip], rng)
  assert.equal(road.length, 3)
  const details = transitItinerary(game, road[0] as Car)
  for (const text of ['Terminal', 'Red', 'Air Train', 'Central', 'Airport'])
    assert.ok(details.includes(text))
  for (const car of road) system.finish(car, trip.start + 60, true)
  system.step(metro.first - 1, [])
  const waiting = system.frame().platforms[stops[0].id]
  assert.equal(waiting.destinations[trip.destination], 3)
  system.step(metro.first, [])
  game.sim.tick = (metro.first + 40) / 0.4
  const run = system.frame().runs.find((r) => r.load === 3)!
  assert.equal(run.intent.destinations[trip.destination], 3)
  assert.equal(run.intent.alight[stops[1].id], 3)
  assert.equal(run.intent.transfer, 3)
  const p = system.network.patterns.get(metro.id)!
  const cars = trainCars(p, run, game.sim.time)
  assert.ok(cars.length >= 4)
  assert.ok(cars[0].point.x > cars[1].point.x)
  assert.ok(transitInspect(game, v, cars[1].point))
  assert.equal(v.tool, 'transit')
  assert.equal(editing(game).run, run.id)
  assert.match(transitPanel(game, v), /Terminal/)
  assert.match(transitPanel(game, v), /Central/)
  transitAction(game, v, 'tx/destination/' + trip.destination)
  assert.match(transitPanel(game, v), /Air Train/)
})

test('origins survive parking, line changes and a transfer platform without mixing in people walking to it', () => {
  const { game, trip, stops, metro } = flight()
  const system = game.sim.transit
  game.city.nodes[0].gateway = { name: 'West gate', inbound: 1, outbound: 0, through: 0 }
  const v = new View()
  v.tool = 'transit'
  const control = (action: string) => {
    transitAction(game, v, 'tx/' + action)
    return transitPanel(game, v)
  }
  const cars = system.assign([trip, trip], rng)
  for (const car of cars) system.finish(car, trip.start + 60, true)
  const advance = (time: number) => {
    game.sim.tick = time / 0.4
    system.step(time, [])
  }
  advance(metro.first - 1)
  const first = system.frame().platforms[stops[0].id]
  assert.equal(first.origins[trip.source], 2)
  assert.equal(first.board[stops[0].id], 2)
  control('stop/' + stops[0].id)
  const queue = control('group/origins')
  assert.match(queue, /tx\/origin\/-1/)
  assert.match(queue, /West gate/)
  assert.doesNotMatch(queue, /tx\/destination\//)
  advance(metro.first)
  const metroRun = system.frame().runs.find((r) => r.load)!
  assert.equal(metroRun.intent.origins[trip.source], 2)
  assert.equal(metroRun.intent.alight[stops[1].id], 2)
  const time = Math.ceil(metroRun.until)
  advance(time)
  assert.equal(system.frame().queues[stops[1].id], 0)
  assert.deepEqual(system.frame().platforms[stops[1].id].origins, {})
  advance(time + 46)
  const transfer = system.frame().platforms[stops[1].id]
  assert.equal(transfer.origins[trip.source], 2)
  assert.equal(transfer.previousLines[metro.id], 2)
  assert.equal(transfer.board[stops[1].id], 2)
  assert.match(control('stop/' + stops[1].id), /West gate/)
  const rail = game.city.transit!.lines[1]
  advance(rail.first + rail.headway)
  const train = system.frame().runs.find((r) => r.line === rail.id && r.load)!
  const aboard = control('run/' + train.id)
  assert.match(aboard, /Boarding stops/)
  assert.match(aboard, /West gate/)
  assert.match(aboard, /Central/)
  const journey = control('origin/-1')
  assert.match(journey.replace(/<[^>]*>/g, ''), /West gate → Terminal/)
  assert.match(journey, /node-id\/1/)
  assert.ok(journey.includes('zone-id/' + trip.destination))
  assert.match(journey, /Drive and park/)
  assert.match(journey, /Air Train/)
  assert.match(journey, /tx\/passenger\/1/)
  const destinations = control('group/destinations')
  assert.match(destinations, /Final destinations/)
  assert.match(destinations, /Alighting stops/)
  assert.doesNotMatch(destinations, /Example journey/)
  control('line/' + rail.id)
  control('section/riders')
  const line = control('group/origins')
  assert.match(line, /Previous line/)
  assert.match(line, /Red/)
  assert.match(line, /West gate/)
  control('origin/-1')
  const passenger = control('passenger/1')
  assert.match(passenger, /On board/)
  assert.match(passenger.replace(/<[^>]*>/g, ''), /West gate → Terminal/)
  advance(Math.ceil(train.until))
  assert.match(transitPanel(game, v), /Final walk/)
  advance(Math.ceil(train.until) + 300)
  assert.match(transitPanel(game, v), /Arrived/)
})

test('a selected origin maps the original drive, with a distinct label for the boarding stop', async () => {
  const { drawIntent } = await import('../src/transit/overlay.ts')
  const { game, trip, metro, stops } = flight()
  const v = new View()
  v.tool = 'transit'
  v.zoom = 0.5
  v.width = 12000
  v.height = 3000
  const system = game.sim.transit
  const [car] = system.assign([trip], rng)
  system.state.driving[car.parkRide!].driven = [5, 6, 7]
  system.finish(car, trip.start + 60, true)
  system.step(metro.first - 1, [])
  const intent = system.frame().platforms[stops[0].id]
  const labels: string[] = [],
    paths: number[] = []
  const ctx = new Proxy(
    {
      fillText(text: string) {
        labels.push(text)
      },
      moveTo(x: number) {
        paths.push(x)
      },
      measureText(text: string) {
        return { width: (text.length * 7) / v.zoom }
      },
    },
    {
      get(target, key) {
        return Reflect.get(target, key) ?? (() => {})
      },
    },
  ) as unknown as CanvasRenderingContext2D
  drawIntent(ctx, game, v, intent, trip.source, 'origins')
  assert.ok(paths.includes(400))
  assert.ok(labels.some((s) => s.startsWith('A ')))
  assert.ok(labels.includes('+1'))
  labels.length = 0
  drawIntent(ctx, game, v, intent, 99, 'destinations')
  assert.ok(labels.some((s) => s.startsWith('B ')))
  assert.ok(labels.includes('−1'))
})

test('the services table identifies clock rates, current waits and accumulated boardings', () => {
  const { game, metro } = flight()
  const v = new View()
  v.tool = 'transit'
  const frame = game.sim.transit.frame()
  frame.counts[metro.id].boarded = 1278
  frame.waiting[metro.id] = 4
  const html = transitPanel(game, v)
  assert.match(html, /Headway/)
  assert.match(html, /Waiting now/)
  assert.match(html, /Aboard/)
  assert.doesNotMatch(html, /1,278/)
  transitAction(game, v, 'tx/period/60')
  const partial = transitPanel(game, v)
  assert.match(partial, /Boardings/)
  assert.match(partial, /Denied/)
  assert.match(partial, /Mean wait/)
  assert.match(partial, /no history/i)
  frame.activity[metro.id][60] = { seconds: 1230, boarded: 50, denied: 7, wait: 6000 }
  const recent = transitPanel(game, v)
  assert.match(recent, /20m 30s/)
  assert.match(recent, /2.0 min/)
  assert.doesNotMatch(recent, /1,278/)
  transitAction(game, v, 'tx/period/all')
  const all = transitPanel(game, v)
  assert.match(all, /since the line opened/)
  assert.match(all, /1,278/)
  transitAction(game, v, 'tx/line/' + metro.id)
  transitAction(game, v, 'tx/section/demand')
  assert.match(transitPanel(game, v), /Since opening/)
})

test('partial five-minute charts put the current interval under the latest timestamp', async () => {
  const { chart } = await import('../src/transit/chart.ts')
  const { game } = flight()
  const frame = game.sim.transit.frame()
  frame.history = [{ time: 2400, boarded: 9, waiting: 2, denied: 1 }]
  const html = chart(frame)
  assert.match(html, /waiting at start/i)
  assert.match(html, /00:40/)
  const barX = Number(html.match(/<rect x="([^"]+)/)?.[1])
  assert.ok(barX > 230)
})

test('line and station links open transit from a park-and-ride car inspector', () => {
  const { game, stops, metro, trip } = flight()
  const [car] = game.sim.transit.assign([trip], rng)
  const details = transitItinerary(game, car as Car)
  for (const command of ['tx/line/' + metro.id, 'tx/stop/' + stops[0].id]) {
    assert.ok(details.includes(command))
    const v = new View()
    v.tool = 'transit'
    transitAction(game, v, 'tx/new/bus')
    assert.ok(editing(game).draft)
    v.tool = 'inspect'
    transitAction(game, v, command)
    assert.equal(v.tool, 'transit')
    assert.equal(editing(game).draft, undefined)
    assert.match(
      transitPanel(game, v),
      command.includes('/line/') ? /tx\/section\/route/ : /Stop name/,
    )
  }
})

test('boarding history preserves the trip endpoints through a transfer after the trains have left', () => {
  const { game, trip, stops, metro } = flight()
  const system = game.sim.transit
  const rail = game.city.transit!.lines[1]
  game.city.nodes[0].gateway = { name: 'West gate', inbound: 1, outbound: 0, through: 0 }
  const v = new View()
  v.tool = 'transit'
  function select(key: string) {
    transitAction(game, v, 'tx/' + key)
    return transitPanel(game, v)
  }
  const cars = system.assign([trip, trip], rng)
  for (const car of cars) system.finish(car, trip.start + 60, true)
  system.step(metro.first - 1, [])
  system.step(metro.first, [])
  const first = system.frame().runs.find((run) => run.load)!
  system.step(Math.ceil(first.until), [])
  system.step(rail.first + rail.headway, [])
  const second = system.frame().runs.find((run) => run.line === rail.id && run.load)!
  select('stop/' + stops[1].id)
  select('group/origins')
  const boarding = select('window/60')
  assert.match(boarding, /2 boardings/)
  assert.match(boarding, /tx\/window\/60" class="on"/)
  assert.match(boarding, /West gate/)
  assert.match(boarding, /Previous line/)
  assert.doesNotMatch(select('origin/-1'), /Inspect passenger|Example journey/)
  const vehicle = select('run/' + second.id)
  assert.match(vehicle, /2 on board/)
  assert.doesNotMatch(vehicle, /tx\/window/)
  system.step(Math.ceil(second.until), [])
  system.restore(JSON.parse(JSON.stringify(system.state)))
  select('line/' + rail.id)
  select('section/riders')
  const served = select('group/destinations')
  assert.match(served, /2 boardings/)
  assert.match(served, /Terminal/)
  assert.match(served, /Airport/)
  assert.doesNotMatch(select('window/live'), /2 boardings/)
  system.step(rail.first + rail.headway + 3600, [])
  assert.match(select('window/60'), /No boardings/)
  assert.match(select('window/180'), /2 boardings/)
  system.step(rail.first + rail.headway + 86400, [])
  assert.match(select('window/1440'), /No boardings/)
  assert.equal(system.state.boardings!.batches.length, 0)
})

test('the worker sends new boarding batches once and replaces a stale display after an edit', async () => {
  const { FrameWriter, applyFrame } = await import('../src/runtime/frames.ts')
  const { game, trip, metro } = flight()
  const display = flight().game
  const writer = new FrameWriter(game)
  const sim = game.sim.transit
  const [car] = sim.assign([trip], rng)
  sim.finish(car, trip.start + 60, true)
  sim.step(metro.first - 1, [])
  applyFrame(display, structuredClone(writer.write(game)))
  assert.equal(display.sim.transit.state.boardings!.since, metro.first - 1)
  sim.step(metro.first, [])
  const data = structuredClone(writer.write(game))
  assert.equal(data.boardings!.batches.length, 1)
  applyFrame(display, data)
  assert.equal(writer.write(game).boardings, undefined)
  assert.deepEqual(display.sim.transit.state.boardings, sim.state.boardings)
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.deepEqual(display.sim.transit.state.boardings, sim.state.boardings)
})

test('line filters match the map, shared stop queues and recorded service activity', () => {
  const { game, metro, stops } = flight()
  const v = new View()
  v.tool = 'transit'
  v.zoom = 1
  const rail = game.city.transit!.lines[1]
  const frame = game.sim.transit.frame()
  frame.lineQueues![metro.id] = { [stops[1].id]: 17 }
  frame.lineQueues![rail.id] = { [stops[1].id]: 21 }
  frame.queues[stops[1].id] = 38
  frame.waiting[metro.id] = 17
  frame.waiting[rail.id] = 21
  transitAction(game, v, 'tx/mode/metro')
  const html = transitPanel(game, v)
  assert.match(html, /Red/)
  const stats = transitStats(game, 60, 'metro')
  assert.match(stats, />Red</)
  assert.doesNotMatch(stats, /Air Train/)
  assert.doesNotMatch(html, /Air Train/)
  assert.equal(transitInspect(game, v, { x: 7000, y: 0 }), false)
  transitClick(game, v, stops[2])
  assert.equal(editing(game).stop, undefined)
  transitAction(game, v, 'tx/tab/stops')
  const rows = transitPanel(game, v)
  assert.match(rows, /Central/)
  assert.match(rows, />17</)
  assert.doesNotMatch(rows, /Airport|>38</)
  transitAction(game, v, 'tx/tab/lines')
  transitAction(game, v, 'tx/period/60')
  transitAction(game, v, 'tx/mode/rail')
  assert.equal(editing(game).period, 60)
  assert.doesNotMatch(transitPanel(game, v), />Red</)
  assert.ok(transitInspect(game, v, { x: 7000, y: 0 }))
  assert.equal(editing(game).line, rail.id)
  transitAction(game, v, 'tx/tab/lines')
  transitAction(game, v, 'tx/mode/bus')
  assert.match(transitPanel(game, v), /no bus lines/i)
  transitAction(game, v, 'tx/mode/all')
  assert.match(transitPanel(game, v), /Red/)
})

test('the mode chart leaves older network-only samples out of each mode', async () => {
  const { chart } = await import('../src/transit/chart.ts')
  const { serviceSample } = await import('../src/transit/model.ts')
  const frame = flight().game.sim.transit.frame()
  const sample = serviceSample(300)
  sample.boarded = 23
  sample.byMode.metro.boarded = 7
  sample.byMode.rail.boarded = 16
  frame.history = [{ time: 0, boarded: 11, waiting: 1, denied: 1 }, sample]
  assert.match(chart(frame), /11 boardings/)
  assert.match(chart(frame, 'metro'), /7 boardings/)
  assert.doesNotMatch(chart(frame, 'metro'), /11 boardings|23 boardings/)
})

test('service totals weight mean wait by boardings and follow the current mode', () => {
  const { game, metro } = flight()
  const rail = game.city.transit!.lines[1]
  const v = new View()
  v.tool = 'transit'
  const frame = game.sim.transit.frame()
  frame.activity[metro.id][60] = { seconds: 3600, boarded: 3, wait: 180, denied: 1 }
  frame.activity[rail.id][60] = { seconds: 3600, boarded: 1, wait: 300, denied: 2 }
  transitAction(game, v, 'tx/period/60')
  assert.match(transitPanel(game, v), /Total<\/b><\/td><td>4<\/td><td>3<\/td><td>2.0 min/)
  transitAction(game, v, 'tx/mode/metro')
  const filtered = transitPanel(game, v)
  assert.match(filtered, />1.0 min</)
  assert.doesNotMatch(filtered, />2.0 min</)
})
