import type { Game } from '../../city/game.ts'
import type { Edge, Graph } from '../../core/routes.ts'
import { btn, clock, esc, head, metres, num, tabs } from '../html.ts'
import { heading } from './direction.ts'
import { firstRoadMinute, recordedMinutes, series, type Reading } from './history.ts'

// Follow the straightest continuous movement at a fork. The two directions
// can have different endpoints because turn restrictions apply separately.
export function corridorEdges(graph: Graph, id: number): Edge[] {
  const anchor = graph.edges.get(id)
  if (!anchor) return []
  const visited = new Set([anchor.road.id])
  function extend(start: Edge, upstream: boolean) {
    const result: Edge[] = []
    let edge = start
    while (true) {
      const candidates = upstream ? graph.incoming.get(edge.from.id)! : edge.next
      let best: Edge | undefined
      let alignment = 0.75
      for (const candidate of candidates) {
        if (candidate.road.kind !== edge.road.kind) continue
        if (upstream && !candidate.next.includes(edge)) continue
        const score = Math.cos(upstream ? candidate.end - edge.start : candidate.start - edge.end)
        if (score > alignment) {
          alignment = score
          best = candidate
        }
      }
      if (!best || visited.has(best.road.id)) return result
      visited.add(best.road.id)
      result.push(best)
      edge = best
    }
  }
  const downstream = extend(anchor, false)
  return [...extend(anchor, true).reverse(), anchor, ...downstream]
}

// Times are absolute minutes. The first and last quarter can be partial,
// so column widths and hit testing use the same interval boundaries.
export function timeIntervals(start: number, end: number, step: number) {
  const times = [start]
  for (let t = (Math.floor(start / step) + 1) * step; t < end; t += step) times.push(t)
  if (end > start) times.push(end)
  return times
}

export function readingIndex(times: number[], fraction: number) {
  const minute = times[0] + fraction * (times.at(-1)! - times[0])
  const next = times.findIndex((t) => t > minute)
  return next < 0 ? times.length - 2 : Math.max(0, next - 1)
}

type Mode = 'speed' | 'queue'
type Band = [upper: number, colour: string, label: string]
const bands: Record<Mode, Band[]> = {
  speed: [
    [5, 'stop', '<5'],
    [15, 'slow', '5–15'],
    [30, 'busy', '15–30'],
    [50, 'clear', '30–50'],
    [80, 'free', '50–80'],
    [Infinity, 'fast', '80+'],
  ],
  queue: [
    [0, 'zero', '0'],
    [3, 'free', '0–3'],
    [6, 'clear', '3–6'],
    [12, 'busy', '6–12'],
    [24, 'slow', '12–24'],
    [Infinity, 'stop', '24+'],
  ],
}

function colour(point: Reading | undefined, mode: Mode) {
  if (!point) return 'transparent'
  if (point.kmh === undefined) return 'var(--corridor-empty)'
  const n = mode === 'speed' ? point.kmh : point.queue
  const band = bands[mode].find(([limit]) => n < limit || (n === 0 && limit === 0))!
  return 'var(--corridor-' + band[1] + ')'
}

function legend(mode: Mode) {
  const key = (colour: string, label: string) =>
    `<span><i style="background:var(--corridor-${colour})"></i>${esc(label)}</span>`
  return `<div class="corridor-legend"><b>${mode === 'speed' ? 'Speed · km/h' : 'Queue · vehicles'}</b>
    ${bands[mode].map(([, colour, label]) => key(colour, label)).join('')}
    ${key('empty', 'No vehicles')}<span><i class="corridor-gap"></i>No reading</span></div>`
}

function span(a: number, b: number) {
  return clock(a * 60) + '–' + clock(b * 60)
}

function value(n: number) {
  return String(+n.toFixed(1))
}

export function readingLabel(start: number, end: number, point?: Reading) {
  const time = span(start, end)
  if (!point) return time + ' · No reading'
  const speed = point.kmh === undefined ? 'No vehicles' : value(point.kmh) + ' km/h'
  return `${time} · ${speed} · ${value(point.queue)} queued · ${value(point.exits)} exits/min`
}

function position(times: number[], t: number) {
  return +(((t - times[0]) * 100) / (times.at(-1)! - times[0])).toFixed(4) + '%'
}

// Merge adjacent readings of the same colour into a single run to keep
// scrolling a long street inexpensive. Hover still uses the source values.
function strip(times: number[], samples: (Reading | undefined)[], mode: Mode) {
  const stops: string[] = []
  let first = 0
  while (first < samples.length) {
    const ink = colour(samples[first], mode)
    let last = first + 1
    while (last < samples.length && colour(samples[last], mode) === ink) last++
    stops.push(ink + ' ' + position(times, times[first]) + ' ' + position(times, times[last]))
    first = last
  }
  if (stops.length === 1) {
    const ink = colour(samples[0], mode)
    return `linear-gradient(${ink}, ${ink})`
  }
  return 'linear-gradient(to right,' + stops.join(',') + ')'
}

function axis(times: number[]) {
  const first = times[0],
    last = times.at(-1)!
  const spacing = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240].find((t) => t >= (last - first) / 8)!
  let html = '<span>' + clock(first * 60) + '</span>'
  for (let minute = (Math.floor(first / spacing) + 1) * spacing; minute < last; minute += spacing) {
    if (Math.min(minute - first, last - minute) < (last - first) / 9) continue
    html += `<span style="left:${position(times, minute)}">${clock(minute * 60)}</span>`
  }
  return html + '<span>' + clock(last * 60) + '</span>'
}

function sectionName(edge: Edge) {
  return edge.road.name || 'Road ' + edge.road.id
}

function destination(graph: Graph, edge: Edge, street: Set<number>) {
  const node = edge.to
  const crossing = [...graph.incoming.get(node.id)!, ...graph.outgoing.get(node.id)!].find(
    ({ road }) => !street.has(road.id) && road.name && road.name !== edge.road.name,
  )
  return node.name || node.gateway?.name || crossing?.road.name || 'J' + node.id
}

type Section = { edge: Edge; destination: string; samples: (Reading | undefined)[] }

function row(
  section: Section,
  index: number,
  selected: boolean,
  distance: number,
  times: number[],
  mode: Mode,
) {
  const { edge, samples } = section
  const label = sectionName(edge)
  const link = btn(
    'focus/' + edge.road.id,
    `<span>${esc(label)}</span><span>${esc(section.destination)}</span><span>${(distance / 1000).toFixed(2)}</span>`,
    'corridor-link',
    `Inspect ${label} towards ${section.destination} · J${edge.from.id} → J${edge.to.id} · ${metres(edge.length)}`,
  )
  let peak: Reading | undefined
  for (const sample of samples) if (sample && (!peak || sample.queue > peak.queue)) peak = sample
  const peakTime = peak ? 'Highest queue in the period ending at ' + clock(peak.time) : 'No reading'
  return `<div class="corridor-row${selected ? ' corridor-selected' : ''}">${link}
    <div class="corridor-strip corridor-gap" data-section="${index}" style="--readings:${strip(times, samples, mode)}"></div>
    <span title="${peakTime}">${peak ? value(peak.queue) : '—'}</span></div>`
}

export class Corridor {
  private game: Game
  private id: number
  private minutes: number
  private reverse = false
  private mode: Mode = 'speed'
  private sections: Section[] = []
  private times: number[] = []
  private minute = -1

  constructor(game: Game, id: number, minutes: number) {
    this.game = game
    this.id = id
    this.minutes = minutes
  }

  select(key: string, arg: string) {
    if (key === 'corridor-mode') this.mode = arg as Mode
    if (key === 'corridor-direction') this.reverse = arg === 'reverse'
    if (key === 'corridor-window') this.minutes = Number(arg)
  }

  html() {
    const { game, id, minutes, mode } = this
    const { graph, time } = game.sim
    this.minute = Math.floor(time / 60)
    const forward = graph.edges.get(id)
    if (!forward)
      return head('Corridor history', 'close') + '<section>This road is closed.</section>'
    const reverse = graph.edges.get(-id)
    const selected = this.reverse && reverse ? reverse : forward
    const edges = corridorEdges(graph, selected.id)
    const direction = reverse
      ? tabs(
          'corridor-direction',
          { forward: heading(forward), reverse: heading(reverse) },
          this.reverse ? 'reverse' : 'forward',
        )
      : 'One way · ' + heading(forward)
    const step = minutes > 180 ? 15 : 1
    const start = firstRoadMinute(game, minutes) - 1
    this.times = timeIntervals(start, this.minute, step)
    const count = recordedMinutes(game, minutes)
    const header =
      head('Corridor history · ' + sectionName(selected), 'close') +
      `<section class="corridor-controls">
        <div class="line">${direction}${tabs('corridor-mode', { speed: 'Speed', queue: 'Queue' }, mode)}</div>
        ${tabs('corridor-window', { 15: '15m', 30: '30m', 60: '1h', 180: '3h', 360: '6h', 720: '12h', 1440: '24h' }, String(minutes))}
      </section>`
    if (!count)
      return (
        header +
        '<section>Road history begins at the next full minute. Resume the simulation to record traffic.</section>'
      )
    const street = new Set(edges.map((edge) => edge.road.id))
    this.sections = edges.map((edge) => ({
      edge,
      destination: destination(graph, edge, street),
      samples: series(game, edge.id, minutes),
    }))
    let distance = 0
    const rows = this.sections
      .map((section, i) => {
        distance += section.edge.length
        return row(section, i, section.edge === selected, distance, this.times, mode)
      })
      .join('')
    const endpoints = `J${edges[0].from.id} → J${edges.at(-1)!.to.id}`
    const title = `${edges.length} ${edges.length === 1 ? 'section' : 'sections'} · ${metres(distance)} · ${endpoints}`
    return (
      header +
      `<section class="corridor-panel">
      <div class="row"><b>${title}</b><span>${num(count)} of ${num(minutes)} min recorded · ${step} min ${step === 1 ? 'samples' : 'means'}</span></div>
      ${legend(mode)}
      <div class="corridor-grid">
        <div class="corridor-axis">
          <div><span>Travel ↓</span><span>To junction</span><span title="Distance from the upstream end to this junction">km</span></div>
          <div class="corridor-ticks">${axis(this.times)}</div>
          <span title="Highest queue in this period">Peak Q</span>
        </div>
        ${rows}
      </div>
      <div class="corridor-readout"><span>Hover over a section to read speed, queue and flow. Click its name to inspect the road.</span><span data-corridor-value></span></div>
      <p>Traffic moves down the chart. A queue that spreads up the chart over time can indicate spillback. Peak Q is the largest recorded queue on each section.</p>
    </section>`
    )
  }

  center(root: HTMLElement) {
    const grid = root.querySelector<HTMLElement>('.corridor-grid')
    const selected = grid?.querySelector<HTMLElement>('.corridor-selected')
    if (grid && selected)
      grid.scrollTop = selected.offsetTop - (grid.clientHeight - selected.offsetHeight) / 2
  }

  refresh(root: HTMLElement) {
    if (
      this.minute === Math.floor(this.game.sim.time / 60) ||
      root.querySelector('.corridor-grid:hover')
    )
      return
    const scroll = root.querySelector('.corridor-grid')?.scrollTop
    root.innerHTML = this.html()
    const grid = root.querySelector('.corridor-grid')
    if (grid && scroll !== undefined) grid.scrollTop = scroll
    else this.center(root)
  }

  track(event: PointerEvent) {
    const cell = (event.target as Element).closest<HTMLElement>('.corridor-strip')
    if (!cell) return
    const grid = cell.closest<HTMLElement>('.corridor-grid')!
    const { left, width } = cell.getBoundingClientRect()
    const index = readingIndex(this.times, (event.clientX - left) / width)
    const key = cell.dataset.section + '/' + index
    if (grid.dataset.hit === key) return
    grid.dataset.hit = key
    const section = this.sections[Number(cell.dataset.section)]
    const label = readingLabel(this.times[index], this.times[index + 1], section.samples[index])
    grid.style.setProperty('--cursor', position(this.times, this.times[index]))
    grid.style.setProperty('--cursor-end', position(this.times, this.times[index + 1]))
    grid.parentElement!.querySelector('[data-corridor-value]')!.textContent =
      sectionName(section.edge) + ' → ' + section.destination + ' · ' + label
  }
}
