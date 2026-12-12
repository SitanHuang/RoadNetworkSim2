import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { activeEvents } from '../src/ui/stats.ts'
import { Game } from '../src/city/game.ts'
import { calendarPanel, calendarAction, calendarChange } from '../src/events/ui.ts'
import { day } from '../src/events/calendar.ts'

test('calendar intensity and exclusions are reversible and stay in the city save', () => {
  const city = corridor()
  city.zones[1].use = 'airport'
  const g = new Game(city)
  assert.match(calendarPanel(g), /Landings/)
  calendarChange(g, 'cal/intensity', '0')
  assert.doesNotMatch(calendarPanel(g), /Landings/)
  g.undo()
  assert.match(calendarPanel(g), /Landings/)
  calendarChange(g, 'cal/venue', city.zones[1].id)
  calendarChange(g, 'cal/enabled', false)
  const next = Game.load(JSON.parse(JSON.stringify(g.save())))
  assert.deepEqual(next.city.calendar!.disabled, [city.zones[1].id])
  assert.doesNotMatch(calendarPanel(next), /Landings/)
})

test('bookings can be edited and removed with a fixed residential origin', () => {
  const g = new Game(corridor(), 7 * 3600)
  const [home, site] = g.city.zones
  calendarAction(g, 'cal/new')
  calendarChange(g, 'cal/name', 'Evening <gig>')
  calendarChange(g, 'cal/home', home.id)
  calendarChange(g, 'cal/clock', '20:30')
  calendarChange(g, 'cal/repeat', 'daily')
  calendarChange(g, 'cal/volume', 343)
  calendarAction(g, 'cal/save')
  assert.match(calendarPanel(g), /Evening &lt;gig&gt;/)
  const booking = g.city.calendar!.bookings[0]
  assert.equal(booking.start, 20 * 3600 + 30 * 60)
  assert.equal(booking.home, home.id)
  assert.equal(booking.site, site.id)
  assert.equal(booking.repeat, 'daily')
  calendarAction(g, 'cal/edit/' + booking.id)
  calendarChange(g, 'cal/volume', 900)
  calendarAction(g, 'cal/save')
  const daily = g.sim.demand.forecast(0).timeline(0, 2 * day)
  assert.equal(daily.length, 4)
  assert.equal(daily[2].volume, 900)
  calendarAction(g, 'cal/remove/' + booking.id)
  assert.equal(g.city.calendar!.bookings.length, 0)
})

test('the overview includes the automatic programme alongside manual waves', () => {
  const city = corridor()
  city.zones[1].use = 'stadium'
  const game = new Game(city, 18 * 3600)
  assert.equal(activeEvents(game), 1)
  game.sim.demand.events.push({
    start: game.sim.time,
    zone: 9,
    duration: 60,
    volume: 15,
    outbound: false,
  })
  assert.equal(activeEvents(game), 2)
  game.scale = 0
  assert.equal(activeEvents(game), 1)
})
