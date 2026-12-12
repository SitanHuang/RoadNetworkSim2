import type { Game } from '../city/game.ts'
import type { Edge } from '../core/routes.ts'
import { clock, el, esc, row } from '../ui/html.ts'
import { approaches } from './diagram.ts'

export function laneReport(game: Game, edge: Edge) {
  const { graph, cars, laneStats, time } = game.sim
  const lanes = laneStats.read(edge)
  const end = Math.floor(time / 60) * 60
  const period = lanes ? clock(end - 60) + '–' + clock(end) : 'Awaiting first full minute'
  // The display receives vehicle positions but lane lists stay in the worker.
  const queue = Array<number>(edge.road.lanes).fill(0)
  for (const car of cars.values()) if (car.path[0] === edge.id && car.speed < 1.4) queue[car.lane]++

  const rows = queue
    .map((n, i) => {
      const lane = lanes?.[i]
      return `<tr><td>${i + 1}</td><td>${n}</td><td>${lane?.crossed ?? '—'}</td>
      <td>${lane?.required ?? '—'}</td><td>${lane?.missed ?? '—'}</td></tr>`
    })
    .join('')
  const id = edge.to.id
  const arms = approaches(graph.incoming.get(id)!, graph.outgoing.get(id)!)
  const movements: string[] = []
  const waits: string[] = []
  lanes?.forEach((lane, i) => {
    const from = 'Lane ' + (i + 1)
    for (const { exit, to, count } of lane.movements) {
      const arm = arms.find((a) => a.exit?.id === exit)!
      const label = to === undefined ? ' · Missed ' + arm.key : ' → ' + arm.key + (to + 1)
      const name = `<span title="${esc(arm.label)}">${from}${label}</span>`
      movements.push(row(name, count))
    }
    if (lane.mergeSeconds) waits.push(row(from + ' · Merge wait', lane.mergeSeconds + ' veh·s'))
    if (lane.throughSeconds)
      waits.push(row(from + ' · Through behind turn', lane.throughSeconds + ' veh·s'))
  })
  return `<section><h3>Lane use · ${period}</h3>
    <table><thead><tr><th>Lane</th><th title="Vehicles below 5 km/h now">Queue</th>
    <th title="Vehicles that entered the next road section">Crossed</th>
    <th title="Required lane changes out of this lane">Changes</th>
    <th title="Detours after drivers missed their planned movement">Missed</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <p>Queue is live. Other counts cover the last full minute on the applied layout.</p>
    ${movements.length ? '<h3>Vehicles by connection</h3>' + movements.join('') : ''}
    ${
      waits.length
        ? '<h3>Estimated waiting time</h3>' +
          waits.join('') +
          '<p>Each queued vehicle at a ten-second reading contributes ten vehicle-seconds.</p>'
        : ''
    }
  </section>`
}

export function updateLaneReport(game: Game, edge: Edge) {
  const panel = el('lane-report')
  const html = laneReport(game, edge)
  if (panel.innerHTML !== html) panel.innerHTML = html
}
