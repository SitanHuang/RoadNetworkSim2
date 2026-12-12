import test from 'node:test'
import assert from 'node:assert/strict'
import { EntryHistory } from '../src/core/entry-history.ts'
import { Game } from '../src/city/game.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

const trip = {
  origin: 1,
  target: 4,
  source: 8,
  destination: 9,
  purpose: 'Work',
  start: 0,
  entry: { edge: 5, x: 30 },
}
const opposite = { ...trip, entry: { edge: -5, x: 100 } }
const other = { ...trip, source: 9 }
const gateway = { ...trip, source: -1, entry: undefined }

test('simultaneous peaks and vehicle seconds span driveways without adding separate maxima', () => {
  const log = new EntryHistory(0)
  log.observe(0, [trip, trip, gateway])
  log.observe(2, [opposite, opposite, other, other])
  log.observe(4, [trip, opposite, opposite])
  log.sample(60)
  const all = log.report(15)
  assert.equal(all.totals.peak, 4)
  assert.equal(all.totals.peakTime, 2)
  assert.equal(all.totals.seconds, 20)
  assert.equal(all.groups.get(-1)?.seconds, 2)
  assert.equal(all.groups.get(8)?.peak, 3)
  const road = log.report(15, { road: 5 })
  assert.equal(road.totals.seconds, 18)
  assert.equal(road.totals.peak, 4)
  assert.equal(road.groups.get(8)?.peak, 3)
  const district = log.report(15, { origin: 8 })
  assert.equal(district.totals.peakTime, 4)
  assert.equal(district.groups.get(-5)?.seconds, 8)
  assert.equal(district.groups.get(5)?.seconds, 6)
  assert.equal(district.series[0].peak, 3)
})

test('attempts count once when resolved with the original request and full admitted wait', () => {
  const log = new EntryHistory(0)
  log.resolve(trip, 0, 'admitted')
  log.resolve({ ...trip, parkRide: 1 }, 12, 'admitted')
  log.resolve(opposite, 20, 'route')
  log.resolve(gateway, 30, 'access')
  log.resolve({ ...trip, start: -900 }, 40, 'entry')
  log.resolve({ ...trip, busRun: 0 }, 40, 'entry')
  log.resolve({ ...trip, purpose: 'Regional' }, 40, 'entry')
  log.observe(40, [
    { ...trip, busRun: 1 },
    { ...trip, purpose: 'Regional' },
  ])
  log.sample(60)
  const { totals, groups } = log.report(15)
  assert.equal(totals.admitted, 2)
  assert.equal(totals.admittedSeconds, 12)
  assert.equal(totals.entry, 1)
  assert.equal(totals.access, 1)
  assert.equal(totals.route, 1)
  assert.equal(totals.peak, 0)
  assert.equal(groups.get(-1)?.access, 1)
  assert.equal(log.report(15, { road: 5 }).totals.access, 0)
  assert.equal(log.report(15, { origin: 8 }).groups.get(-5)?.route, 1)
})

test('partial minutes, empty periods, expiry and delta frames across midnight', () => {
  const start = 86400 - 35
  const log = new EntryHistory(start)
  log.observe(start + 1, [trip])
  log.resolve(trip, start + 3, 'route')
  const restored = EntryHistory.restore(start + 5, JSON.parse(JSON.stringify(log.save())))
  assert.equal(restored.report(60).since, start)
  assert.equal(restored.report(60).until, start)
  restored.sample(86400)
  const view = new EntryHistory(0)
  view.display(structuredClone(restored.frame(-1)), true)
  assert.equal(view.report(15).totals.route, 1)
  assert.equal(view.report(15).totals.peakTime, start + 1)
  restored.resolve(trip, 86400, 'admitted')
  restored.sample(86460)
  restored.sample(86520)
  const delta = restored.frame(86400)
  assert.equal(delta.samples.length, 1)
  view.display(delta, false)
  assert.deepEqual(view.report(15), restored.report(15))
  assert.equal(view.report(15).series.length, 3)
  restored.sample(87300)
  assert.equal(restored.report(15).totals.route, 0)
  assert.equal(restored.report(15).totals.admitted, 1)
  restored.sample(172860)
  view.display(restored.frame(87300), false)
  assert.equal(view.report(1440).groups.size, 0)
  assert.equal(view.report(1440).series.length, 1440)
  assert.equal(view.save().samples.length, 0)
})

test('a queue, missing route and admission timeout survive save, restore and worker updates', () => {
  const game = new Game(corridor(), 0)
  const display = new Game(corridor(), 0)
  const writer = new FrameWriter()
  const sim = game.sim
  sim.request(trip)
  sim.request(trip)
  sim.request({ ...trip, start: -902 })
  sim.request({ ...trip, entry: undefined, target: 100 })
  sim.step(0)
  const save = structuredClone(sim.save())
  sim.restore(save)
  applyFrame(display, structuredClone(writer.write(game)))
  for (let i = 1; i < 150; i++) sim.step(0)
  applyFrame(display, structuredClone(writer.write(game)))
  const data = display.sim.entryHistory.report(60)
  assert.deepEqual(data, sim.entryHistory.report(60))
  assert.equal(data.totals.admitted, 2)
  assert.ok(data.totals.admittedSeconds > 0)
  assert.equal(data.totals.peak, 1)
  assert.equal(data.totals.entry, 1)
  assert.equal(data.totals.route, 1)
  assert.equal(data.totals.seconds, data.totals.admittedSeconds)
  const legacy = sim.save()
  Reflect.deleteProperty(legacy, 'entryHistory')
  sim.restore(legacy)
  assert.equal(sim.entryHistory.report(60).since, 60)
})

test('a split retires the old direction without removing the district history', () => {
  const game = new Game(corridor(), 0)
  const history = game.sim.entryHistory
  history.resolve(trip, 40, 'route')
  history.observe(58, [trip])
  history.sample(60)
  history.resolve(trip, 60, 'admitted')
  history.observe(60, [trip])
  game.edit((city) => {
    city.roads[0].b = 3
    city.roads[0].points = [city.nodes[0], city.nodes[2]]
  })
  history.resolve(trip, 62, 'entry')
  history.observe(62, [trip])
  history.sample(120)
  const restored = EntryHistory.restore(120, structuredClone(history.save()))
  const { totals, groups } = restored.report(15, { origin: 8 })
  assert.equal(totals.seconds, 6)
  assert.equal(groups.get(5)?.seconds, 2)
  assert.equal(groups.get(5)?.admitted, 0)
  assert.equal(groups.get(5)?.entry, 1)
  assert.equal(groups.get(5)?.route, 0)
  assert.equal(totals.admitted, 1)
  assert.equal(totals.route, 1)
  const road = restored.report(15, { road: 5 })
  assert.equal(road.totals.seconds, 2)
  assert.equal(road.totals.route, 0)
})

test('unchanged queues stay compact and exchanging places in one pass produces no false peak', () => {
  const history = new EntryHistory(0)
  for (let t = 0; t < 60; t += 2)
    history.observe(t, t < 30 ? [trip, trip, other] : [opposite, opposite, gateway])
  history.sample(60)
  const report = history.report(60)
  assert.equal(report.totals.seconds, 180)
  assert.equal(report.totals.peak, 3)
  assert.equal(report.groups.get(8)?.peak, 2)
  assert.equal(report.groups.get(9)?.seconds, 30)
  assert.ok(history.save().samples[0].queues.length <= 24)
})
