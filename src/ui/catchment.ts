import { reach, type Reach, type ReachPlan } from '../city/reach.ts'
import type { Pattern } from '../transit/network.ts'
import { districtParking } from '../transit/planner.ts'
import type { Game } from '../city/game.ts'
import type { View } from './view.ts'
import type { Zone } from '../core/model.ts'
import { btn, clock, esc, head, num, row, tabs } from './html.ts'

const modes = { best: 'Any', car: 'Car', transit: 'Transit', walk: 'Walk' }
export type AccessMode = keyof typeof modes
const colours = ['#19746f', '#72b6ac', '#cb8948', '#acb4ba', '#203747'] as const
const cost = (r: Reach, mode: AccessMode) =>
  mode === 'best'
    ? Math.min(r.car ?? Infinity, r.walk ?? Infinity, r.transit ?? Infinity)
    : (r[mode] ?? Infinity)
const format = (t?: number) => (t === undefined ? '—' : (t / 60).toFixed(1))

// Keep the origin populations and travel costs from the same instant while
// the player compares modes, even when the simulation continues to run.
export class Catchment {
  target: number
  time: number
  mode: AccessMode = 'best'
  minutes = 30
  origin?: number
  camera?: Pick<View, 'x' | 'y' | 'zoom'>
  parking: number
  patterns: Pattern[] = []
  stops = new Map<number, string>()
  walking = true
  residents = 0
  names = new Map<number, string>()
  homes: { id: number; residents: number; trips: Reach }[] = []
  trips: Map<number, Reach>

  constructor(zones: Zone[], target: number, time: number, trips: Map<number, Reach>) {
    this.time = time
    this.parking = districtParking(zones.find((z) => z.id === target)!)
    this.target = target
    this.trips = trips
    for (const zone of zones) {
      this.names.set(zone.id, zone.name)
      if (zone.id === target || zone.use !== 'housing' || !zone.occupied) continue
      this.homes.push({ id: zone.id, residents: zone.occupied, trips: trips.get(zone.id)! })
      this.residents += zone.occupied
    }
    this.homes.sort((a, b) => b.residents - a.residents)
  }

  coverage() {
    const total = { best: 0, car: 0, transit: 0, walk: 0 }
    for (const mode of Object.keys(modes) as AccessMode[]) {
      for (const home of this.homes)
        if (cost(home.trips, mode) <= this.minutes * 60) total[mode] += home.residents
    }
    return total
  }

  get missing() {
    return this.mode === 'walk' ? (this.walking ? 'No walk ≤4 km' : 'Walking disabled') : 'No route'
  }

  get legend(): [string, string][] {
    const m = this.minutes
    return [
      [colours[0], '≤' + m / 2 + ' min'],
      [colours[1], m / 2 + '–' + m + ' min'],
      [colours[2], '>' + m + ' min'],
      [colours[3], this.missing],
      [colours[4], 'Destination'],
    ]
  }

  band(id: number) {
    if (id === this.target) return 4
    const value = cost(this.trips.get(id)!, this.mode)
    if (!Number.isFinite(value)) return 3
    return value <= 30 * this.minutes ? 0 : value <= 60 * this.minutes ? 1 : 2
  }

  colour(id: number) {
    return colours[this.band(id)]
  }

  hint(id: number) {
    const name = this.names.get(id)
    if (id === this.target) return 'To ' + name
    const r = this.trips.get(id)!
    return (
      name +
      ' · Car ' +
      format(r.car) +
      ' · Transit ' +
      format(r.transit) +
      ' · Walk ' +
      format(r.walk) +
      ' · weighted min'
    )
  }
}

function outside(report: Catchment) {
  const { minutes, mode, homes, names } = report
  const over = homes.filter((home) => report.band(home.id) === 2)
  const unavailable = homes.filter((home) => report.band(home.id) === 3)
  over.sort((a, b) => cost(a.trips, mode) - cost(b.trips, mode))
  const table = (items: typeof homes, heading: string, ordering: string) => {
    if (!items.length) return ''
    const residents = items.reduce((sum, home) => sum + home.residents, 0)
    const rows = items.slice(0, 5).map((home) => {
      const name = names.get(home.id)!
      const button = btn('reach-origin/' + home.id, esc(name), 'ref', 'Compare modes from ' + name)
      const delta = cost(home.trips, mode) - minutes * 60
      return `<tr><td>${button}</td><td>${num(home.residents)}</td>${Number.isFinite(delta) ? '<td>+' + format(delta) + '</td>' : ''}</tr>`
    })
    return `<h3>${heading} · ${num(residents)} residents</h3>
      <table><thead><tr><th>${ordering}</th><th>Residents</th>${items === over ? '<th>Over (min)</th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table>`
  }
  return (
    table(over, 'Over limit', 'Closest origins') +
    table(unavailable, report.missing, 'Largest origins')
  )
}

function journey(report: Catchment, plan: ReachPlan) {
  const legs = plan.legs.map((leg) => {
    const line = report.patterns.find((p) => p.line.id === leg.line)!.line
    return `<div class="access-leg"><b>${esc(line.name)}</b> · ${esc(report.stops.get(leg.from))} → ${esc(report.stops.get(leg.to))}</div>`
  })
  return `<h3>Transit · weighted min</h3>${legs.join('')}
    ${row('Access and transfer walks', format(plan.walk))}
    ${row('Expected wait', format(plan.wait))}
    ${row('Aboard', format(plan.ride))}
    ${plan.transfers ? row('Transfer penalty', format(plan.transfers)) : ''}`
}

function comparison(report: Catchment) {
  const { mode, origin, minutes, names } = report
  if (origin === undefined) return '<p>Select an origin on the map or in the lists below.</p>'
  const r = report.trips.get(origin)!
  const delta = cost(r, mode) - minutes * 60
  const status = Number.isFinite(delta)
    ? format(Math.abs(delta)) + ' min ' + (delta > 0 ? 'over' : 'under') + ' the limit'
    : report.missing
  return `<div class="row">${btn('zone-id/' + origin, esc(names.get(origin)), 'ref')}${btn('reach/swap', 'Reverse trip', '', 'Recalculate with this origin as the destination')}</div>
    <table><thead><tr><th>Car</th><th>Transit</th><th>Walk</th></tr></thead><tbody><tr><td>${format(r.car)}</td><td>${format(r.transit)}</td><td>${format(r.walk)}</td></tr></tbody></table>
    <p>${modes[mode]} · ${status}</p>
    ${r.transitPlan && (mode === 'transit' || mode === 'best') ? journey(report, r.transitPlan) : ''}`
}

export function catchmentPanel(report: Catchment) {
  const { target, time, minutes, mode, residents, names } = report
  const total = report.coverage()
  const rows = (Object.keys(modes) as AccessMode[])
    .map((key) => {
      const share = residents ? (100 * total[key]) / residents : 0
      return `<tr class="${key === mode ? 'access-mode' : ''}"><td>${modes[key]}</td><td><div class="coverage-bar"><i style="width:${share}%"></i></div></td><td>${num(total[key])}</td><td>${residents ? share.toFixed(1) + '%' : '—'}</td></tr>`
    })
    .join('')
  return (
    head('Destination access', 'reach/close') +
    `
    <section class="access">
      <div class="row"><b>To ${esc(names.get(target))}</b>${btn('reach/refresh', 'Refresh', '', 'Recalculate for current traffic and departures')}</div>
      <p>Snapshot at ${clock(time)} · weighted minutes</p>
      ${tabs('reach-mode', modes, mode)}
      ${tabs('reach-minutes', { 15: '15 min', 30: '30 min', 45: '45 min', 60: '60 min' }, String(minutes))}
      <h3>Residents within ${minutes} min</h3>
      <table><tbody>${rows}</tbody></table>
      <p>Of ${num(residents)} residents in other districts. Each person counts once under Any.</p>
      <p>Car costs include ${format(report.parking)} min for parking.${report.parking > minutes * 60 ? ' Parking alone exceeds the selected limit.' : ''}</p>
      ${mode === 'transit' ? '<p>Lines include services outside their operating hours. Only available trips count.</p>' : ''}
      <h3>Origin comparison · weighted min</h3>
      ${comparison(report)}
      ${outside(report)}
      <p>Walking, waiting and transfers have extra weight. A dash means no route under the current settings.</p>
      <div class="buttons">${btn('reach/close', 'Back to district')}${btn('help/access', 'Model details')}</div>
    </section>`
  )
}

export function accessAction(game: Game, v: View, action: string, arg: string) {
  const previous = v.catchment
  if (action === 'reach-mode') previous!.mode = arg as AccessMode
  else if (action === 'reach-minutes') previous!.minutes = Number(arg)
  else if (action === 'reach-origin') previous!.origin = Number(arg)
  else if (arg === 'close') {
    if (previous?.camera) {
      v.zoom = previous.camera.zoom
      v.center(previous.camera)
    }
    v.catchment = undefined
  } else {
    const target = arg === 'swap' ? previous!.origin! : v.selection!.id
    const district = game.city.zones.find((z) => z.id === target)!
    const patterns = game.sim.transit.network.inspectionPatterns()
    const trips = reach(game.city, game.sim, district, patterns)
    const next = new Catchment(game.city.zones, target, game.sim.time, trips)
    next.walking = !!game.city.walk?.enabled && (game.city.walk.share ?? 1) > 0
    next.stops = new Map([...game.sim.transit.network.stops].map(([id, stop]) => [id, stop.name]))
    next.patterns = patterns
    next.camera = previous?.camera ?? { x: v.x, y: v.y, zoom: v.zoom }
    if (previous) {
      next.mode = previous.mode
      next.minutes = previous.minutes
      next.origin = arg === 'swap' ? previous.target : previous.origin
    } else v.fit(game)
    v.selection = { type: 'zone', id: target }
    v.intent = 'off'
    v.catchment = next
  }
  v.dirty = true
}
