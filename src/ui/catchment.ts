import { reach, type Reach, type ReachPlan } from '../city/reach.ts'
import { accessSearchMetres, type Pattern } from '../transit/network.ts'
import { speed } from '../walk/network.ts'
import { feeSeconds } from '../mobility/model.ts'
import { districtParking } from '../transit/planner.ts'
import type { Game } from '../city/game.ts'
import type { View } from './view.ts'
import type { Zone } from '../core/model.ts'
import { btn, clock, esc, head, metres, num, row, tabs } from './html.ts'

const modes = { best: 'Any', car: 'Car', transit: 'Transit', walk: 'Walk' }
export type AccessMode = keyof typeof modes
const colours = ['#19746f', '#72b6ac', '#cb8948', '#acb4ba', '#203747'] as const
const format = (t?: number) => (t === undefined ? '—' : (t / 60).toFixed(1))
const difference = (t: number) => (t > 0 && t < 3 ? '&lt;0.1' : format(t))

// Choose the fastest mode separately at each entrance before counting people.
// Car access uses a common district estimate for every entrance.
function entranceCost(trips: Reach, sample: Reach, mode: AccessMode) {
  if (mode === 'car') return trips.car ?? Infinity
  if (mode === 'best')
    return Math.min(trips.car ?? Infinity, sample.walk ?? Infinity, sample.transit ?? Infinity)
  return sample[mode] ?? Infinity
}

function split(trips: Reach, mode: AccessMode, minutes: number) {
  const samples = mode === 'car' ? [trips] : (trips.entrances ?? [trips])
  const counts = {
    total: samples.length,
    within: 0,
    over: 0,
    missing: 0,
    closest: Infinity,
    first: Infinity,
    last: 0,
  }
  function count(value: number, weight: number) {
    if (!weight) return
    if (!Number.isFinite(value)) {
      counts.missing += weight
      return
    }
    counts.first = Math.min(counts.first, value)
    counts.last = Math.max(counts.last, value)
    if (value <= minutes * 60) counts.within += weight
    else {
      counts.over += weight
      counts.closest = Math.min(counts.closest, value)
    }
  }
  const share = trips.carShare ?? 1
  for (const sample of samples) {
    const cost = entranceCost(trips, sample, mode)
    if (mode === 'best' || mode === 'car') {
      count(cost, share)
      count(
        mode === 'best' ? Math.min(sample.walk ?? Infinity, sample.transit ?? Infinity) : Infinity,
        1 - share,
      )
    } else count(cost, 1)
  }
  return counts
}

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
  fee = 0
  full = false
  mobility = false
  patterns: Pattern[] = []
  stops = new Map<number, string>()
  walking = true
  residents = 0
  names = new Map<number, string>()
  private fastest = new Map<number, number>()
  homes: { id: number; residents: number; trips: Reach }[] = []
  trips: Map<number, Reach>

  constructor(zones: Zone[], target: number, time: number, trips: Map<number, Reach>) {
    this.time = time
    this.parking = districtParking(zones.find((z) => z.id === target)!)
    this.target = target
    this.trips = trips
    for (const zone of zones) {
      this.names.set(zone.id, zone.name)
      if (zone.id === target) continue
      const trip = trips.get(zone.id)!
      const any = (trip.entrances ?? [trip])
        .map((sample) => entranceCost(trip, sample, 'best'))
        .filter(Number.isFinite)
        .sort((a, b) => a - b)
      this.fastest.set(zone.id, any[Math.floor(any.length / 2)] ?? Infinity)
      if (zone.use !== 'housing' || !zone.occupied) continue
      this.homes.push({ id: zone.id, residents: zone.occupied, trips: trip })
      this.residents += zone.occupied
    }
    this.homes.sort((a, b) => b.residents - a.residents)
  }

  coverage() {
    const total = { best: 0, car: 0, transit: 0, walk: 0 }
    for (const mode of Object.keys(modes) as AccessMode[]) {
      for (const home of this.homes) {
        const counts = split(home.trips, mode, this.minutes)
        total[mode] += (home.residents * counts.within) / counts.total
      }
      total[mode] = Math.round(total[mode])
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

  estimate(id: number) {
    return this.mode === 'best'
      ? this.fastest.get(id)!
      : (this.trips.get(id)![this.mode] ?? Infinity)
  }

  band(id: number) {
    if (id === this.target) return 4
    const value = this.estimate(id)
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
  type Item = { id: number; residents: number; closest?: number }
  const over: Item[] = [],
    unavailable: Item[] = []
  for (const { id, residents, trips } of homes) {
    const counts = split(trips, mode, minutes)
    if (counts.over)
      over.push({
        id,
        residents: (residents * counts.over) / counts.total,
        closest: counts.closest,
      })
    if (counts.missing)
      unavailable.push({ id, residents: (residents * counts.missing) / counts.total })
  }
  over.sort((a, b) => a.closest! - b.closest!)
  unavailable.sort((a, b) => b.residents - a.residents)
  const table = (items: Item[], heading: string, ordering: string) => {
    if (!items.length) return ''
    const residents = items.reduce((sum, home) => sum + home.residents, 0)
    const rows = items.slice(0, 5).map((home) => {
      const name = names.get(home.id)!
      const button = btn('reach-origin/' + home.id, esc(name), 'ref', 'Compare modes from ' + name)
      const delta = (home.closest ?? Infinity) - minutes * 60
      return `<tr><td>${button}</td><td>${num(home.residents)}</td>${Number.isFinite(delta) ? '<td>' + difference(delta) + '</td>' : ''}</tr>`
    })
    return `<h3>${heading} · ${num(residents)} residents</h3>
      <table><thead><tr><th>${ordering}</th><th>Residents</th>${items === over ? '<th>Min over</th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table>`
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
  return `<h3>Transit · weighted min</h3>
    ${row('Walk to first stop', metres(plan.accessMetres))}
    ${legs.join('')}
    ${row('Walk from last stop', metres(plan.egressMetres))}
    ${row('All walks incl. transfers', format(plan.walk))}
    ${row('Expected wait', format(plan.wait))}
    ${row('Aboard', format(plan.ride))}
    ${plan.reliability ? row('Reliability', format(plan.reliability)) : ''}
    ${plan.transfers ? row('Transfer penalty', format(plan.transfers)) : ''}`
}

function noService(r: Reach) {
  const reasons = {
    from: 'No served stop within ' + metres(accessSearchMetres) + ' on foot from the origin.',
    to: 'No served stop within ' + metres(accessSearchMetres) + ' on foot of the destination.',
    unavailable:
      'No connecting departure with up to two transfers. Check line hours and interchange links.',
    shorter: 'The walks to and from the stops cover at least as much ground as a direct walk.',
  }
  return (
    '<p><b>Transit</b> · ' +
    (r.transitGap
      ? reasons[r.transitGap]
      : 'No usable lines. Check line status and restrictions.') +
    '</p>'
  )
}

function comparison(report: Catchment) {
  const { mode, origin, minutes, names } = report
  if (origin === undefined) return '<p>Select an origin on the map or in the lists below.</p>'
  const r = report.trips.get(origin)!
  const delta = report.estimate(origin) - minutes * 60
  const counts = split(r, mode, minutes)
  const range =
    counts.first < counts.last
      ? ' · ' + format(counts.first) + '–' + format(counts.last) + ' min'
      : ''
  const doors =
    report.mobility && r.carShare !== undefined && (mode === 'car' || mode === 'best')
      ? `<p>Car available to ${Math.round(100 * r.carShare)}% of residents · ${Math.round((100 * counts.within) / counts.total)}% within limit</p>`
      : counts.total > 1
        ? `<p>${counts.within} of ${counts.total} entrances within limit${range}</p>`
        : ''
  const status = !Number.isFinite(delta)
    ? report.missing
    : delta === 0
      ? 'At the limit'
      : difference(Math.abs(delta)) + ' min ' + (delta > 0 ? 'over' : 'under') + ' the limit'
  return `<div class="row">${btn('zone-id/' + origin, esc(names.get(origin)), 'ref')}${btn('reach/swap', 'Reverse trip', '', 'Recalculate with this origin as the destination')}</div>
    <table><thead><tr><th>Car</th><th>Transit</th><th>Walk</th></tr></thead><tbody><tr><td>${format(r.car)}</td><td>${format(r.transit)}</td><td>${format(r.walk)}</td></tr></tbody></table>
    <p>${modes[mode]} · ${status}</p>
    ${doors}
    ${mode === 'walk' && r.walk !== undefined ? row('Walk distance', metres((r.walk * speed) / 1.7)) : ''}
    ${mode === 'transit' || mode === 'best' ? (r.transitPlan ? journey(report, r.transitPlan) : noService(r)) : ''}`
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
      <p>Of ${num(residents)} residents, split evenly across home entrances. Any counts each person once.</p>
      ${mode === 'car' || mode === 'best' ? `<p>${report.full ? 'No destination parking available. ' : ''}Car costs include ${format(report.parking)} min for parking.${report.fee ? ' Of this, ' + format(report.fee) + ' min is the fee.' : ''}${report.parking > minutes * 60 ? ' Parking alone exceeds the selected limit.' : ''}</p>` : ''}
      ${report.mobility ? '<p>Coverage includes the chance of having a car. Times assume access to the selected mode and an available space at departure. Taxis and park and ride are excluded.</p>' : ''}
      ${mode === 'transit' ? '<p>Only departures available after the walk count. Closed services remain visible on the map.</p>' : ''}
      <h3>Origin comparison · weighted min</h3>
      ${comparison(report)}
      ${outside(report)}
      <p>Map colours and times use the median available trip to any destination entrance. Car times apply across each district. Districts without entrances use a representative point.</p>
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
    if (game.city.mobility) {
      next.mobility = true
      next.fee = feeSeconds(game.city, district)
      next.parking += next.fee
      next.full =
        district.use !== 'housing' &&
        game.sim.mobility.occupied(target) >= game.sim.mobility.spaces(game.city, district)
    }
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
