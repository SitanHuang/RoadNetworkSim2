import test from 'node:test'
import assert from 'node:assert/strict'
import { History } from '../src/core/history.ts'
import { Game } from '../src/city/game.ts'
import type { Request } from '../src/runtime/worker.ts'
import { FrameWriter, applyFrame, type Frame } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

function trip(
  h: History,
  elapsed: number,
  delay = 0,
  source = 1,
  destination = 2,
  purpose = 'Work',
) {
  h.finish({ start: 0, delay, source, destination, purpose, distance: 100 }, elapsed)
}
function close(h: History, minute: number) {
  h.sample(60 * minute, 0, new Map())
}

test('a period pools trips across quiet minutes and uses the nearest rank of all durations', () => {
  const h = new History(30)
  trip(h, 1, 1, -5, 1, 'Inbound')
  close(h, 1)
  for (let i = 0; i < 9; i++) trip(h, 10 + i, 2)
  close(h, 2)
  close(h, 3)
  close(h, 4)
  assert.deepEqual(h.period(60), {
    since: 30,
    until: 240,
    arrivals: 10,
    mean: 12.7,
    delay: 1.9,
    p90: 17,
    purposes: [
      ['Work', 9],
      ['Inbound', 1],
    ],
    pairs: [
      ['1/2', 9],
      ['-5/1', 1],
    ],
  })
  const quiet = h.period(2)
  assert.equal(quiet.arrivals, 0)
  assert.equal(quiet.p90, undefined)
  assert.equal(quiet.delay, undefined)
  assert.equal(quiet.mean, undefined)
  assert.deepEqual(quiet.pairs, [])
  assert.equal(h.samples[2].mean, 0)
})

test('the last minute remains provisional until closed, even over a reload', () => {
  const h = new History(0)
  trip(h, 20, 0)
  close(h, 1)
  trip(h, 30.4, 2, -2, -4, 'Through')
  const restored = History.restore(90, JSON.parse(JSON.stringify(h.save())))
  assert.equal(restored.period(15).arrivals, 1)
  close(restored, 2)
  assert.equal(restored.period(15).arrivals, 2)
  assert.equal(restored.period(15).p90, 30.4)
  assert.deepEqual(restored.period(1).pairs, [['-2/-4', 1]])
  assert.equal(restored.pairs['-2/-4'], 1)
})

test('a legacy save keeps previous summaries, but exposes detailed coverage only since loading', () => {
  const h = new History(0)
  trip(h, 15, 3)
  close(h, 1)
  trip(h, 16, 4)
  const snapshot = JSON.parse(JSON.stringify(h.save()))
  delete snapshot.tripReport
  const loaded = History.restore(85, snapshot)
  assert.equal(loaded.period(60).since, 85)
  assert.equal(loaded.period(60).until, 85)
  trip(loaded, 9, 1, 2, 3, 'School')
  close(loaded, 2)
  assert.equal(loaded.samples[1].arrivals, 2)
  assert.equal(loaded.samples[1].mean, 12.5)
  assert.equal(loaded.pairs['1/2'], 2)
  assert.deepEqual(loaded.period(15), {
    since: 85,
    until: 120,
    arrivals: 1,
    mean: 9,
    delay: 1,
    p90: 9,
    purposes: [['School', 1]],
    pairs: [['2/3', 1]],
  })
})

test('periods move past midnight, expire old trips and select the busiest eight pairs', () => {
  const h = new History(0)
  trip(h, 1, 0, 42, 1)
  close(h, 1)
  for (let n = 1; n <= 10; n++) for (let i = 0; i < n; i++) trip(h, n, 0, n, -n)
  close(h, 2)
  for (let m = 3; m <= 1440; m++) close(h, m)
  const day = h.period(1440)
  assert.equal(day.arrivals, 56)
  assert.equal(day.pairs.length, 8)
  assert.deepEqual(day.pairs[0], ['10/-10', 10])
  assert.deepEqual(day.pairs.at(-1), ['3/-3', 3])
  assert.equal(h.period(15).arrivals, 0)
  close(h, 1441)
  assert.equal(h.period(1440).arrivals, 55)
  close(h, 1442)
  assert.equal(h.period(1440).arrivals, 0)
  assert.equal(h.pairs['42/1'], 1)
})

test('ordinary worker frames contain deltas, including a partial minute carried from a shared save', () => {
  const game = new Game(corridor(), 0)
  const h = game.sim.history
  for (let m = 1; m <= 180; m++) {
    trip(h, 10, 1, m, -m)
    close(h, m)
  }
  game.sim.tick = 180 * 150 + 1
  trip(h, 42, 5, 13, -13, 'Event')
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  assert.equal(writer.write(game).history, undefined)
  trip(h, 11, 3, -70, 1)
  close(h, 181)
  trip(h, 8, 2, 5, 19)
  game.sim.tick = 181 * 150 + 1
  const frame = structuredClone(writer.write(game))
  assert.equal(frame.history!.samples.length, 1)
  assert.equal(frame.history!.totals, undefined)
  assert.equal('purposes' in frame.history!, false)
  assert.ok(JSON.stringify(frame.history).length < 1500)
  applyFrame(display, frame)
  for (const n of [1, 15, 180, 1440]) assert.deepEqual(display.sim.history.period(n), h.period(n))
  assert.deepEqual(display.sim.history.pairs, h.pairs)
  assert.deepEqual(display.sim.history.purposes, h.purposes)
  close(h, 182)
  game.sim.tick = 182 * 150
  writer.write(game)
  close(h, 183)
  game.sim.tick = 183 * 150
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.deepEqual(display.sim.history.period(1440), h.period(1440))
  assert.deepEqual(display.sim.history.pairs, h.pairs)
})

test('pooled durations agree with a sorted reference across minute boundaries and long trips', () => {
  const h = new History(0)
  const rows: { minute: number; ms: number }[] = []
  for (let minute = 1; minute <= 80; minute++) {
    const arrivals = (minute * 37) % 83
    for (let i = 0; i < arrivals; i++) {
      const ms = i % 11 === 0 ? 259200000 : (minute * 7919 + i * 2719) % 960000
      rows.push({ minute, ms })
      trip(h, ms / 1000)
    }
    close(h, minute)
  }
  for (const span of [1, 3, 15, 30, 60, 1440]) {
    const durations = rows
      .filter((r) => r.minute > 80 - span)
      .map((r) => r.ms)
      .sort((a, b) => a - b)
    const period = h.period(span)
    assert.equal(period.arrivals, durations.length)
    assert.equal(period.p90, durations[Math.ceil(0.9 * durations.length) - 1] / 1000)
    assert.equal(period.mean, durations.reduce((a, b) => a + b, 0) / 1000 / durations.length)
    assert.equal(h.period(span), period)
  }
})

test('a delay longer than the retained history requires a full update', () => {
  const h = new History()
  const display = new History()
  trip(h, 10, 1, 5, -1)
  close(h, 1)
  for (let m = 2; m <= 1440; m++) close(h, m)
  trip(h, 20, 1, -4, -5)
  close(h, 1441)
  display.display(structuredClone(h.frame(0)))
  assert.deepEqual(display.pairs, h.pairs)
  assert.deepEqual(display.period(1440), h.period(1440))
})

test('a street edit recovers a missed minute without resending the day', async (t) => {
  const display = new Game(corridor(), 0)
  const { history, districtTrips } = display.sim
  for (let minute = 1; minute <= 180; minute++) {
    trip(history, 10, 1, minute, 2)
    close(history, minute)
    districtTrips.record({ source: minute, destination: 2 }, 'car')
    districtTrips.sample(minute * 60)
  }
  trip(history, 18, 4, 7, -1)
  districtTrips.record({ source: 7, destination: -1 }, 'taxi')
  display.sim.tick = 181 * 150 - 1

  const frames: Frame[] = []
  const worker = {
    onmessage: undefined as ((event: { data: Request }) => void) | undefined,
    postMessage: ({ frame }: { frame: Frame }) => frames.push(structuredClone(frame)),
  }
  Object.assign(globalThis, { self: worker })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'self')
  })
  await import('../src/runtime/worker.ts')
  const post = (data: Request) => worker.onmessage!({ data: structuredClone(data) })
  post({ type: 'init', state: display.save() })
  post({ type: 'advance', steps: 1 })
  const missed = frames[0]
  assert.equal(missed.history?.samples[0].time, 181 * 60)
  post({ type: 'edit', city: display.city, revision: 1, lastTick: display.sim.tick })
  post({ type: 'advance', steps: 0 })
  const recovered = frames[1]
  assert.equal(recovered.reset, true)
  assert.equal(recovered.history!.samples.length, 1)
  assert.equal(recovered.districtTrips!.samples.length, 1)
  assert.equal(recovered.history!.totals, undefined)
  applyFrame(display, recovered)
  assert.equal(history.period(1440).arrivals, 181)
  assert.deepEqual(history.period(1).pairs, [['7/-1', 1]])
  assert.equal(history.pairs['7/-1'], 1)
  assert.equal(districtTrips.totals(2, 1440).inbound.car, 180)
  assert.equal(districtTrips.totals(-1, 1).inbound.taxi, 1)
  post({ type: 'edit', city: display.city, revision: 2, lastTick: display.sim.tick })
  post({ type: 'advance', steps: 0 })
  assert.equal(frames[2].history!.samples.length, 0)
  applyFrame(display, frames[2])
  assert.equal(history.period(1440).arrivals, 181)
})
