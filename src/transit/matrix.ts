import type { Game } from '../city/game.ts'
import { btn } from '../ui/html.ts'
import { colour } from './colour.ts'
import { block, ell, paragraph, section } from './components.ts'
import { interchanges } from './connections.ts'
import type { Line, Mode, Stop } from './model.ts'
import type { TransitNetwork } from './network.ts'

type Transfer = { from: Stop; to: Stop; line: Line; seconds: number }
type Hub = { stop: Stop; lines: Set<number>; walks: Map<number, Transfer> }

function retainBest(table: Map<number, Transfer>, link: Transfer) {
  const id = link.line.id
  if (link.seconds < (table.get(id)?.seconds ?? Infinity)) table.set(id, link)
}

// Each row is directional. The quickest change in the other direction can
// start at a different entrance. Only connected pairs need grid cells.
function routes(network: TransitNetwork, lines: Line[]) {
  const hubs = new Map<number, Hub>()
  const rows = lines.map((line) => {
    const best = new Map<number, Transfer>()
    for (const id of line.stops) {
      const from = network.stops.get(id)!
      for (const change of interchanges(network, line, id)) {
        const link = {
          from,
          to: network.stops.get(change.stop)!,
          line: change.line,
          seconds: change.seconds,
        }
        retainBest(best, link)
        if (!hubs.has(id)) hubs.set(id, { stop: from, lines: new Set(), walks: new Map() })
        const hub = hubs.get(id)!
        hub.lines.add(line.id)
        if (change.walk) retainBest(hub.walks, link)
        else hub.lines.add(change.line.id)
      }
    }
    return best
  })
  const stations = [...hubs.values()]
  for (const hub of stations) for (const line of hub.lines) hub.walks.delete(line)
  const reach = (hub: Hub) => hub.lines.size + hub.walks.size
  stations.sort(
    (a, b) =>
      reach(b) - reach(a) || b.lines.size - a.lines.size || a.stop.name.localeCompare(b.stop.name),
  )
  return { rows, stations }
}

function badge(line: Line, n: number) {
  return `<span class="tx-number" style="--tint:${colour(line)}">${n}</span>`
}

function lineGrid(
  lines: Line[],
  arrivals: Line[],
  columns: Map<number, number>,
  rows: Map<number, Transfer>[],
) {
  const top = lines.map((line, i) =>
    btn('tx/line/' + line.id, badge(line, i + 1), 'flat', line.name),
  )
  const body = arrivals.map((line, i) => {
    const column = columns.get(line.id)!
    const label = btn(
      'tx/line/' + line.id,
      badge(line, column) + ell(line.name),
      'flat tx-axis',
      line.name,
    )
    const items = [...rows[i].values()].sort(
      (a, b) => columns.get(a.line.id)! - columns.get(b.line.id)!,
    )
    const cells = items.map(({ line: other, from, to, seconds }) => {
      const walk = from.id !== to.id
      const title =
        line.name +
        ' → ' +
        other.name +
        ' · ' +
        from.name +
        (walk ? ' → ' + to.name : '') +
        ' · ' +
        Math.round(seconds) +
        ' s'
      const button = btn(
        'tx/stop/' + from.id,
        String(Math.round(seconds)),
        walk ? 'tx-walk' : 'tx-same',
        title,
      )
      return `<div style="grid-column:${columns.get(other.id)! + 1}">${button}</div>`
    })
    return `<div class="tx-routes">${label}<span style="grid-column:${column + 1}">—</span>${cells.join('')}</div>`
  })
  return `<div class="tx-matrix" style="--lines:${lines.length}">
    <div class="tx-routes tx-top"><span class="tx-axis">From ↓ / To →</span>${top.join('')}</div>${body.join('')}
  </div>`
}

function stationsList(lines: Line[], columns: Map<number, number>, stations: Hub[]) {
  const list = stations.map(({ stop, lines: served, walks }) => {
    const ids = [...served, ...walks.keys()].map((id) => columns.get(id)!).sort((a, b) => a - b)
    const links = ids.map((n) => {
      const line = lines[n - 1]
      const walk = walks.get(line.id)
      if (!walk)
        return btn('tx/line/' + line.id, badge(line, n), 'flat', line.name + ' at ' + stop.name)
      const title =
        'Walk to ' + walk.to.name + ' · ' + line.name + ' · ' + Math.round(walk.seconds) + ' s'
      return btn('tx/stop/' + walk.to.id, badge(line, n), 'flat tx-walk', title)
    })
    return `<div class="tx-hub">${btn('tx/stop/' + stop.id, ell(stop.name), 'flat', stop.name)}
      <div>${links.join('')}</div></div>`
  })
  return block('Interchanges · ' + list.length, list.join(''))
}

export function matrix(game: Game, mode?: Mode): string {
  const { network } = game.sim.transit
  const lines = [...network.lines.values()].filter((l) => network.patterns.has(l.id))
  if (lines.length < 2)
    return section(paragraph('Connect at least two lines in service to see transfer times.'))
  const columns = new Map(lines.map((line, i) => [line.id, i + 1]))
  const arrivals = lines.filter((line) => !mode || line.mode === mode)
  if (!arrivals.length) return section('No lines of this mode in service.')
  const { rows, stations } = routes(network, arrivals)
  const help = section(
    mode
      ? paragraph('Rows show the selected mode. Columns include connections to every mode.')
      : '',
    '<div class="tx-key"><span class="tx-same"></span>Same stop<span class="tx-walk"></span>Walk between stops</div>',
    paragraph(
      'Times include the walk and a 45 s change, excluding the wait. Select a time to open the stop where you get off.',
    ),
  )
  const table = block('Transfer time · seconds', lineGrid(lines, arrivals, columns, rows) + help)
  const list = stations.length
    ? stationsList(lines, columns, stations)
    : section(
        paragraph('No connections. Share a stop or connect nearby stops with a walking route.'),
      )
  return table + list
}
