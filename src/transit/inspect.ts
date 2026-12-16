import { mapMode, modeStops } from './filter.ts'
import { residentLink } from '../ui/residents/link.ts'
import { periods } from './activity.ts'
import type { Game } from '../city/game.ts'
import type { View } from '../ui/view.ts'
import type { Car } from '../core/driving.ts'
import type { Point } from '../core/model.ts'
import { distance, length, project } from '../core/geometry.ts'
import { endpoint } from '../core/external.ts'
import { btn, clock, esc, head, metres, num, row, tabs } from '../ui/html.ts'
import { block, section, ell, table } from './components.ts'
import type { TransitNetwork } from './network.ts'
import { grouped } from './intent.ts'
import { editing, selectPassenger } from './editor.ts'
import { platformHit, trainCars } from './rail.ts'
import { busCars } from './render.ts'
import type { Intent, Line, PassengerPhase, Rider, RunFrame, TransitFrame } from './model.ts'
import { drawIntent, drawJourney } from './overlay.ts'
import { parkingSeconds, walkEnd, walkerPoint, walkingPath } from './walking.ts'
import { stock } from './running.ts'
import { speed } from '../walk/network.ts'

export { selectPassenger as inspectPassenger }

export function transitWalkerHit(game: Game, v: View, p: Point) {
  if (!v.vehicles || v.zoom < 0.2 || (v.tool !== 'transit' && v.layer !== 'network')) return
  const frame = game.sim.transit.frame()
  let best = 5,
    index = -1
  for (let i = 0; i < frame.walkerIds.length; i++) {
    const point = walkerPoint(frame, i, game.sim.time + v.fraction)
    const gap = distance(point, p) * v.zoom
    if (gap < best) {
      best = gap
      index = i
    }
  }
  if (index >= 0) return { id: frame.walkerIds[index], distance: best }
}

function nearestService(game: Game, v: View, point: Point) {
  const { network } = game.sim.transit
  let best = 6 / v.zoom,
    closest: number | undefined
  function consider(path: Point[], id: number) {
    const gap = project(path, point).distance
    if (gap < best) {
      closest = id
      best = gap
    }
  }
  const mode = mapMode(editing(game))
  for (const pattern of network.patterns.values()) {
    if (mode && pattern.line.mode !== mode) continue
    if (pattern.line.mode === 'bus') {
      for (const path of pattern.paths)
        for (const id of path) consider(game.sim.graph.edges.get(id)!.road.points, pattern.line.id)
    } else if (pattern.direction === 1) {
      for (const track of pattern.tracks) consider(track, pattern.line.id)
    }
  }
  return closest
}

export function transitInspect(game: Game, v: View, p: Point) {
  const active = v.tool === 'transit'
  if (!game.city.transit || (!active && (v.layer !== 'network' || !v.vehicles))) return false
  if (active) {
    const hit = transitWalkerHit(game, v, p)
    if (hit) {
      selectPassenger(game, v, hit.id)
      return true
    }
  }
  const { network } = game.sim.transit
  const frame = game.sim.transit.frame()
  const editor = editing(game)
  const mode = active ? mapMode(editor) : undefined
  const visibleStops = modeStops(network, mode)
  let stop: number | undefined, run: number | undefined
  let best = (active ? 10 : 6) / v.zoom
  for (const s of network.stops.values()) {
    if (visibleStops && !visibleStops.has(s.id)) continue
    if (
      !active &&
      !s.platform &&
      !network.serves.get(s.id)?.some((pattern) => pattern.line.mode !== 'bus')
    )
      continue
    const gap = v.zoom > 0.24 && platformHit(s, p, network.serves.get(s.id)) ? 0 : distance(p, s)
    if (gap < best) {
      stop = s.id
      best = gap
    }
  }
  const buses =
    v.vehicles && active && (!mode || mode === 'bus') ? busCars(game, frame.runs) : undefined
  const focus = active
    ? (frame.runs.find((r) => r.id === editor.run)?.line ?? editor.line)
    : undefined
  if (v.vehicles)
    for (const r of frame.runs) {
      if (focus && r.line !== focus) continue
      const pattern = network.patterns.get(r.line * r.direction)
      if (!pattern || (mode && pattern.line.mode !== mode)) continue
      if (pattern.line.mode === 'bus') {
        if (!active) continue
        const car = buses?.get(r.id)
        const point = car ? v.locate(game, car) : network.stops.get(pattern.stops[r.index])!
        if (distance(p, point) < 8 / v.zoom) {
          run = r.id
          break
        }
      } else {
        const cars = trainCars(pattern, r, game.sim.time + v.fraction)
        const hit = cars.some((c) => {
          const dx = p.x - c.point.x,
            dy = p.y - c.point.y
          const along = Math.abs(dx * Math.cos(c.angle) + dy * Math.sin(c.angle))
          const across = Math.abs(dy * Math.cos(c.angle) - dx * Math.sin(c.angle))
          return along <= c.length / 2 + 3 / v.zoom && across <= Math.max(2, 5 / v.zoom)
        })
        if (hit) {
          run = r.id
          break
        }
      }
    }
  const line = active && !run && !stop ? nearestService(game, v, p) : undefined
  if (!run && !stop && !line) return false
  game.sim.transit.watch()
  if (!active) {
    v.reset()
    v.tool = 'transit'
  }
  editor.placing = editor.draft = editor.endpoint = undefined
  if (!mode && (line || run)) editor.mode = undefined
  editor.run = run
  editor.stop = run ? undefined : stop
  editor.section = undefined
  editor.line = line
  editor.page = run || line ? 'lines' : 'stops'
  return true
}

const minutes = (s: number) => (s < 60 ? num(s) + ' s' : (s / 60).toFixed(1) + ' min')
const phases: Record<PassengerPhase, string> = {
  driving: 'Driving to station',
  pickup: 'Collecting car',
  homebound: 'Driving home',
  parking: 'Parking',
  access: 'Walking to station',
  waiting: 'Waiting to board',
  onboard: 'On board',
  transfer: 'Changing lines',
  egress: 'Final walk',
  arrived: 'Arrived',
  lost: 'Journey interrupted',
}
const observe = (id: number) =>
  btn(
    'tx/passenger/' + id,
    'Inspect passenger ' + id,
    'wide',
    'Keep this passenger selected across walks, transfers and vehicle changes',
  )

export function passengerDetail(game: Game, frame: TransitFrame, id: number) {
  const { watched, time } = frame
  const title = head('Passenger ' + id, '')
  if (!watched || watched.id !== id) return title + '<section>Locating passenger…</section>'
  const { phase, rider: r } = watched
  if (!r) return title + '<section>This passenger is no longer travelling.</section>'
  const { network } = game.sim.transit
  const leg = r.legs[r.leg]
  const elapsed = (phase === 'arrived' ? r.ready : time) - r.start
  const wait = r.wait + (phase === 'waiting' ? time - r.ready : 0)
  const run = frame.runs.find((run) => run.id === watched.run)
  const returning = phase === 'egress' && r.pickup
  const details = [
    residentLink(game, 'passenger', id),
    row('Status', returning ? 'Walking to car' : phases[phase]),
  ]
  if (phase !== 'lost')
    details.push(row('Elapsed', minutes(elapsed)), row('Platform waits', minutes(wait)))
  if (phase === 'access' || phase === 'transfer' || phase === 'egress') {
    const path = walkingPath(network, r, r.leg)
    const remaining = Math.max(0, walkEnd(r) - time)
    if (path) {
      const total = length(path)
      details.push(
        row('Walked', metres(Math.max(0, total - remaining * speed)) + ' / ' + metres(total)),
      )
    }
    details.push(
      row(
        returning ? 'To car' : phase === 'egress' ? 'To destination' : 'To platform',
        minutes(remaining),
      ),
    )
  }
  if (phase === 'pickup') details.push(row('Pickup remaining', minutes(r.ready - time)))
  if (leg && phase !== 'lost') {
    const at = phase === 'onboard' ? leg.to : leg.from
    details.push(
      row('Line', lineLink(network, leg.line)),
      row(phase === 'onboard' ? 'Alighting at' : 'Boarding at', stopLink(network, at)),
    )
  }
  if (watched.ahead !== undefined) details.push(row('Ahead in this queue', num(watched.ahead)))
  if (run)
    details.push(
      row('On board', num(run.load) + ' / ' + num(network.lines.get(run.line)!.capacity)),
    )
  if (phase !== 'lost')
    details.push(`<div class="buttons">
    ${btn('tx/find-passenger', 'Locate', '', 'Centre the map on this passenger')}
    ${run ? btn('tx/run/' + run.id, 'Vehicle ' + run.id) : leg ? btn('tx/stop/' + leg.from, 'Station', '', 'Inspect this boarding station') : ''}</div>`)
  return (
    title + '<section>' + details.join('') + '</section>' + head('Journey', '') + itinerary(game, r)
  )
}
export function lineLink(network: TransitNetwork, id: number) {
  const line = network.lines.get(id)
  return line ? btn('tx/line/' + id, esc(line.name), 'ref') : 'Former line'
}

function stopLink(network: TransitNetwork, id: number) {
  const stop = network.stops.get(id)
  return stop ? btn('tx/stop/' + id, esc(stop.name), 'ref') : 'Former stop'
}

function placeLink(game: Game, id: number) {
  const name = endpoint(game.city, id)
  if (id < 0 && name && game.city.markets?.some((m) => m.id === -id))
    return btn('region/' + -id, esc(name), 'ref')
  return name ? btn(id < 0 ? 'node-id/' + -id : 'zone-id/' + id, esc(name), 'ref') : 'Former zone'
}

export function journeyTitle(game: Game, r: Rider) {
  return `<h3>${placeLink(game, r.source)} → ${placeLink(game, r.destination)}</h3>`
}

export function itinerary(game: Game, r: Rider) {
  const { network } = game.sim.transit
  const stop = (id: number) => stopLink(network, id)
  const first = r.boundary?.inbound ? 'Enter at' : r.parkingNode ? 'Drive and park' : 'Walk'
  const legs = r.legs
    .map((leg, i) => {
      const path =
        row(i ? 'Transfer' : first, stop(leg.from)) +
        (!i && r.boundary?.inbound
          ? ''
          : row(
              i ? 'Change time' : r.parkingNode ? 'Park and walk' : 'Access walk',
              minutes(leg.walk),
            ))
      const pattern = network.patterns.get(leg.line * leg.direction)
      const via = pattern?.line.loop
        ? row('Loop via', stop(pattern.stops[pattern.stops.indexOf(leg.from) + 1]))
        : ''
      return path + via + row(lineLink(network, leg.line) + ' →', stop(leg.to))
    })
    .join('')
  let final =
    r.boundary && !r.boundary.inbound
      ? row('Continue to', placeLink(game, r.destination))
      : row('Final walk', minutes(r.egress))
  if (r.pickup) {
    final =
      row('Walk to car', minutes(Math.max(0, r.egress - parkingSeconds))) +
      row('Collect car', stop(r.pickup.stop) + ' · ' + parkingSeconds + ' s') +
      row('Drive home', placeLink(game, r.destination))
    if (r.drive) final += row('Drive time', minutes(r.drive))
    else if (r.leg < r.legs.length || !game.sim.transit.frame().access[r.id])
      final += '<p>Dashed blue shows a possible drive from the station.</p>'
  }
  return `<section>${journeyTitle(game, r)}
    ${row(esc(r.purpose) + ' · start', clock(r.start))}${r.market && !r.boundary ? row('Flight market', placeLink(game, -r.market)) : ''}${legs}
    ${final}
    </section>`
}

export function manifest(
  game: Game,
  intent: Intent | undefined,
  scope: 'stop' | 'run' | 'line',
  editor = editing(game),
) {
  const { network } = game.sim.transit
  const { group, endpoint: selection, window, line } = editor
  const minutes = scope === 'run' ? undefined : window
  const origins = group === 'origins'
  let switcher = tabs('tx/group', { origins: 'Origins', destinations: 'Destinations' }, group)
  if (scope !== 'run') {
    const controls = [0, ...periods].map((value) =>
      btn(
        'tx/window/' + (value || 'live'),
        value ? (value < 60 ? value + 'm' : value / 60 + 'h') : 'Live',
        value === (minutes ?? 0) ? 'on' : '',
        value
          ? 'Boardings over the past ' + value + ' minutes'
          : scope === 'line'
            ? 'Riders aboard this line now'
            : 'Riders waiting at this stop now',
      ),
    )
    switcher += '<div class="tabs tx-period">' + controls.join('') + '</div>'
  }
  if (minutes) {
    const frame = game.sim.transit.frame()
    const since = game.sim.transit.state.boardings?.since
    const duration =
      scope === 'line' && line
        ? (frame.activity[line]?.[minutes]?.seconds ?? 0)
        : since === undefined
          ? 0
          : frame.time - since
    const partial =
      duration > 0 && duration < minutes * 60
        ? ' History starts at ' + clock(frame.time - duration) + '.'
        : ''
    const where = scope === 'stop' ? 'at this stop' : 'on this line in both directions'
    switcher +=
      '<p class="tx-note">Each boarding ' +
      where +
      ' counts once, including transfers. ' +
      (group === 'origins'
        ? 'A marks the origin and + marks the boarding stop.'
        : 'B marks the destination. Alighting stops and transfers follow the plan at boarding.') +
      partial +
      '</p>'
  }

  const entries = (data: Record<number, number>) => Object.entries(data).sort((a, b) => b[1] - a[1])
  const empty = {
    stop: 'No passengers waiting at this stop.',
    run: 'No passengers aboard.',
    line: 'No passengers on board. Open Demand for earlier trip choices.',
  }
  if (!intent) return switcher + section(minutes ? 'No boarding history yet.' : empty[scope])
  const { endpoints, stops, connections, rider, selected } = grouped(intent, group, selection)
  const places = entries(endpoints)
  if (!places.length)
    return switcher + section(minutes ? 'No boardings in this period.' : empty[scope])
  const total = places.reduce((sum, [, n]) => sum + n, 0)
  const bars = (data: [string, number][], place: boolean) => {
    const rows = data
      .map(([key, n]) => {
        const id = Number(key)
        const name = place ? endpoint(game.city, id) : network.stops.get(id)?.name
        const command = place ? (origins ? 'tx/origin/' : 'tx/destination/') : 'tx/locate/'
        const label = name ? `<span class="ell">${esc(name)}</span>` : 'Removed'
        const colour = !place ? '#59686e' : origins ? '#167466' : '#30718c'
        const bar = `<svg style="filter:var(--drawing,none)" width="76" height="8" aria-hidden="true"><rect width="76" height="8" fill="#e6ebed"/>
        <rect width="${(76 * n) / total}" height="8" fill="${colour}"/></svg>`
        const style = place && selected === id ? 'flat on' : 'flat'
        return `<tr><td>${name ? btn(command + key, label, style, name) : label}</td>
        <td>${bar}</td><td>${num(n)}</td><td>${n * 100 < total ? '&lt;1' : Math.round((100 * n) / total)}%</td></tr>`
      })
      .join('')
    return `<div class="tx-intent"><table><tbody>${rows}</tbody></table></div>`
  }
  const transfers = entries(connections)
  const transferTable = transfers.length
    ? block(
        origins ? 'Previous line' : minutes ? 'Planned transfer' : 'Next transfer',
        table(
          ['Line', minutes ? 'Boardings' : 'Riders'],
          transfers.map(([id, n]) => {
            const line = network.lines.get(Number(id))
            return [
              line ? btn('tx/line/' + id, ell(line.name), 'flat', line.name) : 'Removed',
              num(n),
            ]
          }),
        ),
      )
    : ''
  const example = minutes
    ? ''
    : rider
      ? head('Example journey', '') + itinerary(game, rider) + observe(rider.id)
      : section(
          origins
            ? 'Select an origin to inspect one journey.'
            : 'Select a destination to inspect one journey.',
        )
  const title = origins ? 'A · Journey origins' : 'B · Final destinations'
  const label = minutes
    ? total === 1
      ? 'boarding'
      : 'boardings'
    : scope === 'stop'
      ? 'waiting'
      : 'on board'
  const stopTitle = origins
    ? '+ Boarding stops'
    : minutes
      ? '− Planned alighting stops'
      : '− Alighting stops'
  return (
    switcher +
    block(title + ' · ' + num(total) + ' ' + label, bars(places, true)) +
    example +
    transferTable +
    block(stopTitle, bars(entries(stops), false))
  )
}

function occupancy(run: RunFrame, line: Line) {
  const ratio = run.load / line.capacity
  const count = line.mode === 'bus' ? 1 : stock(line.mode).count
  const title =
    count === 1
      ? 'Share of passenger capacity'
      : 'Each car displays the same train-wide load. Individual car assignments are not tracked.'
  return `<div class="tx-occupancy" title="${title}">
 ${`<i><b style="width:${Math.min(1, ratio) * 100}%"></b></i>`.repeat(count)}
 <span>${Math.round(ratio * 100)}%</span></div>`
}

export function vehicleDetail(game: Game, r: RunFrame, editor = editing(game)) {
  const { network } = game.sim.transit
  const line = network.lines.get(r.line)!
  const pattern = network.patterns.get(r.line * r.direction)!
  const index = r.index + (r.status === 'moving' ? 1 : 0)
  const next = pattern.stops[index]
  const name = (id: number) => stopLink(network, id)
  const kind = line.mode === 'bus' ? 'Bus' : line.mode === 'metro' ? 'Metro' : 'Train'
  const route = line.loop
    ? row('Loop', r.direction === 1 ? 'Forward ↓' : 'Reverse ↑')
    : row('Towards', name(pattern.stops.at(-1)!))
  return `<section><h3>${kind} ${r.id} · ${lineLink(network, line.id)}</h3>
    ${route}${row(r.status === 'boarding' ? 'At stop' : 'Next stop', name(next))}
    ${r.retiring ? '<p>Last circuit · alighting only.</p>' : ''}
    ${row('Passengers', num(r.load) + ' / ' + num(line.capacity))}
    ${occupancy(r, line)}
    <div class="buttons">${btn('tx/line/' + line.id, 'Line service')}${btn('tx/locate/' + next, 'Locate stop')}</div>
    </section>${manifest(game, r.intent, 'run', editor)}`
}

export function transitItinerary(game: Game, car: Car) {
  if (!car.busRun && !car.parkRide) return ''
  const frame = game.sim.transit.frame()
  if (car.parkRide) {
    const rider = frame.access[car.parkRide]
    return rider
      ? head(rider.pickup ? 'Park and ride · drive home' : 'Park and ride · drive to station', '') +
          itinerary(game, rider) +
          observe(rider.id)
      : ''
  }
  const run = frame.runs.find((r) => r.id === car.busRun)
  if (!run) return ''
  return `<section>${row('On board', run.load)}
    ${row('Transferring', run.intent.transfer)}
    ${btn('tx/run/' + run.id, 'Inspect passenger origins and destinations', 'wide')}</section>`
}

export function transitHighlight(ctx: CanvasRenderingContext2D, game: Game, v: View, car: Car) {
  if (!car.busRun && !car.parkRide) return
  const frame = game.sim.transit.frame()
  if (car.parkRide) {
    const r = frame.access[car.parkRide]
    if (r) drawJourney(ctx, game, v, r)
  } else {
    const run = frame.runs.find((r) => r.id === car.busRun)
    if (run) drawIntent(ctx, game, v, run.intent, undefined, editing(game).group)
  }
}
