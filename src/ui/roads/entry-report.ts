import type { Game } from '../../city/game.ts'
import { formerSection, type EntryTotals, type EntryHistory } from '../../core/entry-history.ts'
import { endpoint } from '../../core/external.ts'
import { btn, clock, esc, num, row } from '../html.ts'
import { heading } from './direction.ts'

type Report = ReturnType<EntryHistory['report']>
type Scope = { origin: number } | { road: number }

function origin(game: Game, id: number, minutes: number) {
  const name = endpoint(game.city, id)
  if (name === undefined) return id < 0 ? 'Former gateway' : 'Former district'
  const action = id < 0 ? 'node-id/' + -id : 'zone-id/' + id
  const label = name || (id < 0 ? 'Gateway ' : 'District ') + Math.abs(id)
  return btn(action + '/entry/' + minutes, esc(label), 'ref', 'Inspect road entry from ' + label)
}

function direction(game: Game, id: number, minutes: number) {
  if (!id) return 'Junction'
  const edge = game.sim.graph.edges.get(id)
  if (id === formerSection || !edge) return 'Former section'
  const name = edge.road.name || 'Road ' + edge.road.id
  const label = heading(edge) + ' · ' + name
  return btn(
    'focus/' + edge.road.id + '/entry/' + minutes,
    heading(edge) + '<span>' + esc(name) + '</span>',
    'ref',
    'Inspect ' + label,
  )
}

function waiting(seconds: number) {
  if (seconds > 0 && seconds < 6) return '&lt;0.1'
  return (seconds / 60).toLocaleString('en-US', { maximumFractionDigits: 1 })
}

function mean(c: EntryTotals) {
  if (!c.admitted) return '—'
  const seconds = c.admittedSeconds / c.admitted
  return seconds > 0 && seconds < 0.1 ? '&lt;0.1' : String(+seconds.toFixed(1))
}

function peak(c: EntryTotals) {
  return c.peakTime === undefined ? '0' : num(c.peak) + ' at ' + clock(c.peakTime)
}

function period(report: Report) {
  const minutes = (report.until - report.since) / 60
  return (
    clock(report.since) +
    '–' +
    clock(report.until) +
    ' · ' +
    (minutes < 1 ? '&lt;1' : +minutes.toFixed(1)) +
    ' min'
  )
}

// Keep short peaks visible at day scale by taking the highest observation
// in each column, even when several minutes share a pixel.
function trace(report: Report, width: number) {
  if (!report.totals.peak) return ''
  const { series, totals } = report
  const columns = Math.min(series.length, width)
  const peaks: number[] = []
  let bars = ''
  for (let i = 0; i < columns; i++) {
    const end = Math.floor(((i + 1) * series.length) / columns)
    let high = 0
    for (let j = Math.floor((i * series.length) / columns); j < end; j++)
      high = Math.max(high, series[j].peak)
    peaks.push(high)
    if (!high) continue
    const x = +((i * width) / columns).toFixed(1)
    const right = +(((i + 1) * width) / columns).toFixed(1)
    const y = 36 - Math.max(1, Math.round((35 * high) / totals.peak))
    bars += 'M' + x + ' 36V' + y + 'H' + right + 'V36Z'
  }
  return `<div class="entry-trace"><svg class="entry-plot" data-peaks="${peaks.join(',')}" data-until="${report.until}" data-minutes="${series.length}" viewBox="0 0 ${width} 37" preserveAspectRatio="none" role="img" aria-label="Vehicles waiting for road access, peak ${peak(totals)}">
  <path d="M0 18.5H${width}M0 36.5H${width}" stroke="var(--line)"/><path d="${bars}" fill="var(--accent)"/><path class="entry-cursor" stroke="var(--ink)" d="M0 0V37" vector-effect="non-scaling-stroke"/></svg>
  <div><span>${clock(report.since)}</span><span class="entry-max">Peak · ${peak(totals)}</span><span class="entry-reading"></span><span>${clock(report.until)}</span></div></div>`
}

export function trackEntry(plot: SVGSVGElement, x: number) {
  const bounds = plot.getBoundingClientRect()
  const peaks = plot.dataset.peaks!.split(',')
  const count = peaks.length
  const column = Math.max(
    0,
    Math.min(count - 1, Math.floor((count * (x - bounds.left)) / bounds.width)),
  )
  const minutes = Number(plot.dataset.minutes)
  const first = Math.floor((column * minutes) / count)
  const end = Math.floor(((column + 1) * minutes) / count)
  const start = Number(plot.dataset.until) - 60 * minutes
  const label = clock(start + 60 * first) + (end - first > 1 ? '–' + clock(start + 60 * end) : '')
  const offset = (plot.viewBox.baseVal.width * (column + 0.5)) / count
  plot.querySelector('.entry-cursor')!.setAttribute('transform', 'translate(' + offset + ',0)')
  plot.parentElement!.querySelector('.entry-reading')!.textContent =
    label + ' · ' + num(Number(peaks[column])) + ' peak'
}

function rank(report: Report) {
  return [...report.groups].sort(
    ([, a], [, b]) =>
      b.seconds - a.seconds ||
      b.entry - a.entry ||
      b.access + b.route - a.access - a.route ||
      b.admitted - a.admitted,
  )
}

function timeouts(c: EntryTotals) {
  return `<td class="${c.entry ? 'bad' : ''}">${num(c.entry)}</td>`
}

export function entryReport(game: Game, minutes: number) {
  const report = game.sim.entryHistory.report(minutes)
  const { totals } = report
  if (!report.series.length)
    return '<section><h3>Road entry</h3><p>Measurements start at the next minute.</p></section>'
  const rows = rank(report)
    .filter(([, c]) => c.seconds || c.entry || c.access || c.route)
    .slice(0, 8)
  const body = rows.map(
    ([id, c]) =>
      `<tr><td>${origin(game, id, minutes)}</td><td>${waiting(c.seconds)}</td><td>${peak(c)}</td><td>${num(c.admitted)}</td><td>${mean(c)}</td>${timeouts(c)}<td>${num(c.access)}</td><td>${num(c.route)}</td></tr>`,
  )
  return `<section class="entry-history"><h3>Road entry · ${period(report)}</h3>
    ${trace(report, 840)}
    <table><thead><tr><th>Trip origin</th><th title="Total time waiting off the road">Veh·min</th><th>Peak waiting</th><th>Entered</th><th title="Mean wait in seconds for vehicles that entered">Mean s</th><th title="Requests abandoned after more than 15 minutes">Timeout</th><th>No access</th><th>No route</th></tr></thead>
    <tbody>${body.join('')}<tr class="entry-total"><td>City</td><td>${waiting(totals.seconds)}</td><td>${peak(totals)}</td><td>${num(totals.admitted)}</td><td>${mean(totals)}</td>${timeouts(totals)}<td>${num(totals.access)}</td><td>${num(totals.route)}</td></tr></tbody></table>
    <p>${rows.length ? 'Origins with the most time waiting for road access. Select one to inspect its requested directions.' : 'No waits or failed entries were recorded.'} Waiting is measured every two seconds. Mean wait covers vehicles that entered, including immediate starts. Counts include park &amp; ride legs and exclude scheduled buses.</p></section>`
}

export function entryBreakdown(game: Game, minutes: number, scope: Scope) {
  const report = game.sim.entryHistory.report(minutes, scope)
  const { totals, groups } = report
  const district = 'origin' in scope
  if (!groups.size) return ''
  const rows = rank(report)
    .slice(0, 6)
    .map(([id, c]) => {
      const label = district ? direction(game, id, minutes) : origin(game, id, minutes)
      return `<tr><td>${label}</td><td>${waiting(c.seconds)}</td><td>${num(c.admitted)}</td>${timeouts(c)}</tr>`
    })
  return `<div class="entry-history entry-detail">
    <h3>Road entry · ${period(report)}</h3>
    ${trace(report, 300)}
    ${row('Entered · mean wait', num(totals.admitted) + ' · ' + (totals.admitted ? mean(totals) + ' s' : '—'))}
    ${row('Waiting · timeouts', waiting(totals.seconds) + ' veh·min · ' + num(totals.entry))}
    ${totals.access || totals.route ? row('No access · no route', num(totals.access) + ' · ' + num(totals.route)) : ''}
    <table><thead><tr><th>${district ? 'Requested direction' : 'Trip origin'}</th><th title="Time spent waiting for entry">Veh·min</th><th>Entered</th><th title="Waits over 15 minutes">Timeout</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>
    <p>${groups.size > 6 ? (district ? 'Six directions with the most waiting time. ' : 'Six origins with the most waiting time. ') : ''}Requests include park &amp; ride. A driver may enter at another junction.</p></div>`
}
