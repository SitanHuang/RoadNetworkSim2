import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { day } from '../src/events/calendar.ts'
import { displayClock } from '../src/ui/demand-clock.ts'

test('the weekday follows city time through midnight even when demand is held', (t) => {
  const fields = Object.fromEntries(
    ['day', 'weekday', 'clock', 'held'].map((id) => [id, { dataset: {}, textContent: '' }]),
  )
  Object.assign(globalThis, { document: { getElementById: (id: string) => fields[id] } })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document')
  })
  for (const [time, label] of [
    [day - 1, 'Day 1 Fri 23:59'],
    [day, 'Day 2 Sat 00:00'],
    [7 * day, 'Day 8 Fri 00:00'],
  ] as const) {
    const game = new Game(emptyCity('Clock'), time)
    game.policy.demandMinute = 480
    displayClock(game)
    assert.equal(
      [fields.day, fields.weekday, fields.clock].map((field) => field.textContent).join(' '),
      label,
    )
    assert.equal(fields.held.textContent, 'Demand 08:00')
  }
})
