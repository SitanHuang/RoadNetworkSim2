import { alternatives, type Alternatives } from '../transit/alternatives.ts'
import { stepColor } from './map/journey.ts'
import type { Game } from '../city/game.ts'
import { classes } from '../core/model.ts'
import { rightOnRed, turn, type Edge } from '../core/routes.ts'
import { roadTime, routeEstimate } from '../core/travel-time.ts'
import { btn, clock, esc, head, metres, num, row } from './html.ts'
import type { View } from './view.ts'

const seconds = (time: number) => time.toFixed(1) + ' s'

function elapsed(time: number) {
  const value = Math.round(time)
  return (value >= 60 ? num(Math.floor(value / 60)) + ' min ' : '') + (value % 60) + ' s'
}

function movement(edge: Edge, exit: Edge) {
  const cost = edge.penalty[edge.next.indexOf(exit)]
  if (!cost) return ''
  const control =
    edge.control === 'signal'
      ? edge.phase
        ? 'Actuated signal'
        : 'Signal'
      : edge.control === 'stop'
        ? 'Stop'
        : edge.controlWait
          ? 'Yield'
          : ''
  const direction = turn(edge, exit)
  const label = rightOnRed(edge, exit)
    ? 'Right on red · stop and yield'
    : direction === 'u-turn'
      ? control
        ? control + ' · U-turn'
        : 'U-turn'
      : control
        ? control + ' · ' + direction
        : direction === 'left'
          ? 'Left turn'
          : 'Right turn'
  const link = btn('node-id/' + edge.to.id, label, 'ref', 'Inspect junction ' + edge.to.id)
  return `<tr><td colspan="2">${link}</td><td>+${seconds(cost)}</td></tr>`
}

function breakdown(game: Game, path: number[]) {
  const { graph, time } = game.sim
  const estimate = routeEstimate(graph, path)
  const edges = path.map((id) => graph.edges.get(id)!)
  const distance = edges.reduce((total, e) => total + e.length, 0)
  const rows = edges.map((e, i) => {
    const name = e.road.name || classes[e.road.kind].title + ' ' + e.road.id
    const link = btn('focus/' + e.road.id, esc(name), 'ref')
    const next = edges[i + 1]
    return (
      `<tr><td>${link}</td><td>${metres(e.length)}</td><td>${seconds(roadTime(graph, [e.id]))}</td></tr>` +
      (next ? movement(e, next) : '')
    )
  })
  return (
    head('Car route · ' + clock(time), '') +
    `<section>
    ${row('Length', metres(distance))}
    ${row('Estimated time', '<strong>' + elapsed(estimate.total) + '</strong>')}
    ${row('Free flow', seconds(estimate.running))}
    ${row('Signals', seconds(estimate.signals))}
    ${row('Stops and yields', seconds(estimate.stops))}
    ${row('Turns', seconds(estimate.turns))}
    ${row('Extra congestion', seconds(estimate.congestion))}
    ${row('Incidents', seconds(estimate.disruption))}
    ${edges.some((edge, i) => i + 1 < edges.length && rightOnRed(edge, edges[i + 1])) ? '<p>For right turns allowed on red, the average stop is included under Stops and yields.</p>' : ''}
    <p>Signal waits are averages over a cycle. For vehicle detection, the initial estimate uses minimum greens. Extra congestion is the measured delay beyond the usual wait at a junction.</p>
    </section>
    <table><thead><tr><th>Road or junction</th><th>Length</th><th>Time</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
  )
}

const modes = { car: 'Car', walk: 'Walk', transit: 'Transit', park: 'Park & ride' }
type Choice = keyof typeof modes
const choices = Object.keys(modes) as Choice[]
const minutes = (seconds: number) => (seconds / 60).toFixed(1)

// Keep all four estimates and the detailed road delays at the same departure.
export class RouteComparison {
  readonly estimates: Alternatives
  readonly details: string
  mode: Choice
  focus?: number

  constructor(game: Game, from: number, to: number, preferred: Choice = 'car') {
    this.estimates = alternatives(game.sim, from, to)
    const path = this.estimates.car?.path
    this.details = path ? breakdown(game, path) : ''
    this.mode = this.estimates[preferred]
      ? preferred
      : (choices.find((key) => this.estimates[key]) ?? 'car')
  }

  get current() {
    return this.estimates[this.mode]
  }

  select(key: Choice) {
    this.mode = key
    this.focus = undefined
  }

  action(v: View, key: string, index: number) {
    if (key === 'fit' || key === 'step') {
      this.focus = key === 'step' ? index : undefined
      const steps = this.current!.steps
      const points = this.focus === undefined ? steps.flatMap((s) => s.points) : steps[index].points
      if (points.length) v.fitPoints(points)
    } else this.select(key as Choice)
    v.dirty = true
  }
}

function comparison(plan: RouteComparison) {
  const { estimates, mode, current } = plan
  const rows = choices.map((key) => {
    const option = estimates[key]
    const label = modes[key]
    if (!option) return '<tr><td>' + label + '</td><td>—</td><td>—</td></tr>'
    const action = 'route-choice/' + key
    return `<tr data-action="${action}" class="${key === mode ? 'chosen' : ''}"><td>${btn(action, label, 'ref', 'Trace ' + label + ' on the map')}</td><td>${minutes(option.seconds)}</td><td>${minutes(option.cost)}</td></tr>`
  })
  const table = `<table class="route-options"><thead><tr><th>Depart ${clock(estimates.time)}</th><th>Elapsed · min</th><th title="Generalised travel cost in equivalent minutes">Weighted · min</th></tr></thead><tbody>${rows.join('')}</tbody></table>
  <section class="route-notes"><p>Weighted time includes the extra cost of walking, waiting and changing lines. A dash means no route was found.</p>
  <details><summary>Cost assumptions</summary><p>Both endpoints are junctions, so car availability, district parking and trip purpose are excluded. Walking and station parking count 1.7×, expected waits 1.8× and bus running time 1.15×. Longer walks to the first stop and from the last stop cost extra. Each is searched up to 2.5 km. Each transfer adds two weighted minutes. For frequent service, the expected wait can differ from the timetable. Walk-only journeys are limited to 4 km. Up to two transfers are considered.</p>
  <p>With Mobility enabled, variable running times can increase the weighted cost of transit. The arrival estimate stays the same for a given route.</p></details></section>`
  if (!current) return table + '<section>No route was found within the search limits.</section>'
  if (mode === 'car') return table + plan.details
  const risk = current.reliability
    ? row('Weighted time before reliability', elapsed(current.cost - current.reliability)) +
      row('Reliability', '+' + seconds(current.reliability)) +
      row('Total weighted time', elapsed(current.cost))
    : ''
  const steps = current.steps
    .map((step, i) => {
      const title =
        step.mode === 'rail' ? 'Regional rail' : step.mode[0].toUpperCase() + step.mode.slice(1)
      return `<button class="route-step ${plan.focus === i ? 'active' : ''}" data-action="route-choice/step/${i}" title="Locate this step on the map"><span class="route-swatch" style="--stroke:${stepColor(step)}">${title}</span><span>${esc(step.label)}</span><span>${elapsed(step.seconds)}</span></button>`
    })
    .join('')
  return (
    table +
    `<section><div class="row"><b>${modes[mode]}</b><span>Arrive ${clock(estimates.time + current.seconds)}</span></div>${risk}</section>` +
    steps
  )
}

export function routePanel(game: Game, v: View) {
  const { routeStart, routeEnd, comparison: plan } = v
  const complete = routeStart !== undefined && routeEnd !== undefined
  const fields = (['From', 'To'] as const)
    .map((label, i) => {
      const id = i ? routeEnd : routeStart
      return `<label>${label}<input id="route-${i}" type="number" required min="1" placeholder="ID" title="${label} junction number" value="${id ?? ''}"></label>`
    })
    .join('')
  const summary =
    head('Route planner') +
    `<section>
    ${complete ? '' : '<p>Choose two junctions on the map or enter their numbers.</p>'}
    <div class="route-fields">${fields}${btn('replan', complete ? 'Recalculate' : 'Compare', 'solid')}</div>
    ${complete ? '<div class="buttons">' + btn('swap', 'Reverse') + (plan?.current ? btn('route-choice/fit', 'Fit route') : '') + '</div>' : ''}</section>`
  if (!complete) return summary
  if (routeStart === routeEnd)
    return summary + '<section>Choose a different end junction.</section>'
  return summary + (plan ? comparison(plan) : '')
}
