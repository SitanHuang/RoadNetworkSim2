import type { Game } from '../../city/game.ts'
import { bucket, day, history, quarter } from '../../city/road-history.ts'
import { btn, clock, el, esc, head, row } from '../html.ts'
import type { View } from '../view.ts'
import { approachQuarter, rankedSections, roadQuarter, trafficDay } from './timeline.ts'
import { storageShare } from './queue-pressure.ts'
import { heading } from './direction.ts'

function direction(game: Game, id: number, period: number) {
  const edge = game.sim.graph.edges.get(id)
  if (!edge) return ''
  const values = approachQuarter(game, id, period)
  if (!values) return `<tr><td>${heading(edge)}</td><td colspan="3">No readings</td></tr>`
  const { samples, queue, flow } = values
  return `<tr title="${samples} min recorded"><td>${heading(edge)}</td><td>${queue.toFixed(1)}</td><td>${(100 * storageShare(edge, queue)).toFixed(1)}%</td><td>${flow.toFixed(1)}</td></tr>`
}

function selectedRoad(game: Game, id: number, period: number) {
  const road = game.sim.graph.edges.get(id)?.road ?? game.city.roads.find((r) => r.id === id)
  if (!road) return ''
  if (road.closed)
    return `<section><h3>${esc(road.name || 'Road')} · ${id}</h3><p>Closed · No retained readings</p></section>`
  const data = roadQuarter(game, id, period)
  const values = data
    ? row(data.samples + ' min recorded', data.minutes.toFixed(1) + ' veh·min queued')
    : ''
  return `<section><h3>${esc(road.name || 'Road')} · ${id}</h3>${values}
 <table><thead><tr><th>To</th><th>Mean Q</th><th title="Mean queue as a share of current lane space">Storage</th><th>Exits/min</th></tr></thead>
 <tbody>${direction(game, id, period)}${direction(game, -id, period)}</tbody></table>
 <div class="buttons">${btn('inspect', 'Clear road')}${btn('timeline/close', 'Inspect road')}</div></section>`
}

export function timelinePanel(game: Game, v: View, period: number) {
  const flow = v.layer === 'flow'
  const log = history(game)
  const series = trafficDay(game)
  const current = series[period - bucket(log.periods[0]?.start ?? log.minute)]
  const start = period * quarter
  const title =
    'Day ' +
    (1 + Math.floor(start / day)) +
    ' · ' +
    clock((current?.start ?? start) * 60) +
    '–' +
    clock((current?.end ?? start + quarter) * 60)
  const header = head(flow ? 'Volume timeline' : 'Traffic timeline', 'timeline/close')
  if (!current)
    return (
      header +
      '<section>' +
      (series.length ? title + ' · No readings' : 'Resume to record the first minute.') +
      '</section>'
    )
  const top = rankedSections(game, period, v.layer)
  const rows = top
    .map(({ road, data }) => {
      const link = btn(
        'focus/' + road.id,
        esc(road.name || 'Road') + ' · ' + road.id,
        'ref',
        'Inspect road ' + road.id + ' during this interval',
      )
      const active = v.selection?.id === road.id ? ' class="selected-section"' : ''
      return `<tr${active} title="${data.samples} min recorded"><td>${link}</td><td>${data.queue.toFixed(1)}</td><td>${data.flow.toFixed(1)}</td></tr>`
    })
    .join('')
  const selected = v.selection?.type === 'road' ? selectedRoad(game, v.selection.id, period) : ''
  return (
    header +
    `<section><h3>${title} · ${current.samples} min recorded</h3>
 ${row('Time in queues', current.minutes.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' veh·min')}
 ${row('Mean queue', current.queue.toFixed(1) + ' vehicles')}
 ${row('Section exits', current.flow.toFixed(1) + '/min')}</section>
 ${selected}
 <section><h3>${flow ? 'Most exits' : 'Longest mean queues'} · Both directions</h3>
 ${rows ? `<table class="peak-roads"><thead><tr><th>Section</th><th title="Mean number of queued vehicles">Mean Q</th><th>Exits/min</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No ' + (flow ? 'exits' : 'queues') + ' recorded.</p>'}
 <p>Drag the chart to compare intervals. Select a section to compare directions. Each chart row has its own scale.</p>
 </section>`
  )
}

export function updateTimelinePanel(game: Game, v: View) {
  if (v.timeline === undefined || v.tool !== 'inspect') return
  const panel = el('panel')
  const key = [v.timeline, v.layer, v.selection?.id, game.revision, history(game).minute].join('/')
  if (panel.dataset.timeline === key && panel.querySelector('.time-report')) return
  panel.dataset.timeline = key
  panel.innerHTML = '<div class="time-report">' + timelinePanel(game, v, v.timeline) + '</div>'
}
