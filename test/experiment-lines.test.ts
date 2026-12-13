import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { compare } from '../src/experiment/compare.ts'
import { experimentPanel, experimentAction } from '../src/experiment/ui.ts'
import { results } from '../src/experiment/results.ts'
import { service } from '../src/transit/model.ts'
import { editing } from '../src/transit/editor.ts'
import { changeProperty } from '../src/transit/properties.ts'
import { corridor } from './fixture.ts'

const start = 8 * 3600
function trial() {
  const before = corridor()
  const stops = [0, 1200].map((x, i) => ({ id: 10 + i, name: 'Station ' + i, x, y: 0, parking: 0 }))
  const line = service(20, '2号线', 'metro', [10, 11])
  line.headway = 180
  before.transit = { stops, lines: [line] }
  const after = structuredClone(before)
  after.transit!.lines[0].headway = 120
  return { before, after, start, minutes: 6, warmup: 6, limit: 10, scale: 0, seed: 1729 }
}

test('the default comparison runs both timetables, even with no passenger requests', () => {
  const spec = trial()
  const result = compare(spec)
  assert.equal(result.trips, 0)
  const line = result.lines![0]
  assert.equal(line.id, 20)
  assert.equal(line.before!.headway, 180)
  assert.equal(line.after!.headway, 120)
  assert.equal(line.before!.departures, 4)
  assert.equal(line.after!.departures, 6)
  assert.equal(line.before!.wait, null)
  assert.equal(line.after!.load, 0)
  assert.equal(line.before!.coverage, 1)
  const cold = compare({ ...spec, warmup: 0 })
  assert.equal(cold.lines![0].before!.coverage, 0)
  assert.match(results(new Game(spec.after), cold, false), /warm-up ended/i)
  assert.match(results(new Game(spec.after), result, false), /2号线/)
  assert.equal(compare({ ...spec, multimodal: false }).lines, undefined)
})

test('a partial start counts the stop in each direction only once, no matter how many vehicles ran', () => {
  const spec = trial()
  for (const city of [spec.before, spec.after]) {
    const plan = city.transit!
    plan.stops.push({ id: 12, name: 'Middle', x: 600, y: 0, parking: 0 })
    plan.lines[0].stops = [10, 12, 11]
    plan.lines[0].headway = 60
  }
  const result = compare({ ...spec, warmup: 1 })
  assert.equal(result.lines![0].before!.coverage, 0.5)
  assert.equal(compare(spec).lines![0].after!.coverage, 1)
})

test('the service window excludes warm-up and follow-up calls and counts assignments separately from boardings', () => {
  const spec = trial()
  const events = [{ zone: 9, duration: 60, start, volume: 100, outbound: false }]
  const short = compare({ ...spec, events, minutes: 2, limit: 1 })
  const long = compare({ ...spec, events, minutes: 2, limit: 20 })
  assert.deepEqual(short.lines, long.lines)
  const line = short.lines![0]
  for (const plan of ['before', 'after'] as const) {
    const chosen = short
      .modes!.filter((m) => (plan === 'before' ? m.from : m.to) === 'metro')
      .reduce((n, m) => n + m.trips, 0)
    assert.ok(chosen > 0)
    assert.equal(line[plan]!.requests, chosen)
    assert.equal(line[plan]!.departures, 2)
    assert.equal(line[plan]!.boarded, 0)
    assert.equal(line[plan]!.wait, null)
  }
  const longer = compare({ ...spec, events })
  assert.equal(longer.lines![0].after!.boarded, line.after!.requests)
  assert.ok(longer.lines![0].after!.wait! < longer.lines![0].before!.wait!)
})

test('warm-up passengers who board in the window affect loads, wait and denials only', () => {
  const spec = trial()
  for (const city of [spec.before, spec.after]) city.transit!.lines[0].capacity = 1
  const events = [{ zone: 9, duration: 30, start: start - 60, volume: 100, outbound: false }]
  const result = compare({ ...spec, events, minutes: 1 })
  assert.equal(result.trips, 0)
  const line = result.lines![0].before!
  assert.equal(line.requests, 0)
  assert.equal(line.boarded, 1)
  assert.ok(line.denied > 0)
  assert.ok(line.wait! > 0)
  assert.equal(line.load, 0.5)
  assert.equal(line.peak, 1)
})

test('a removed line, a new line and a disabled line stay distinct in the results', () => {
  const spec = trial()
  const other = service(21, 'New', 'metro', [10, 11])
  spec.after.transit!.lines = [other]
  const added = compare(spec).lines!
  assert.equal(added.find((l) => l.id === 20)!.after, undefined)
  assert.equal(added.find((l) => l.id === 21)!.before, undefined)
  other.enabled = false
  const closed = compare(spec).lines!.find((l) => l.id === 21)!.after!
  assert.equal(closed.status, 'Off')
  assert.equal(closed.departures, 0)
  assert.equal(closed.load, null)
})

test('Use previous layout pins the timetable before the last service edit across renames, undo and redo', () => {
  const game = new Game(trial().before, start)
  const editor = editing(game)
  editor.line = 20
  changeProperty(game, editor, 'tx/headway', 2)
  changeProperty(game, editor, 'tx/name', '<Loop>')
  assert.equal(game.revision, 1)
  assert.equal(game.previousLayout!.transit!.lines[0].headway, 180)
  experimentAction('trial/previous', game, () => {})
  const html = experimentPanel(game)
  assert.match(html, /name="multimodal" checked/)
  assert.match(html, /3 min → 2 min/)
  assert.match(html, /data-action="trial\/warmup"/)
  assert.match(html, /&lt;Loop&gt;/)
  assert.doesNotMatch(html, /<Loop>/)
  game.undo()
  game.undo()
  assert.doesNotMatch(experimentPanel(game), /3 min → 2 min/)
  game.undo(true)
  assert.match(experimentPanel(game), /3 min → 2 min/)
})
