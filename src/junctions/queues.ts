import type { Game } from '../city/game.ts'
import type { Car, Hold } from '../core/driving.ts'
import type { Edge } from '../core/routes.ts'
import { turn } from '../core/routes.ts'
import { btn, esc, row } from '../ui/html.ts'

export const causes: Record<Hold, string> = {
  clear: 'Starting',
  stop: 'Stop sign',
  signal: 'Red signal',
  storage: 'Exit full',
  yield: 'Yielding',
  conflict: 'Path occupied',
  closure: 'Lane blocked',
  leader: 'Following',
}

export function waitReason(car: Car, edge?: Edge) {
  if (car.speed >= 1.4 || !car.hold) return ''
  if (car.hold === 'yield' && edge?.connections.get(car.path[1])?.[car.lane] === 0)
    return 'Waiting to change lanes'
  if (car.hold === 'stop' && edge?.control === 'signal') return 'Stopping before right on red'
  return causes[car.hold]
}

export function approaching(game: Game, edge: Edge) {
  const heads: Car[] = []
  for (const car of game.sim.cars.values()) {
    if (car.path[0] !== edge.id) continue
    if (!heads[car.lane] || heads[car.lane].x < car.x) heads[car.lane] = car
  }
  const rows = heads
    .map((car) => {
      if (edge.length - car.x > 100) return ''
      const exit = game.sim.graph.edges.get(car.path[1])
      const movement = exit ? turn(edge, exit) : 'arrive'
      const state = waitReason(car, edge) || Math.round(car.speed * 3.6) + ' km/h'
      const vehicle = btn(
        'vehicle/' + car.id,
        'Lane ' + (car.lane + 1) + ' · ' + (movement === 'u-turn' ? 'U-turn' : movement),
        'ref',
        'Inspect vehicle ' + car.id,
      )
      const road = exit
        ? btn(
            'focus/' + exit.road.id,
            esc(exit.road.name || 'Road ' + exit.road.id),
            'ref',
            'Inspect exit road',
          )
        : ''
      return row(vehicle, state) + (road ? row('Exit', road) : '')
    })
    .join('')
  return rows ? ' <h3 class="journey">Leading vehicles · last 100 m</h3>' + rows : ''
}
