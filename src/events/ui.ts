import { matchActivity } from '../city/active-journeys.ts'
import { departureSetting, departureForecast, matchReport } from './departures.ts'
import { expectedStarts, peakRate, type ReleaseGroups } from './profile.ts'
import type { Game } from '../city/game.ts'
import type { Zone } from '../core/model.ts'
import { btn, clock, esc, input, num, select, tabs } from '../ui/html.ts'
import { day, defaults, weekday } from './calendar.ts'
import type { Booking, Wave } from './calendar.ts'

type View = { hours: number; venue?: number; draft?: Booking }
const views = new WeakMap<Game, View>()

function view(game: Game) {
  let current = views.get(game)
  if (!current) views.set(game, (current = { hours: 24 }))
  return current
}

export function selectedVenue(game: Game) {
  return view(game).venue
}

const buttons = (...actions: string[]) => `<div class="buttons">${actions.join('')}</div>`
const dayLabel = (seconds: number) => weekday(seconds) + ' · D' + (1 + Math.floor(seconds / day))
const named = (zones: Zone[]) => Object.fromEntries(zones.map((z) => [z.id, z.name]))
const bookingSites = (g: Game) => g.city.zones.filter((z) => z.use !== 'housing')
const automatic = (g: Game) =>
  g.city.zones.filter((z) => ['airport', 'leisure', 'school', 'stadium'].includes(z.use))
const repeats = { once: 'Once', daily: 'Daily', weekly: 'Weekly' }
const directions = { both: 'Both ways', in: 'To venue', out: 'From venue' }

function waveRow(w: Wave, now: number, next: number) {
  const active = w.start <= now
  const volume = num(w.volume)
  const available = w.road + w.transit
  const peak = peakRate(w).rate
  const pressure = available ? peak / available : Infinity
  const note = `${w.title} · ${w.site.name}\n${dayLabel(w.start)} · ${clock(w.start)}–${clock(w.start + w.duration)}\n${volume} trips · peak ${num(peak)}/h\nRoad access ${num(w.road)}/h · transit ${num(w.transit)}/h`
  const time = `${weekday(w.start)} ${clock(w.start)}`
  const label = `<span class="ell">${esc(w.site.name)}</span>`
  return `<tr title="${esc(note)}">
    <td style="font:11px var(--mono);color:${active ? 'var(--accent)' : 'var(--ink)'}">${active ? '● ' : ''}${time}</td>
    <td>${btn('zone-id/' + w.site.id, label, 'flat', note)}<small style="max-width:135px;display:block;text-align:left;overflow:hidden;text-overflow:ellipsis">${esc(w.title)}</small></td>
    <td>${w.outbound ? 'Out' : 'In'}</td><td>${volume}</td><td>${next > 0.5 ? num(next) : '—'}</td>
    <td class="${pressure > 1 ? 'bad' : ''}">${available ? Math.round(pressure * 100) + '%' : '—'}</td></tr>`
}

function forecastFor(game: Game, venue: number) {
  const { time, demand } = game.sim
  const calendar = demand.forecast(time)
  const wave = calendar.nextRelease(venue, time, game.scale)
  const forecast = wave
    ? departureForecast(wave, calendar.plan.releaseGroups?.[venue] ?? 1, time)
    : '<p>No automatic match departures in the coming week.</p>'
  let record = game.sim.matches.summary(venue)
  if (record && record.active === undefined)
    record = matchActivity(game.sim).find((r) => r.venue === venue)
  const enabled = calendar.plan.intensity && !calendar.plan.disabled.includes(venue)
  const preview =
    (enabled
      ? forecast
      : '<p>The programme is off. Spectators already on their way or at the venue can still return home.</p>') +
    (record ? matchReport(record, game.sim.graph) : '')
  const { totals, since, until } = game.sim.entryHistory.report(180, { origin: venue })
  if (
    until === since ||
    !(totals.admitted || totals.entry || totals.peak || totals.route || totals.access)
  )
    return preview
  const coverage = (until - since) / 60
  const link = btn(
    'zone-id/' + venue + '/entry/180',
    'Road entry · ' + (coverage < 1 ? '&lt;1' : +coverage.toFixed(1)) + ' min recorded',
    'ref',
    'Inspect up to three hours of road access for all trips from this venue',
  )
  const counts = [
    num(totals.admitted) + ' entered',
    'Peak waiting · ' + num(totals.peak),
    num(totals.entry) + (totals.entry === 1 ? ' timeout' : ' timeouts'),
  ]
  if (totals.access) counts.push(num(totals.access) + ' no access')
  if (totals.route) counts.push(num(totals.route) + ' no route')
  return (
    preview +
    `<div class="release-history">${link}<div>${counts.map((label) => '<span>' + label + '</span>').join('')}</div></div>`
  )
}

function preview(game: Game) {
  const { time, demand } = game.sim
  const calendar = demand.forecast(time)
  const waves = calendar.timeline(time, view(game).hours * 3600, game.scale)
  if (!waves.length) return '<p>No automatic or booked traffic in this period.</p>'
  const active = waves.filter((w) => w.start <= time).length
  const starts = waves.map((w) => expectedStarts(w, time, 900, game.sim.matches.summary(w.site.id)))
  const next = starts.reduce((a, b) => a + b, 0)
  const rows = waves.map((w, i) => waveRow(w, time, starts[i])).join('')
  return `<p>${dayLabel(time)} · ${clock(time)} &nbsp; ${active} active · ${num(next)} starts in the next 15 min</p>
    <div id="cal-rows" style="max-height:205px;overflow:auto">
    <table><thead style="position:sticky;top:0"><tr><th>Start</th><th style="text-align:left">Venue</th><th>Dir</th><th>Trips</th><th>+15m</th><th>Peak</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p>● Active. Trips and peak use the plan. For matches, +15m uses the crowd still at the venue. Hover for rates or select a venue to locate it.</p>`
}

function bookingForm(game: Game, b: Booking) {
  const homes = game.city.zones.filter((z) => z.use === 'housing')
  const number = (key: string, label: string, n: number, min: number, max: number) =>
    input('cal/' + key, label, n, `min="${min}" max="${max}" step="1"`)
  return `<section><h3>${b.id ? 'Edit' : 'New'} booking</h3>
    ${input('cal/name', 'Name', b.name, 'maxlength="50"')}
    ${select('cal/site', 'Venue', b.site, named(bookingSites(game)))}
    ${select('cal/home', 'Residential end', b.home ?? 0, { 0: 'Weighted by population', ...named(homes) })}
    ${select('cal/direction', 'Travel', b.direction, directions)}
    ${select('cal/repeat', 'Repeat', b.repeat, repeats)}
    ${number('day', 'First day', Math.floor(b.start / day) + 1, 1, 100000)}
    <label class="row"><span>Start time</span><input type="time" required data-field="cal/clock" value="${clock(b.start)}"></label>
    ${number('volume', 'Travellers per wave', b.volume, 1, 50000)}
    ${number('duration', 'Wave length (min)', b.duration / 60, 1, 240)}
    ${number('stay', 'Stay for return (min)', b.stay / 60, 0, 1440)}
    <p>Bookings add trips to normal activity. The city trip multiplier applies to these volumes.</p>
    ${buttons(btn('cal/save', 'Save booking', 'solid'), btn('cal/cancel', 'Cancel'))}</section>`
}

export function calendarPanel(game: Game, selected?: number) {
  const plan = game.city.calendar ?? defaults()
  const editor = view(game)
  if (editor.draft) return bookingForm(game, editor.draft)
  const venues = automatic(game)
  if (selected && venues.some((z) => z.id === selected)) editor.venue = selected
  const venue =
    venues.find((z) => z.id === editor.venue) ??
    venues.find((z) => z.use === 'stadium') ??
    venues[0]
  editor.venue = venue?.id
  const market =
    venue?.use === 'airport' &&
    game.city.markets?.find((m) => m.links.some((l) => l.kind === 'air' && l.ref === venue.id))
  const enabled = venue && plan.intensity && !plan.disabled.includes(venue.id)
  const pattern =
    venue?.use === 'stadium' && (enabled || game.sim.matches.summary(venue.id))
      ? (enabled ? departureSetting(plan.releaseGroups?.[venue.id] ?? 1) : '') +
        `<div id="cal-departures" data-venue="${venue.id}" data-minute="${Math.floor(game.sim.time / 60)}">${forecastFor(game, venue.id)}</div>`
      : ''
  const levels = {
    '0.0': 'Off',
    '0.5': 'Light',
    '1.0': 'Normal',
    '1.5': 'Busy',
    '2.0': 'Very busy',
  }
  const canBook = bookingSites(game).length && game.city.zones.some((z) => z.use === 'housing')
  const items = plan.bookings
    .map(
      (b) => `<div class="row"><span class="ell">${esc(b.name)} · ${repeats[b.repeat]}<br>
    <small>${dayLabel(b.start)} ${clock(b.start)} · ${num(b.volume)} · ${directions[b.direction]}</small></span>
    ${btn('cal/edit/' + b.id, 'Edit')}${btn('cal/remove/' + b.id, 'Remove', 'danger')}</div>`,
    )
    .join('')
  return `<section><h3>Automatic programme</h3>
    ${select('cal/intensity', 'Event intensity', plan.intensity.toFixed(1), levels)}
    ${
      venue
        ? select('cal/venue', 'Venue settings', venue.id, named(venues)) +
          (market
            ? '<p>Flight demand is set in ' +
              btn('region/' + market.id, esc(market.name), 'ref') +
              '. Bookings below add separate trips.</p>'
            : input('cal/enabled', 'Include this venue', !plan.disabled.includes(venue.id)))
        : ''
    }
    ${market ? '' : pattern || '<p>Flight banks, school bells and shows move routine trips into timed waves. Stadium matches can draw additional spectators.</p>'}
    <div class="row"><h3>Traffic forecast</h3>${tabs('cal/hours', { 24: '24 h', 72: '3 days', 168: 'Week' }, String(editor.hours))}</div>
    <div id="cal-preview">${preview(game)}</div></section>
    ${
      canBook || items
        ? `<section><h3>Bookings</h3>${items}
      ${canBook ? buttons(btn('cal/new', 'Add a fixed or recurring event')) : ''}</section>`
        : ''
    }`
}

export function calendarAction(game: Game, command: string) {
  const [, action, arg] = command.split('/')
  const editor = view(game)
  switch (action) {
    case 'hours':
      editor.hours = Number(arg)
      break
    case 'new': {
      const sites = bookingSites(game)
      const site =
        sites.find((z) => z.id === editor.venue) ??
        sites.find((z) => z.use === 'stadium') ??
        sites[0]
      editor.draft = {
        id: 0,
        site: site.id,
        name: 'Event',
        start: Math.ceil((game.sim.time + 3600) / 900) * 900,
        repeat: 'weekly',
        duration: 3600,
        stay: 5400,
        direction: 'both',
        volume: 500,
      }
      break
    }
    case 'cancel':
      editor.draft = undefined
      break
    case 'edit':
      editor.draft = structuredClone(game.city.calendar!.bookings.find((b) => b.id === Number(arg)))
      break
    case 'remove':
      game.edit((city) => {
        city.calendar!.bookings = city.calendar!.bookings.filter((b) => b.id !== Number(arg))
      })
      break
    case 'save': {
      const b = editor.draft!
      if (b.repeat === 'once' && b.start <= game.sim.time)
        throw new Error('Choose a future start for this booking.')
      game.edit((city) => {
        const plan = (city.calendar ??= defaults())
        if (!b.id) plan.bookings.push({ ...b, id: city.next++ })
        else plan.bookings = plan.bookings.map((old) => (old.id === b.id ? { ...b } : old))
      })
      editor.draft = undefined
      break
    }
  }
}

export function calendarChange(game: Game, key: string, value: string | number | boolean) {
  const field = key.split('/')[1]
  const state = view(game),
    draft = state.draft
  if (draft) {
    switch (field) {
      case 'site':
        draft.site = Number(value)
        break
      case 'home':
        draft.home = Number(value) || undefined
        break
      case 'name':
        draft.name = String(value).trim() || 'Event'
        break
      case 'volume':
        draft.volume = Number(value)
        break
      case 'duration':
      case 'stay':
        draft[field] = Number(value) * 60
        break
      case 'repeat':
        draft.repeat = value as Booking['repeat']
        break
      case 'direction':
        draft.direction = value as Booking['direction']
        break
      case 'day':
        draft.start = (Number(value) - 1) * day + (draft.start % day)
        break
      case 'clock': {
        const [h, m] = String(value).split(':').map(Number)
        draft.start = Math.floor(draft.start / day) * day + h * 3600 + m * 60
        break
      }
    }
    return false
  }
  if (field === 'venue') state.venue = Number(value)
  else
    game.edit((city) => {
      const plan = (city.calendar ??= defaults())
      if (field === 'intensity') plan.intensity = Number(value)
      if (field === 'groups')
        (plan.releaseGroups ??= {})[state.venue!] = Number(value) as ReleaseGroups
      if (field === 'enabled') {
        const venue = state.venue ?? automatic(game)[0].id
        if (value) plan.disabled = plan.disabled.filter((id) => id !== venue)
        else plan.disabled.push(venue)
      }
    })
  return true
}

export function updateCalendar(game: Game) {
  const departures = document.getElementById('cal-departures')
  const minute = String(Math.floor(game.sim.time / 60))
  if (departures && departures.dataset.minute !== minute && !departures.matches(':hover')) {
    const open = departures.querySelector('.match-parking[open]')
    departures.innerHTML = forecastFor(game, Number(departures.dataset.venue))
    if (open) departures.querySelector('.match-parking')?.setAttribute('open', '')
    departures.dataset.minute = minute
  }
  const area = document.getElementById('cal-preview')
  if (!area || area.querySelector('button:hover')) return
  const top = document.getElementById('cal-rows')?.scrollTop ?? 0
  area.innerHTML = preview(game)
  const rows = document.getElementById('cal-rows')
  if (rows) rows.scrollTop = top
}
