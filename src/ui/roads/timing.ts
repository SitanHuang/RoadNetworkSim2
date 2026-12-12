import type { Game } from '../../city/game.ts'
import type { Edge } from '../../core/routes.ts'
import {
  alignGreens,
  balanceGreens,
  bandwidth,
  greenWindow,
  progression,
  signalRuns,
} from '../../junctions/progression.ts'
import { queueReadings } from './queue-frequency.ts'
import { greenLabel, greenDefinition } from './signals.ts'
import { btn, clock, el, esc, head, select, tabs } from '../html.ts'
import { corridorEdges } from '../../junctions/corridor.ts'
import { destination } from './corridor.ts'
import { heading } from './direction.ts'
import { timeSpace, windowLabel } from './time-space.ts'

type Start = { name: string; run: number[] }

export class SignalTiming {
  private game: Game
  private id: number
  private edges: Edge[] = []
  private starts: Start[] = []
  private first = 0
  private count = 5
  private speed: number
  private offsets = new Map<number, number>()

  private minutes: number
  private returning = false

  constructor(game: Game, id: number, minutes: number) {
    this.minutes = minutes
    this.game = game
    this.id = id
    this.speed = game.sim.graph.edges.get(id)!.road.speed
    this.direction(id)
  }

  private direction(id: number) {
    const graph = this.game.sim.graph
    this.id = id
    this.returning = false
    const edges = corridorEdges(graph, id)
    this.edges = edges
    const anchor = edges.findIndex((e) => e.id === id)
    this.starts = []
    let best = Infinity
    for (const indices of signalRuns(edges)) {
      for (let i = 0; i < indices.length - 1; i++) {
        const run = indices.slice(i, i + 8)
        const node = edges[run[0]].to
        const midpoint = (run[0] + run[Math.min(this.count, run.length) - 1]) / 2
        const score = Math.abs(midpoint - anchor) + Math.max(0, this.count - run.length)
        if (score < best) {
          best = score
          this.first = this.starts.length
        }
        this.starts.push({ name: 'J' + node.id + ' · ' + node.cycle + ' s', run })
      }
    }
    this.offsets.clear()
  }

  private get run() {
    return this.starts[this.first].run.slice(0, this.count)
  }

  private route() {
    return progression(this.game.sim.graph, this.edges, this.run, this.speed)
  }

  private plot() {
    const { outward, back } = this.route()
    const route = this.returning && back ? back : outward
    const { start, width } = bandwidth(route, this.offsets)
    const window = width
      ? 'Depart ' +
        start.toFixed(1) +
        '–' +
        (start + width).toFixed(1) +
        ' s after the first green begins'
      : 'No continuous green window'
    return `<div class="timing-readout">
      <span>Green band · current → draft</span>
      ${back ? tabs('timing', { 'plot-out': 'Forward ' + windowLabel(outward, this.offsets), 'plot-back': 'Return ' + windowLabel(back, this.offsets) }, this.returning ? 'plot-back' : 'plot-out') : 'Forward ' + windowLabel(outward, this.offsets) + ' · No return approach'}
      <strong>${window}</strong></div>
      ${timeSpace(route, this.offsets)}
      <div class="timing-key"><span>Seconds from first green</span><span class="go">Green</span><span class="stop">Red or clearance</span>
      <span>${width ? 'Shaded band · uninterrupted departures' : 'Dashed line · travel without stops'}</span></div>`
  }

  html() {
    const graph = this.game.sim.graph
    const road = graph.edges.get(this.id)!.road
    const opposite = graph.edges.get(-road.id)
    const direction = opposite
      ? tabs(
          'timing',
          { forward: heading(graph.edges.get(road.id)!), reverse: heading(opposite) },
          this.id > 0 ? 'forward' : 'reverse',
        )
      : 'One way · ' + heading(graph.edges.get(this.id)!)
    const title = head('Signal timing · ' + (road.name || 'Road ' + road.id), 'close')
    const intro = `<section class="timing-controls">${direction}`
    if (!this.starts.length)
      return (
        title +
        intro +
        `</section><section>This direction needs at least two fixed signals with the same cycle. A stop sign, a detector or a different cycle ends the group. Check the straightest legal continuation of this road class in Corridor history.</section>`
      )
    const starts = Object.fromEntries(this.starts.map(({ name }, i) => [i, name]))
    const counts = Object.fromEntries(
      this.starts[this.first].run.slice(1).map((_, i) => [i + 2, String(i + 2)]),
    )
    const street = new Set(this.edges.map((e) => e.road.id))
    const { outward, back } = this.route()
    const route = this.returning && back ? back : outward
    const rows = route
      .map(({ edge, seconds }) => {
        const node = edge.to
        const current = node.offset % node.cycle
        const name = destination(graph, edge, street)
        const label = 'J' + node.id + (name === 'J' + node.id ? '' : ' · ' + name)
        const observed = queueReadings(this.game, edge.id, this.minutes)
        const queue = observed ? (observed.queue / 6).toFixed(1) : '—'
        const missed = observed?.greens ? greenLabel(observed) : '—'
        return `<tr><td>${btn('node-id/' + node.id, esc(label), 'ref', 'Inspect junction ' + node.id + ' and close the draft')}</td><td>${edge.primary ? 'Main' : 'Cross'}</td>
      <td>${Number(greenWindow(edge).duration.toFixed(1))}</td><td data-travel>${seconds.toFixed(1)}</td><td title="Time queued in vehicle-minutes · ${observed?.samples ?? 0} ten-second readings">${queue}</td><td title="${greenDefinition}">${missed}</td><td>${current}</td>
      <td><input type="number" required min="0" step="1" max="${node.cycle - 1}" value="${this.offsets.get(node.id) ?? current}" aria-label="Offset at J${node.id}" data-field="timing/${node.id}" title="Increasing the offset advances the green at this junction, in seconds"></td></tr>`
      })
      .join('')
    const speed = `<label>km/h <input type="number" required min="5" max="160" value="${this.speed}" data-field="timing/speed" title="Travel speed between signals, capped at each posted limit"></label>`
    return (
      title +
      `<div class="timing-panel">${intro}
      ${select('timing/first', 'First', this.first, starts)}
      ${select('timing/count', 'Signals', this.run.length, counts)}
      ${speed}
      <span class="space"></span>
      ${btn('timing/align', 'Align greens', '', 'Centre each green on the arrival from the first signal at the chosen speed')}
      ${back ? btn('timing/balance', 'Both ways', '', 'Try offsets that increase the narrower of the forward and return bands') : ''}
      ${btn('timing/reset', 'Reset', '', 'Restore current offsets')}
      <button class="solid" data-action="timing/apply" ${this.offsets.size ? '' : 'disabled'}>Apply offsets</button>
    </section><section id="timing-plot">${this.plot()}</section>
    <section><div class="row timing-note"><b>${this.returning ? 'Return' : 'Forward'} approaches</b><span>Observed queue and missed greens · ${this.minutes} min to ${clock(this.game.sim.time)}</span></div><table><thead><tr><th>Junction</th><th>Phase</th><th>Green (s)</th><th>Travel (s)</th><th title="Queued vehicle-minutes">Veh·min</th><th title="${greenDefinition}">Missed</th><th>Offset (s)</th><th>Draft (s)</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <p>Speed is capped at each posted limit. Queues, turns and acceleration can interrupt the band. ${back ? 'Switch between Forward and Return to inspect this draft. ' : ''}Changing the corridor or group resets it. Apply once, then use Statistics → Compare plans → Use previous layout to measure the effect on trips.</p></section></div>`
    )
  }

  change(key: string, value: number) {
    if (key === 'first' || key === 'count') {
      if (key === 'first') this.first = value
      else this.count = value
      this.returning = false
      this.offsets.clear()
      el('modal').innerHTML = this.html()
      return
    }
    if (key === 'speed') {
      this.speed = value
      const { outward, back } = this.route()
      const route = this.returning && back ? back : outward
      el('modal')
        .querySelectorAll('[data-travel]')
        .forEach((cell, i) => (cell.textContent = route[i].seconds.toFixed(1)))
    } else this.offset(Number(key), value)
    el('timing-plot').innerHTML = this.plot()
    el('modal').querySelector<HTMLButtonElement>('[data-action="timing/apply"]')!.disabled =
      !this.offsets.size
  }

  private offset(id: number, value: number) {
    const node = this.game.sim.graph.nodes.get(id)!
    if (value === node.offset % node.cycle) this.offsets.delete(id)
    else this.offsets.set(id, value)
  }

  action(command: string) {
    if (command === 'plot-out' || command === 'plot-back') this.returning = command === 'plot-back'
    if (command === 'reverse' || command === 'forward') {
      const id = Math.abs(this.id) * (command === 'reverse' ? -1 : 1)
      if (id !== this.id) this.direction(id)
    }
    if (command === 'reset') this.offsets.clear()
    if (command === 'align' || command === 'balance' || command === 'apply') {
      for (const input of el('modal').querySelectorAll('input')) if (!input.reportValidity()) return
      if (command !== 'apply') {
        const { outward, back } = this.route()
        const route = this.returning && back ? back : outward
        const other = this.returning ? outward : back
        const aligned =
          command === 'balance' && other ? balanceGreens(route, other) : alignGreens(route)
        const first = route[0].edge.to
        const offset = this.offsets.get(first.id) ?? first.offset
        for (const [id, n] of aligned)
          this.offset(id, (n + offset - (first.offset % first.cycle) + first.cycle) % first.cycle)
      } else {
        this.game.edit((city) => {
          for (const node of city.nodes) node.offset = this.offsets.get(node.id) ?? node.offset
        })
        return true
      }
    }
    el('modal').innerHTML = this.html()
  }
}
