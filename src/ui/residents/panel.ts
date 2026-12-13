import { agentType } from './link.ts'
import type { Game } from '../../city/game.ts'
import type { Editor } from '../editor.ts'
import type { View } from '../view.ts'
import { btn, clock, esc, head, row } from '../html.ts'
import { selectPassenger } from '../../transit/editor.ts'
import type { Leg, Resident } from '../../residents/book.ts'
import type { DistrictMode } from '../../core/district-trips.ts'

const modeNames: Record<DistrictMode, string> = {
  car: 'Car',
  taxi: 'Taxi',
  scheduledBus: 'Bus',
  walk: 'Walk',
  metro: 'Metro',
  rail: 'Rail',
  mixed: 'Mixed',
  truck: 'Truck',
  bus: 'Bus',
  service: 'Service',
}
const mode = (leg: Leg) => (leg.mode ? modeNames[leg.mode] : 'Departing')
const route = (game: Game, leg: Leg) =>
  leg.lines
    ?.map((id) => esc(game.sim.transit.network.lines.get(id)?.name ?? 'Former line'))
    .join(' → ') ?? mode(leg)
const place = (game: Game, id: number) =>
  game.city.zones.find((z) => z.id === id)?.name ?? 'Former zone'
function zoneLink(game: Game, id: number) {
  const name = esc(place(game, id))
  return game.city.zones.some((z) => z.id === id) ? btn('residents/place/' + id, name, 'ref') : name
}
function minutes(leg: Leg) {
  return ((leg.end! - leg.start) / 60).toFixed(1) + ' min'
}

export function residentDirectory(game: Game, zone?: number) {
  const book = game.sim.residents
  const people = [...book.people.values()].filter(
    (p) => !zone || p.home === zone || p.site === zone,
  )
  const pinned = people.filter((p) => book.pins.includes(p.id))
  const active = people.filter((p) => p.active && !book.pins.includes(p.id))
  const resting = people
    .filter((p) => !p.active && !book.pins.includes(p.id))
    .sort((a, b) => (b.history.at(-1)?.end ?? 0) - (a.history.at(-1)?.end ?? 0))
  const entries = (title: string, list: Resident[]) =>
    list.length
      ? `<section><h3>${title} · ${list.length}</h3>` +
        list
          .map((p) => {
            const label = p.active
              ? mode(p.active) + ' → ' + esc(place(game, p.active.to))
              : p.at === p.home
                ? 'Home · ' + esc(place(game, p.home))
                : esc(place(game, p.at))
            return `<div class="row">${btn('residents/open/' + p.id, esc(p.name), 'ref')}<span class="ell">${label}</span></div>`
          })
          .join('') +
        '</section>'
      : ''
  return (
    head('Residents' + (zone ? ' · ' + place(game, zone) : ''), 'close') +
    `<section><p>These residents are sampled from local trips. Bookmark someone to see how their routine changes as you build.</p>
${game.policy.demandMinute !== undefined ? '<p>Return to live demand to resume daily routines.</p>' : ''}
${people.length ? '' : '<p>Run the city until people leave home for work, shopping or leisure.</p>'}
${zone ? btn('residents', 'All residents', 'wide') : ''}</section>` +
    entries('Bookmarked', pinned) +
    entries('Travelling now', active) +
    entries('At a destination', resting)
  )
}

export function residentDetails(game: Game, p: Resident) {
  const active = p.active
  const saved = game.sim.residents.pins.includes(p.id)
  const today = Math.floor(game.sim.time / 86400)
  const history = p.history.toReversed()
  const departures = history.filter((l) => !l.interrupted && l.from === p.home && l.to === p.site)
  const latest = departures[0],
    previous = departures[1]
  const change =
    latest && previous && route(game, latest) !== route(game, previous)
      ? `<p>Last two trips to ${esc(place(game, p.site))} · ${route(game, previous)} (${minutes(previous)}) → ${route(game, latest)} (${minutes(latest)})</p>`
      : ''
  const lines = history
    .map((l) => {
      const age = today - Math.floor(l.start / 86400)
      const date = age === 0 ? 'Today' : age === 1 ? 'Yesterday' : age + ' days ago'
      return `<tr><td>${date}<br>${clock(l.start)}</td><td>${zoneLink(game, l.to)}<br>${l.mode ? route(game, l) : 'No route'}</td><td>${l.interrupted ? 'Interrupted' : minutes(l)}</td></tr>`
    })
    .join('')
  return (
    head(p.name, 'close') +
    `<section>
<div class="buttons">${btn('residents', 'All residents')}${btn('residents/pin/' + p.id, saved ? 'Remove bookmark' : 'Bookmark', saved ? 'on' : '')}</div>
${row('Home', zoneLink(game, p.home))}${row(p.routine, zoneLink(game, p.site))}
${row('Usual departure', clock(p.usual))}
</section><section>
${
  active
    ? row(mode(active) + ' · ' + clock(active.start), zoneLink(game, active.to)) +
      (active.lines ? row('Via', route(game, active)) : '') +
      (active.agent
        ? btn(
            'residents/follow/' + p.id,
            'Follow trip',
            'solid wide',
            'Centre the map on this traveller',
          )
        : '<p>Waiting to enter the network.</p>')
    : row('Now at', zoneLink(game, p.at))
}
${change}</section><section><h3>Recent journeys</h3>
${lines ? `<table><thead><tr><th>Left</th><th>To · via</th><th>Duration</th></tr></thead><tbody>${lines}</tbody></table>` : '<p>The first journey is in progress.</p>'}</section>`
  )
}

export function residentAction(
  command: string,
  game: Game,
  v: View,
  editor: Editor,
  dialog: HTMLDialogElement,
  show: (key: string, html: string) => void,
  render: () => void,
) {
  const [, action, arg] = command.split('/')
  const id = Number(arg)
  const book = game.sim.residents,
    p = book.people.get(id)
  if (action === 'place') {
    dialog.close()
    editor.inspect({ type: 'zone', id }, true)
    return
  }
  if (action === 'zone' || !p) {
    show('residents', residentDirectory(game, action === 'zone' ? id : undefined))
    dialog.scrollTop = 0
    return
  }
  if (action === 'pin')
    book.pins = book.pins.includes(id) ? book.pins.filter((k) => k !== id) : [...book.pins, id]
  const leg = p.active
  if (action === 'follow' && leg?.agent) {
    const type = agentType(leg)
    dialog.close()
    v.zoom = Math.max(0.85, v.zoom)
    if (type === 'passenger') selectPassenger(game, v, leg.agent)
    else editor.inspect({ id: leg.agent, type })
    v.follow = true
    v.dirty = true
    render()
    return
  }
  show('residents', residentDetails(game, p))
  if (action !== 'pin') dialog.scrollTop = 0
}
