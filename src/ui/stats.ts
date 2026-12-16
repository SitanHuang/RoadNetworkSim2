import { entryReport } from './roads/entry-report.ts'
import { queueReport } from './roads/queue-report.ts'
import { cityReport } from './mobility/overview.ts'
import type { Mode } from '../transit/model.ts'
import { transitStats } from '../transit/stats.ts'
import { reasons } from '../core/losses.ts'
import type { Reason } from '../core/losses.ts'
import { names } from '../core/vehicles.ts'
import { endpoint } from '../core/external.ts'
import type { Game } from '../city/game.ts'
import type { Summary } from '../core/history.ts'
import type { JourneyScope } from '../core/district-trips.ts'
import { btn, select, clock, esc, head, metric, num, row, tabs, icon } from './html.ts'
import { journeyPlot, trackJourney, type JourneyMode } from './journey-plot.ts'

export type { JourneyMode, JourneyScope }

export const series = {
  active: 'Vehicles',
  speed: 'Mean speed',
  stopped: 'Queued',
  arrivals: 'Arrivals',
  delay: 'Delay',
  p90: 'P90 trip',
  failed: 'Failed',
  pending: 'Waiting',
}
export type Series = keyof typeof series
const units: Record<Series, string> = {
  active: '',
  speed: 'km/h',
  stopped: '',
  arrivals: '/min',
  delay: 's',
  p90: 's',
  failed: '/min',
  pending: '',
}

const inks: Record<Series, string> = {
  active: '#215c88',
  speed: '#187467',
  stopped: '#b45321',
  arrivals: '#255984',
  delay: '#a6461b',
  failed: '#982e25',
  p90: '#5b5967',
  pending: '#505966',
}
function nice(n: number) {
  const power = 10 ** Math.floor(Math.log10(n))
  return [1, 2, 2.5, 5, 10].find((k) => k * power >= n)! * power
}

function reading(s: Summary, key: Series) {
  if ((key === 'delay' || key === 'p90') && !s.arrivals) return undefined
  if (key === 'speed' && !s.active) return undefined
  return s[key]
}

export function chart(
  samples: Summary[],
  key: Series,
  width: number,
  height: number,
  baseline?: Summary[],
  labels = true,
  windowSize = samples.length,
) {
  if (!samples.length) return '<p>History begins at the next full minute.</p>'
  const data = samples.map((s) => reading(s, key)),
    before = baseline?.slice(-data.length).map((s) => reading(s, key)) ?? []
  const observed = [...data, ...before].filter((n) => n !== undefined)
  const high = Math.max(...observed, 1)
  const low = observed.length ? Math.min(...observed) : 0
  const step = nice(Math.max(high * 0.35, high - low, 1) / (height > 150 ? 6 : 3))
  const min = Math.max(0, Math.floor((low - 0.02 * high) / step) * step)
  const max = Math.ceil((high + 0.015 * high) / step) * step
  const l = 36,
    r = width - 19,
    t = 9,
    b = height - (labels ? 20 : 9)
  const size = Math.max(1, windowSize - 1)
  const missing = windowSize - data.length
  const end = samples.at(-1)!.time
  const x = (i: number) => l + ((r - l) * (missing + i)) / size
  const y = (v: number) => b - ((b - t) * (v - min)) / (max - min)
  function line(d: typeof data) {
    return d
      .map((v, i) => {
        if (v === undefined) return ''
        const pen = d[i - 1] === undefined ? 'M' : 'L'
        const point = x(i + data.length - d.length).toFixed(1) + ' ' + y(v).toFixed(1)
        return pen + point + (pen === 'M' && d[i + 1] === undefined ? 'h0.1' : '')
      })
      .join('')
  }
  let marks = ''
  for (let n = min; n <= max + step / 10; n += step) {
    const label = n >= 10000 ? +(n / 1000).toFixed(1) + 'k' : +n.toFixed(2)
    marks += `<path d="M${l} ${y(n)}H${r}" stroke="#d7dee1"/><path d="M${l - 4} ${y(n)}h4" stroke="#51575b"/><text text-anchor="end" x="${l - 7}" y="${y(n) + 3}">${label}</text>`
  }
  const interval =
    [1, 2, 5, 10, 15, 30, 60, 120, 240, 360].find((v) => v >= (size * 51) / (r - l)) ?? 360
  for (let j = -missing; j < samples.length; j++) {
    const minute = Math.round(end / 60) - data.length + 1 + j
    const major = minute % interval === 0
    if (major) {
      marks += `<path d="M${x(j)} ${t}V${b}" stroke="#d7dee1"/>`
      if (labels)
        marks += `<text text-anchor="middle" x="${x(j)}" y="${b + 15}">${clock((minute * 60 + 86400) % 86400)}</text>`
    }
    if (major || minute % (interval / 5) === 0)
      marks += `<path d="M${x(j)} ${b}v${major ? 4 : 2}" stroke="#51575b"/>`
  }
  return `<svg class="plot" data-key="${key}" data-size="${samples.length}" data-window="${windowSize}" data-end="${end}" viewBox="0 0 ${width} ${height}">
    <g shape-rendering="crispEdges" stroke-width=".75">${marks}
    <rect x="${l}" y="${t}" width="${r - l}" height="${b - t}" fill="none" stroke="#747e86"/></g>
    <path stroke-linecap="round" d="${line(before)}" fill="none" stroke="#626c74" stroke-width="1.25" stroke-dasharray="4 3"/>
    <path stroke-linecap="round" d="${line(data)}" fill="none" stroke="${inks[key]}" stroke-width="1.4" stroke-linejoin="round"/>
    ${data.length <= 60 ? data.map((v, j) => (v === undefined ? '' : `<rect x="${x(j) - 1.3}" y="${y(v) - 1.3}" width="2.6" height="2.6" fill="${inks[key]}"/>`)).join('') : ''}
    <path class="cross" d="M0 ${t}V${b}"/></svg>`
}

export function track(plot: SVGSVGElement, clientX: number, game: Game) {
  if (plot.classList.contains('journey-plot')) return trackJourney(plot)
  const rect = plot.getBoundingClientRect(),
    width = plot.viewBox.baseVal.width
  const fraction = (((clientX - rect.left) / rect.width) * width - 36) / (width - 55)
  const count = Number(plot.dataset.size)
  const widthInMinutes = Number(plot.dataset.window)
  const i = Math.max(0, Math.min(widthInMinutes - 1, Math.round(fraction * (widthInMinutes - 1))))
  const target = Number(plot.dataset.end) - 60 * (widthInMinutes - 1 - i)
  const sample =
    i < widthInMinutes - count
      ? undefined
      : game.sim.history.samples.find((row) => row.time === target)
  const root = plot.closest('.plots') ?? plot.parentElement!
  if (root instanceof HTMLElement) root.dataset.tracked = 'true'
  for (const svg of root.querySelectorAll<SVGSVGElement>('.plot')) {
    const cursor = svg.querySelector<SVGPathElement>('.cross')!
    cursor.style.display = sample ? 'block' : 'none'
    cursor.setAttribute(
      'transform',
      `translate(${36 + ((width - 55) * i) / Math.max(widthInMinutes - 1, 1)},0)`,
    )
    const k = svg.dataset.key as Series
    const field = root.querySelector<HTMLElement>('[data-readout="' + k + '"]')
    const value = sample && reading(sample, k)
    if (field)
      field.textContent = sample
        ? clock(sample.time) +
          '   ' +
          (value === undefined ? '—' : +value.toFixed(1) + ' ' + units[k])
        : 'No sample'
  }
}

export function snapshot(game: Game) {
  let speed = 0,
    queue = 0,
    population = 0
  for (const car of game.sim.cars.values()) {
    speed += car.speed
    if (car.speed < 1.4) queue++
  }
  for (const z of game.city.zones) if (z.use === 'housing') population += z.occupied
  const count = game.sim.cars.size
  return { speed: (speed * 3.6) / Math.max(count, 1), count, queue, population }
}

export function strip(game: Game) {
  const { speed, count, queue } = snapshot(game)
  return `<div class="stats">${metric('On road', num(count))}${metric('Queued', num(queue))}${metric('Mean speed', speed.toFixed(1), 'km/h')}</div>`
}

export function bottlenecks(game: Game, n = 6) {
  const busy = [...game.sim.traffic.values()]
    .filter((t) => t.queue)
    .sort((a, b) => b.queue - a.queue || b.edge.delay - a.edge.delay)
    .slice(0, n)
  if (!busy.length) return '<p style="padding:6px 10px">No vehicles queued at the last sample.</p>'
  return `<table><thead><tr><th>Approach</th><th>To</th><th title="Vehicles below 5 km/h">Queued</th><th title="Mean speed on the approach">km/h</th><th title="Estimated delay used in routing">Delay s</th></tr></thead>
    <tbody>${busy
      .map(
        ({
          edge: e,
          queue,
          speed,
        }) => `<tr data-road="${e.road.id}" data-action="focus/${e.road.id}" title="${esc(e.road.name)} · inspect road ${e.road.id}">
      <td>${btn('focus/' + e.road.id, `<span class="ell">${esc(e.road.name || 'Road ' + e.road.id)}</span>`, 'flat')}</td>
      <td><button class="flat" data-action="node-id/${e.to.id}" title="Inspect downstream junction">${e.to.id}</button></td>
      <td>${queue}</td><td>${(speed * 3.6).toFixed(1)}</td>
      <td class="${e.delay > 30 ? 'bad' : ''}">${Math.round(e.delay)}</td>
      </tr>`,
      )
      .join('')}</tbody></table>`
}

export function updateOverview(panel: HTMLElement, game: Game, minutes: number, force = false) {
  if (!panel.querySelector('[data-field="trend"]')) {
    panel.innerHTML = overview(game, minutes)
    return
  }
  // The native select must stay mounted while its popup has focus.
  const next = document.createElement('template')
  const history = panel.querySelector<HTMLElement>('[data-live="history"]')!
  const last = game.sim.history.samples.at(-1)
  const revision = [minutes, last?.time, game.baseline?.at(-1)?.time, game.baseline?.length].join(
    '/',
  )
  const refresh =
    force ||
    (!history.matches(':hover') &&
      (history.dataset.revision !== revision || history.dataset.tracked))
  next.innerHTML = overview(game, minutes, Boolean(refresh))
  if (refresh)
    next.content.querySelector<HTMLElement>('[data-live="history"]')!.dataset.revision = revision
  for (const content of next.content.querySelectorAll<HTMLElement>('[data-live]')) {
    const current = panel.querySelector<HTMLElement>(`[data-live="${content.dataset.live}"]`)!
    if (!force && current.matches('.plots:hover,:has(tr[data-road]:hover)')) continue
    current.replaceWith(content)
  }
}

export function activeEvents(game: Game) {
  const { demand, time } = game.sim
  const manual = demand.events.filter((e) => e.start <= time && e.start + e.duration > time)
  const scheduled = demand.forecast(time).timeline(time, 1, game.scale)
  return manual.length + scheduled.filter((w) => w.start <= time).length
}

function coverage({ since, until }: { since: number; until: number }) {
  const duration = Math.floor(until - since)
  if (!duration) return 'Awaiting first sample'
  if (duration < 60) return duration + ' s recorded'
  const minutes = Math.floor(duration / 60)
  return (
    (minutes >= 60 ? Math.floor(minutes / 60) + 'h ' : '') +
    (minutes % 60 ? (minutes % 60) + 'm ' : '') +
    'recorded'
  )
}

function overview(game: Game, minutes: number, includeHistory = true) {
  const { speed, count, queue, population } = snapshot(game)
  const sim = game.sim,
    h = sim.history.samples.slice(-minutes),
    trips = sim.history.period(minutes),
    last = h.at(-1)
  const group = (title: string, extra = '') => `<div class="head"><h1>${title}</h1>${extra}</div>`
  const plot = (
    k: Series,
    labels = false,
  ) => `<div class="row"><span style="color:${inks[k]}">${series[k]}${units[k] ? ' (' + units[k] + ')' : ' (veh)'}</span>
    <b class="readout" data-readout="${k}">${last && reading(last, k) !== undefined ? +last[k].toFixed(1) : '—'}</b></div>
    ${chart(h, k, 318, labels ? 91 : 80, game.baseline, labels)}`
  return `<div class="dock" data-live="network">${group('Network now', `<span class="mono">${game.city.roads.length} links</span>`)}
    <div class="values">
      ${row('On road', num(count))}${row('Queued', num(queue))}
      ${row('Speed', speed.toFixed(1) + ' km/h')}${row('Awaiting entry', num(sim.pending.length))}
      ${sim.displaced.length ? row('Waiting after road edit', num(sim.displaced.length)) : ''}
      ${row('Residents', num(population))}${row('Active events', btn('events', num(activeEvents(game)), 'ref', 'Inspect active and upcoming demand waves'))}
      ${sim.incidents.active.length ? btn('events', sim.incidents.active.length + ' lane closures', 'danger') : ''}
      ${game.policy.mode === 'budget' ? row('Balance', num(game.policy.balance)) : ''}
    </div></div>
    <div class="dock">${group('Time series', select('trend', '', minutes, { 15: '15 min', 30: '30 min', 60: '1 h', 180: '3 h', 360: '6 h', 720: '12 h', 1440: '24 h' }) + btn('stats/trend', icon('expand', 14), 'clear', 'Expand statistics'))}
      ${includeHistory ? `<div class="plots" data-live="history">${h.length ? plot('active') + plot('speed') + plot('stopped', true) : '<p>Sampling every minute</p>'}</div>` : ''}
    </div>
    <div class="dock" data-live="queues">${group('Queues by approach', '<span class="mono">every 10 s</span>')}${bottlenecks(game)}</div>
    <div class="dock" data-live="trips">${group('Road trips', '<span class="mono">' + coverage(trips) + '</span>')}
    <div class="values">${row('Arrivals', num(trips.arrivals))}${row('Mean delay', trips.delay !== undefined ? num(trips.delay) + ' s' : '—')}
      ${row('Mean trip', trips.mean !== undefined ? (trips.mean / 60).toFixed(1) + ' min' : '—')}${row('90th pct.', trips.p90 !== undefined ? (trips.p90 / 60).toFixed(1) + ' min' : '—')}
      ${row('Completed · all time', num(sim.completed))}${row('Failed · all time', num(sim.failed))}
    </div></div>`
}

function place(game: Game, id: number) {
  const label = endpoint(game.city, id)
  if (id < 0 && label && game.city.markets?.some((m) => m.id === -id))
    return btn('region/' + -id, esc(label), 'ref')
  if (id < 0 && game.sim.graph.nodes.has(-id))
    return btn('node-id/' + -id, esc(label ?? 'Junction ' + -id), 'ref')
  return label === undefined ? 'Removed' : btn('zone-id/' + id, esc(label), 'ref')
}

function unresolved(game: Game) {
  const { time, pending, losses } = game.sim
  const sources = new Map<number, { count: number; earliest: number }>()
  for (const trip of pending) {
    const value = sources.get(trip.source) ?? { count: 0, earliest: time }
    value.count++
    value.earliest = Math.min(value.earliest, trip.start)
    sources.set(trip.source, value)
  }
  const waiting = [...sources].sort((a, b) => a[1].earliest - b[1].earliest).slice(0, 6)
  const totals = Object.entries(losses.counts)
    .filter(([, n]) => n)
    .map(([key, n]) => row(reasons[key as Reason], num(n)))
    .join('')
  if (!waiting.length && !totals) return ''
  return `<section><div class="grid">
    <div><h3>Waiting to enter · longest waits</h3>${
      waiting
        .map(([id, v]) =>
          row(place(game, id), num(v.count) + ' waiting · ' + num(time - v.earliest) + ' s'),
        )
        .join('') || '<p>No pending road entries.</p>'
    }</div>
    <div><h3>Failed road trips · all time</h3>${totals || '<p>No recorded failures.</p>'}</div></div>
    ${
      totals
        ? `<h3 class="journey">Recent failures</h3><table><thead><tr><th>Time</th><th>From</th><th>To</th><th>Vehicle</th><th>Last road</th><th>Cause</th></tr></thead>
    <tbody>${losses.recent
      .slice(0, 8)
      .map((entry) => {
        const road = entry.road && game.city.roads.find((r) => r.id === entry.road)
        return `<tr><td>${clock(entry.time)}</td><td>${place(game, entry.source)}</td><td>${place(game, entry.destination)}</td>
        <td>${names[entry.vehicle]}</td><td>${road ? btn('focus/' + road.id, esc(road.name || 'Road ' + road.id), 'ref') : '—'}</td><td>${reasons[entry.reason]}</td></tr>`
      })
      .join('')}</tbody></table>`
        : ''
    }</section>`
}

export function analytics(
  game: Game,
  windowSize: number,
  key: Series,
  mode: JourneyMode = 'all',
  scope: JourneyScope = 'all',
  serviceMode?: Mode,
) {
  const h = game.sim.history,
    samples = h.samples.slice(-windowSize),
    base = game.baseline?.slice(-windowSize)
  const zone = (id: string) => place(game, Number(id))
  const trips = h.period(windowSize)
  function average(s: Summary[], k: Series, report?: Pick<typeof trips, 'delay' | 'p90'>) {
    if (k === 'delay' || k === 'p90') return report?.[k]
    if (!s.length) return undefined
    if (k !== 'speed') return s.reduce((sum, v) => sum + v[k], 0) / s.length
    const vehicles = s.reduce((sum, v) => sum + v.active, 0)
    return vehicles ? s.reduce((sum, v) => sum + v.speed * v.active, 0) / vehicles : undefined
  }
  function comparison(k: Series) {
    const avg = average(samples, k, trips)
    const reference = base && average(base, k, game.baselineTrips?.[windowSize])
    if (avg === undefined) return metric(series[k], '—', units[k])
    const delta = reference === undefined ? undefined : avg - reference
    const gain = k === 'speed' || k === 'arrivals' ? (delta ?? 0) > 0 : (delta ?? 0) < 0
    const status = !delta || k === 'active' ? '' : gain ? 'good' : 'bad'
    return metric(
      series[k],
      +avg.toFixed(1),
      units[k],
      delta === undefined
        ? ''
        : `<em class="${status}">${delta > 0 ? '+' : ''}${delta.toFixed(1)}</em>`,
    )
  }
  return `${head('Traffic statistics', 'close')}
  <section>
    <div class="row">${tabs('window', { 15: '15m', 30: '30m', 60: '1h', 180: '3h', 360: '6h', 720: '12h', 1440: '24h' }, String(windowSize))}
    <div class="line">${btn('trial/open', 'Compare plans')}${btn('baseline', base ? 'Replace baseline' : 'Pin baseline')}${base ? btn('unpin', 'Clear') : ''}${btn('csv', 'Export CSV')}</div></div>
    <p>${samples.length} one-minute samples · ${num(trips.arrivals)} road arrivals · ${coverage(trips)}. ${base?.length ? `Changes use the ${base.length} samples ending at ${clock(base.at(-1)!.time)}. The dashed line is the baseline.` : 'Pin the current period to compare it with a later one.'}</p>
    <div class="stats">${(Object.keys(series) as Series[]).map(comparison).join('')}</div>
  </section>
  <section>${tabs('series', series, key)}<div class="plots"><div class="row"><span>${series[key]} (${units[key] || 'veh'})</span><b class="readout" data-readout="${key}"></b></div>${chart(samples, key, 910, 180, base)}</div></section>
  ${queueReport(game, windowSize)}
  ${entryReport(game, windowSize)}
  ${journeyPlot(game.sim.districtTrips, windowSize, mode, scope)}
  ${cityReport(game)}
  <section><div class="grid">
    <div><h3>Road arrivals by purpose · ${coverage(trips)}</h3>${
      trips.purposes.map(([p, n]) => row(esc(p), num(n))).join('') || '<p>No recorded arrivals.</p>'
    }</div>
    <div><h3>Busiest road trip pairs · ${coverage(trips)}</h3>${
      trips.pairs
        .map(([pair, n]) => {
          const [a, b] = pair.split('/')
          return row(zone(a) + ' → ' + zone(b), num(n))
        })
        .join('') || '<p>No recorded arrivals.</p>'
    }</div>
    <div><h3>Current queues</h3>${bottlenecks(game, 6)}</div>
    <div><h3>Trip accounting</h3>${row('Arrived · all time', num(game.sim.completed))}${row('Failed · all time', num(game.sim.failed))}
    ${row('Waiting for space now', num(game.sim.pending.length + game.sim.displaced.length))}${row('Route changes in period', num(samples.reduce((a, b) => a + b.rerouted, 0)))}
    <p>Queued vehicles travel below 5 km/h. Delay includes time waiting to enter and time lost below the speed limit. Delay and P90 trip time above are based on all recorded road arrivals in the period. Each point on the graph covers one minute. Speed is weighted by vehicle count.</p></div>
  </div></section>${unresolved(game)}${transitStats(game, windowSize, serviceMode)}`
}
