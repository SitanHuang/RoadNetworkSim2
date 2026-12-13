import type { Game } from '../city/game.ts'
import type { Road } from '../core/model.ts'
import { at } from '../core/geometry.ts'
import { btn, clock, esc, input, row, select } from './html.ts'

export function incidentList(game: Game, road?: number) {
  const { active, past } = game.sim.incidents
  const show = active.filter((i) => !road || Math.abs(i.edge) === road)
  const items = show
    .map((i) => {
      const t = game.sim.traffic.get(i.edge)!
      return `<div class="row">${btn('focus/' + Math.abs(i.edge), esc(t.edge.road.name || 'Road ' + Math.abs(i.edge)) + ' → ' + t.edge.to.id, 'flat')}
      ${btn('clearIncident/' + i.id, 'Clear')}</div>
      ${row(i.kind + ' · ' + i.cause, 'Lane ' + (i.lane + 1) + ' · ' + t.queue + ' queued')}
      ${row('Clearance', clock(i.end) + ' · ' + Math.ceil((i.end - game.sim.time) / 60) + ' min')}`
    })
    .join('')
  if (road) return items
  return `<section><h3>Lane closures · ${show.length} active</h3>${items || '<p>Select a road to block a lane or start roadworks.</p>'}
  ${
    past.length
      ? '<p>Recently cleared</p>' +
        past
          .slice(0, 5)
          .map((i) =>
            row(
              esc(game.sim.graph.edges.get(i.edge)?.road.name || 'Road ' + Math.abs(i.edge)) +
                ' · ' +
                i.cause,
              clock(i.start) + '–' + clock(i.end),
            ),
          )
          .join('')
      : ''
  }</section>`
}

export function incidentTools(game: Game, r: Road) {
  if (r.closed) return ''
  const options: Record<number, string> = { [r.id]: 'To junction ' + r.b }
  if (!r.oneWay) options[-r.id] = 'To junction ' + r.a
  return `<section><div id="closures">${incidentList(game, r.id)}</div>
    <details><summary>Block a lane</summary>
    ${select('edge', 'Direction', r.id, options)}
    ${select('lane', 'Lane from left', 0, Object.fromEntries(Array.from({ length: r.lanes }, (_, i) => [i, String(i + 1)])))}
    ${input('percent', 'Along road (%)', 60, 'min="1" max="99"')}
    ${input('clearance', 'Duration (min)', 15, 'min="1" max="240"')}
    <div class="buttons">${btn('block/Crash', 'Simulate crash')}${btn('block/Works', 'Roadworks')}</div></details></section>`
}

export function drawIncidents(
  ctx: CanvasRenderingContext2D,
  game: Game,
  z: number,
  underground = false,
) {
  for (const i of game.sim.incidents.active) {
    const e = game.sim.graph.edges.get(i.edge)!
    if (!!e.road.tunnel !== underground) continue
    const p = at(e.road.points, i.edge > 0 ? i.x : e.length - i.x)
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.scale(1 / z, 1 / z)
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#fff'
    ctx.fillStyle = i.kind === 'Crash' ? '#b8331a' : '#a56713'
    ctx.beginPath()
    ctx.moveTo(0, -11)
    ctx.lineTo(10, 7)
    ctx.lineTo(-10, 7)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.fillRect(-1, -4, 2, 5)
    ctx.fillRect(-1, 3, 2, 2)
    ctx.restore()
  }
}
