import type { Game } from '../city/game.ts'
import { classes } from '../core/model.ts'
import { turn, type Edge } from '../core/routes.ts'
import { roadTime, routeEstimate } from '../core/travel-time.ts'
import { btn, clock, esc, head, metres, num, row } from './html.ts'
import type { View } from './view.ts'

const junction = (id: number) => btn('node-id/' + id, 'Junction ' + id, 'ref')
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
  const label = control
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
    <p>Signal waits are averages over a cycle. For vehicle detection, the initial estimate uses minimum greens. Extra congestion is the measured delay beyond the usual wait at a junction.</p>
    </section>
    <table><thead><tr><th>Road or junction</th><th>Length</th><th>Time</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
  )
}

export function routePanel(game: Game, v: View) {
  const { routeStart, routeEnd, path } = v
  const controls =
    routeStart !== undefined && routeEnd !== undefined
      ? `<div class="buttons">${btn('swap', 'Reverse')}${btn('replan', 'Recalculate')}</div>`
      : ''
  const summary =
    head('Route planner') +
    `<section><p>Choose two junctions. Recalculate to use the latest traffic and access rules.</p>
    ${row('From', routeStart === undefined ? '—' : junction(routeStart))}
    ${row('To', routeEnd === undefined ? '—' : junction(routeEnd))}
    ${controls}</section>`
  if (routeEnd === undefined) return summary
  if (routeStart === routeEnd)
    return summary + '<section>Choose a different end junction.</section>'
  return summary + (path.length ? breakdown(game, path) : '<section>No drivable route.</section>')
}
