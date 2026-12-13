import { modeRows } from '../src/experiment/mode-results.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { compare } from '../src/experiment/compare.ts'
import type { TrialSpec } from '../src/experiment/compare.ts'
import { disposeExperiment, experimentPanel, experimentAction } from '../src/experiment/ui.ts'

function fixture(start?: number) {
  const city = emptyCity('<Morrow>')
  const [road] = addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 220, y: 0 },
    ],
    'street',
  )
  city.regional = { pairs: [road.a, road.b], hourly: 300 }
  const game = new Game(city, start)
  const panel = () => experimentPanel(game)
  let draws = 0
  const action = (key: string) =>
    experimentAction('trial/' + key, game, () => {
      draws++
    })
  return { game, panel, action, draws: () => draws }
}

test('the reference belongs to a city and is retained across edits until explicitly discarded', () => {
  const { game, panel, action } = fixture()
  assert.match(panel(), /trial\/pin/)
  assert.doesNotMatch(panel(), /trial\/run/)
  action('pin')
  game.edit((c) => {
    c.roads[0].closed = true
  })
  assert.match(panel(), /trial\/run/)
  assert.doesNotMatch(panel(), /<Morrow>/)
  assert.match(panel(), /&lt;Morrow&gt;/)
  assert.doesNotMatch(fixture().panel(), /trial\/run/)
  disposeExperiment(game)
  assert.doesNotMatch(panel(), /trial\/run/)
  assert.match(panel(), /trial\/previous/)
  action('previous')
  assert.match(panel(), /trial\/run/)
  action('clear')
  assert.doesNotMatch(panel(), /trial\/run/)
})

test('a new comparison measures a full day with room for the preceding hour', () => {
  const { panel, action } = fixture(8 * 3600)
  action('pin')
  assert.match(panel(), /Simulation duration \(min\).*name="minutes".*value="1440"/)
  assert.match(panel(), /24 h · Day 2 \(Sat\) 00:00 → Day 3 \(Sun\) 00:00/)
  assert.match(panel(), /Warm-up starts Day 1 \(Fri\) 23:00/)
  assert.match(panel(), /until Day 3 \(Sun\) 01:30/)
})

test('a previous layout keeps the current simulation day on later days', () => {
  const { game, panel, action } = fixture(4 * 86400 + 3600)
  game.edit((city) => {
    city.roads[0].closed = true
  })
  action('previous')
  assert.match(panel(), /24 h · Day 5 \(Tue\) 00:00 → Day 6 \(Wed\) 00:00/)
})

class TrialWorker {
  static current: TrialWorker
  spec!: TrialSpec
  stopped = false
  onmessage!: (event: { data: unknown }) => void
  onerror!: (event: { message: string }) => void
  constructor() {
    TrialWorker.current = this
  }
  postMessage(message: { type: string; spec: TrialSpec }) {
    assert.equal(message.type, 'compare')
    this.spec = structuredClone(message.spec)
  }
  terminate() {
    this.stopped = true
  }
  send(data: unknown) {
    this.onmessage({ data })
  }
}

test('the worker receives a frozen reference, survives dialog closure and ignores late events after cancel', () => {
  const inputs = { day: 1, start: 8 * 3600000, minutes: 5, warmup: 1, limit: 5, seed: 33 }
  const document = {
    getElementById: () => ({
      querySelectorAll: () =>
        Object.entries(inputs).map(([name, valueAsNumber]) => ({
          name,
          valueAsNumber,
          reportValidity: () => true,
        })),
    }),
  }
  Object.assign(globalThis, { Worker: TrialWorker, workerSource: '', document })
  const { game, panel, action, draws } = fixture()
  game.scale = 1.2
  game.policy.demandMinute = 480
  action('pin')
  assert.match(panel(), /08:00/)
  game.scale = 3
  game.policy.demandMinute = undefined
  game.edit((c) => {
    c.roads[0].closed = true
  })
  action('run')
  const one = TrialWorker.current
  assert.equal(one.spec.before.roads[0].closed, false)
  assert.equal(one.spec.after.roads[0].closed, true)
  assert.equal(one.spec.scale, 1.2)
  assert.equal(one.spec.demandMinute, 480)
  assert.equal(one.spec.start, 8 * 3600)
  assert.equal(one.spec.seed, 33)
  one.send({ type: 'trial-progress', fraction: 0.42 })
  assert.match(panel(), /42%/)
  assert.doesNotMatch(panel(), /<input/)
  action('cancel')
  assert.ok(one.stopped)
  assert.doesNotMatch(panel(), /trial\/cancel/)
  action('run')
  const two = TrialWorker.current
  const n = draws()
  one.send({ type: 'trial-progress', fraction: 0.88 })
  assert.equal(draws(), n)
  two.send({ type: 'trial-result', result: compare(two.spec) })
  assert.ok(two.stopped)
  assert.match(panel(), /Unserved/)
  assert.match(panel(), /trial\/run/)
  game.edit((city) => {
    city.roads[0].closed = false
  })
  assert.match(panel(), /Plan B has changed/)
  assert.doesNotMatch(panel(), /Unserved/)
  action('run')
  TrialWorker.current.onerror({ message: '<failure>' })
  assert.match(panel(), /&lt;failure&gt;/)
  assert.ok(TrialWorker.current.stopped)
  action('run')
  disposeExperiment(game)
  assert.ok(TrialWorker.current.stopped)
})

test('missing endpoints appear separately from changes of mode', () => {
  const { game } = fixture()
  const after = structuredClone(game.city)
  after.nodes = []
  after.roads = []
  const result = compare({
    before: game.city,
    after,
    scale: 1,
    minutes: 5,
    start: 28800,
    seed: 42,
    multimodal: true,
  })
  assert.ok(result.trips > 0)
  const html = modeRows(result)
  assert.ok(html.includes('0 of ' + result.trips + ' requests changed mode'))
  assert.ok(html.includes(result.trips + ' missing an endpoint'))
  assert.ok(html.includes('No endpoint'))
})
