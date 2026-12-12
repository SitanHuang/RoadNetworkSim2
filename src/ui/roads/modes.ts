import type { Game } from '../../city/game.ts'
import type { Direction } from './analysis.ts'
import { roadCounts, roadMode } from '../../core/road-mix.ts'
import { modeTable } from '../mode-table.ts'
import { roadWindowButtons } from './charts.ts'
import { junction } from './direction.ts'
import { roadExits } from './history.ts'

export function roadModes(game: Game, rows: Direction[], minutes: number) {
  const live = rows.map(({ edge, lanes }) => {
    const counts = roadCounts()
    for (const lane of lanes) for (const car of lane.cars) counts[roadMode(car)]++
    return { id: edge.id, title: junction(edge), counts }
  })
  const history = live.map(({ id, title }) => ({ title, ...roadExits(game, id, minutes) }))
  const samples = [...new Set(history.map((h) => h.samples))]
  const coverage =
    samples.length > 1 ? samples.join(' / ') + ' min by direction' : samples[0] + ' min recorded'
  const exits = samples.some((n) => n > 0)
    ? `<h3>Vehicle exits · ${coverage}</h3>${modeTable(history)}`
    : '<p>Exit counts start at the next minute.</p>'
  return `<h3>Vehicles here now</h3>${modeTable(live)}${roadWindowButtons(minutes)}${exits}
    <p>Shares are per direction. Each bus counts as one vehicle. Exits include turns and arrivals along the road.</p>`
}
