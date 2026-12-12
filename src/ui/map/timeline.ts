import type { Game } from '../../city/game.ts'
import { bucket, history, quarter } from '../../city/road-history.ts'
import type { Road } from '../../core/model.ts'
import { btn, clock, esc } from '../html.ts'
import { peakQuarter, roadQuarter, trafficDay, type Profile } from '../roads/timeline.ts'
import type { View } from '../view.ts'
import { flows } from './drawing.ts'

const noReadings = '#e5e9eb'
const queues = [
  ['#c4cdd0', '<1'],
  ['#d6aa42', '1–<3'],
  ['#d46a26', '3–<8'],
  ['#b2341c', '≥8 queued'],
] as const

function time(minute: number) {
  return clock(minute * 60)
}
function interval(row: NonNullable<Profile[number]>) {
  return time(row.start) + '–' + time(row.end)
}

export function timelineColor(game: Game, road: Road, v: View) {
  const row = roadQuarter(game, road.id, v.timeline!)
  if (!row) return noReadings
  const { queue, flow } = row
  if (v.layer === 'flow') return flows[flow < 5 ? 0 : flow < 15 ? 1 : flow < 30 ? 2 : 3][0]
  return queues[queue < 1 ? 0 : queue < 3 ? 1 : queue < 8 ? 2 : 3][0]
}

export function timelineHint(game: Game, road: Road, v: View) {
  const row = roadQuarter(game, road.id, v.timeline!)
  const name = road.name || 'Road ' + road.id
  if (!row) return name + ' · No readings in this interval'
  return (
    name +
    ' · ' +
    interval(row) +
    ' · ' +
    row.samples +
    ' min recorded\n' +
    row.queue.toFixed(1) +
    ' mean queued · ' +
    row.minutes.toFixed(1) +
    ' veh·min · ' +
    row.flow.toFixed(1) +
    ' exits/min' +
    (road.oneWay ? '' : ' · Both directions')
  )
}

export function setTimeline(game: Game, v: View, command: string) {
  const log = history(game)
  const id = v.selection?.type === 'road' ? v.selection.id : undefined
  const last = bucket(log.minute)
  switch (command) {
    case 'open':
      v.timeline = last
      break
    case 'close':
      v.timeline = undefined
      break
    case 'peak':
      v.timeline = peakQuarter(trafficDay(game, id), v.layer) ?? v.timeline
      break
    case 'city':
      v.timeline = peakQuarter(trafficDay(game), v.layer) ?? v.timeline
      break
  }
  v.dirty = true
}

function chart(rows: Profile, flow: boolean, position: number, label: string) {
  const field = flow ? 'flow' : 'queue'
  const max = Math.max(1, ...rows.map((row) => row?.[field] ?? 0))
  const width = 1000 / rows.length
  const bars = rows
    .map((row, i) => {
      const h = row ? (row[field] * 32) / max : 32
      return `<rect class="${!row ? 'gap' : i === position ? 'chosen' : 'sample'}" x="${i * width}" y="${32 - h}" width="${width - 1.5}" height="${h}"/>`
    })
    .join('')
  const current = rows[position]
  const value = current ? current[field].toFixed(1) : '—'
  const title = current
    ? interval(current) +
      ' · ' +
      current.samples +
      ' min recorded · ' +
      current.minutes.toFixed(1) +
      ' veh·min in queues'
    : 'No readings'
  return `<div class="time-row" title="${esc(title)}"><b>${esc(label)}</b><svg preserveAspectRatio="none" viewBox="0 0 1000 32" aria-hidden="true">
 <rect class="cursor" x="${position * width}" width="${width}" height="32"/>${bars}<line x1="${(position + 0.5) * width}" x2="${(position + 0.5) * width}" y2="32" stroke="var(--alert)" stroke-width="1"/>
 </svg><b>${value}</b></div>`
}

function slider(v: View) {
  const plot = document.createElement('div')
  plot.className = 'time-plot'
  plot.tabIndex = 0
  plot.setAttribute('role', 'slider')
  plot.setAttribute('aria-label', 'Traffic by quarter hour')
  function move(to: number) {
    v.timeline = Math.max(Number(plot.dataset.first), Math.min(Number(plot.dataset.last), to))
    v.dirty = true
  }
  function seek(e: PointerEvent) {
    const track = plot.querySelector('svg')
    if (!track) return
    const { left, width } = track.getBoundingClientRect()
    const first = Number(plot.dataset.first)
    move(first + Math.floor(((e.clientX - left) / width) * (Number(plot.dataset.last) - first + 1)))
  }
  plot.onpointerdown = (e) => {
    if (e.button !== 0) return
    plot.setPointerCapture(e.pointerId)
    seek(e)
  }
  plot.onpointermove = (e) => {
    if (plot.hasPointerCapture(e.pointerId)) seek(e)
  }
  plot.onkeydown = (e) => {
    const actions: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, Home: -96, End: 96 }
    if (!(e.key in actions)) return
    e.preventDefault()
    move(v.timeline! + actions[e.key])
  }
  return plot
}

export function updateTimeline(host: HTMLElement, game: Game, v: View) {
  const log = history(game)
  const first = bucket(log.periods[0]?.start ?? log.minute)
  const last = bucket(log.minute)
  const flow = v.layer === 'flow'
  const id = v.selection?.type === 'road' ? v.selection.id : undefined
  const road =
    id === undefined
      ? undefined
      : (game.sim.graph.edges.get(id)?.road ?? game.city.roads.find((r) => r.id === id))
  const units = flow ? 'exits/min' : 'mean queued'
  const city = trafficDay(game)
  const pos = v.timeline! - first
  const current = city[pos]
  let plot = host.querySelector<HTMLElement>('.time-plot')
  if (!plot) {
    plot = slider(v)
    host.replaceChildren(document.createElement('div'), plot)
    host.firstElementChild!.className = 'map-windows time-header'
  }
  const key = [v.timeline, v.layer, road?.id, log.minute, game.revision].join('/')
  if (host.dataset.version === key) return
  host.dataset.version = key
  const title = current
    ? interval(current)
    : city.length
      ? time(v.timeline! * quarter) + '–' + time((v.timeline! + 1) * quarter) + ' · No readings'
      : 'Waiting for first minute'
  const legend = [[noReadings, 'No data'], ...(flow ? flows : queues)]
    .map(([color, text]) => `<span><i class="dot" style="background:${color}"></i>${text}</span>`)
    .join('')
  host.firstElementChild!.innerHTML =
    `<b>${title}</b>` +
    legend +
    btn('timeline/city', 'City peak', '', 'Go to the highest city mean') +
    (road && !road.closed && trafficDay(game, road.id).some(Boolean)
      ? btn('timeline/peak', 'Road peak', '', 'Go to the highest mean for this road')
      : '') +
    btn('timeline/close', 'Close', '', 'Return to the previous rolling or live map')
  plot.dataset.first = String(first)
  plot.dataset.last = String(last)
  plot.setAttribute('aria-valuemin', String(first))
  plot.setAttribute('aria-valuemax', String(last))
  plot.setAttribute('aria-valuenow', String(v.timeline))
  plot.setAttribute('aria-valuetext', title)
  plot.hidden = !city.length
  if (!city.length) return
  const axes = Array.from({ length: Math.min(5, city.length + 1) }, (_, i) => {
    const index = Math.round((i * city.length) / Math.min(4, city.length))
    return `<text x="${(100 * index) / city.length}%" y="12" text-anchor="${!i ? 'start' : index === city.length ? 'end' : 'middle'}">${time((first + index) * quarter)}</text>`
  }).join('')
  plot.innerHTML =
    chart(city, flow, pos, 'City') +
    (road ? chart(trafficDay(game, road.id), flow, pos, road.name || 'Road ' + road.id) : '') +
    `<div class="time-row"><b>${current ? current.samples + ' min recorded' : 'Gap'}</b><svg height="15">${axes}</svg><b>${units}</b></div>`
}
