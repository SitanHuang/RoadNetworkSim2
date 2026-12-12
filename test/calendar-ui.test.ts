import { events } from '../src/ui/dialogs.ts'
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

test('selecting a stadium opens its departure forecast and stores a separate setting for each venue', () => {
  const city = corridor()
  city.zones[1].use = 'stadium'
  city.zones.push({ ...structuredClone(city.zones[1]), id: city.next++, name: 'North <Park>' })
  const game = new Game(city, 18 * 3600)
  const before = calendarPanel(game, 10)
  assert.match(before, /data-field="cal\/groups"/)
  assert.match(before, /value="10" selected>North &lt;Park&gt;/)
  assert.match(before, /Departure pattern/)
  assert.match(before, /starts per 5 min/)
  calendarChange(game, 'cal/groups', '3')
  const after = calendarPanel(game)
  assert.match(after, /Mean extra stay/)
  assert.match(after, /20 min/)
  assert.match(after, /value="3" selected/)
  assert.deepEqual(game.city.calendar!.releaseGroups, { 10: 3 })
  const saved = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.match(calendarPanel(saved, 10), /value="3" selected/)
  assert.match(calendarPanel(saved, 9), /value="1" selected/)
  game.undo()
  assert.equal(calendarPanel(game), before)
})

test('changing a departure setting in the middle of a wave distinguishes this match from the next', () => {
  const city = corridor()
  city.zones[1].use = 'stadium'
  const game = new Game(city, 18 * 3600)
  const wave = game.sim.demand
    .forecast(game.sim.time)
    .timeline(game.sim.time, 6 * 3600)
    .find((w) => w.groups)!
  const started = new Game(city, wave.start + 600)
  started.step()
  calendarPanel(started, 9)
  calendarChange(started, 'cal/groups', '2')
  assert.match(calendarPanel(started), /next match/)
  assert.match(calendarPanel(started), /Mean extra stay.*0 min/)
  calendarChange(started, 'cal/enabled', false)
  assert.doesNotMatch(calendarPanel(started), /starts per 5 min/)
})

test('a stadium links to observed road entries separately from the next forecast', () => {
  const city = corridor()
  city.zones[1].use = 'stadium'
  const g = new Game(city, 0)
  const trip = { source: 9, destination: 8, origin: 4, target: 1, start: -910, purpose: 'Event' }
  g.sim.entryHistory.resolve(trip, 0, 'entry')
  g.sim.entryHistory.sample(60)
  g.sim.districtTrips.sample(60)
  g.sim.tick = 150
  const panel = calendarPanel(g, 9)
  assert.match(panel, /zone-id\/9\/entry\/180/)
  assert.match(panel, /1 timeout/)
  assert.match(panel, /1 min recorded/)
})

test('one-time waves retain the selected venue after departure edits', () => {
  const city = corridor()
  city.zones[1].use = 'stadium'
  city.zones.push({ ...city.zones[1], id: city.next++, name: 'East' })
  const game = new Game(city, 19 * 3600)
  events(game, 10)
  calendarChange(game, 'cal/groups', '2')
  const html = events(game)
  assert.match(
    html,
    /data-field="venue"[^>]*>[^<]*(?:<option[^>]*>[^<]*<\/option>)*<option value="10" selected>East/,
  )
})
