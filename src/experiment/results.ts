import { lineResults } from './line-results.ts'
import { districtResults } from './district-results.ts'
import { modeResults } from './mode-results.ts'
import { junctionResults } from './junction-results.ts'
import type { Comparison, Origin } from './outcomes.ts'
import type { Game } from '../city/game.ts'
import { btn, esc, num } from '../ui/html.ts'

const decimal = (n: number) => n.toFixed(1)
function shift(change: number, format: (n: number) => string) {
  const rounded = Number(change.toFixed(1))
  return `<span class="${rounded > 0 ? 'bad' : rounded < 0 ? 'good' : ''}">${rounded > 0 ? '+' : ''}${format(rounded)}</span>`
}

function row(
  label: string,
  a: number | null,
  b: number | null,
  format: (n: number) => string = num,
) {
  const delta = a === null || b === null ? '—' : shift(b - a, format)
  return `<tr><td>${label}</td><td>${a === null ? '—' : format(a)}</td><td>${b === null ? '—' : format(b)}</td><td>${delta}</td></tr>`
}

function zones(game: Game | undefined, origins: Origin[], improvements: boolean) {
  const names = new Set(game?.city.zones.map((z) => z.id))
  const rows = improvements ? origins.slice(-12).reverse() : origins.slice(0, 12)
  return `<div class="row" style="margin-bottom:6px"><h3>Origin impact · total capped time</h3>
    ${btn(improvements ? 'trial/worst' : 'trial/best', improvements ? 'Largest costs' : 'Largest savings')}</div>
    <table><thead><tr><th>Origin</th><th>Trips</th><th title="Unserved trips, reference and candidate">Unserved A / B</th>
    <th>Δ min</th></tr></thead><tbody>
    ${rows
      .map(({ id, name, trips, before: a, after: b }) => {
        const market = game?.city.markets?.find((m) => m.id === -id)
        const exists = id < 0 ? !!market || game?.sim.graph.nodes.has(-id) : names.has(id)
        const label = `<span class="ell" title="${esc(name)}">${esc(name)}</span>`
        const action = market ? 'region/' + market.id : id < 0 ? 'node-id/' + -id : 'zone-id/' + id
        return `<tr><td style="max-width:155px;overflow:hidden;text-overflow:ellipsis">${exists ? btn(action, label, 'flat') : esc(name)}</td>
        <td>${num(trips)}</td><td>${num(trips - a.completed)} / ${num(trips - b.completed)}</td>
        <td>${shift(((b.capped! - a.capped!) * trips) / 60, decimal)}</td></tr>`
      })
      .join('')}</tbody></table>`
}

function spillbackTable(game: Game | undefined, comparison: Comparison['spillback']) {
  if (!comparison?.rows.length) return ''
  const label = (kind?: string) =>
    kind === 'section' ? ' · Section' : kind === 'lanes' ? ' · Lanes' : ''
  const rows = comparison.rows
    .slice(0, 8)
    .map(({ id, from, to, name, before, after, boundaryBefore, boundaryAfter }) => {
      const edge = game?.sim.graph.edges.get(id)
      const present = edge?.from.id === from && edge.to.id === to
      const road = present
        ? btn('focus/' + Math.abs(id), esc(name), 'ref', 'Inspect receiving road ' + Math.abs(id))
        : esc(name)
      const entry = present
        ? btn('node-id/' + from, String(from), 'ref', 'Inspect entry junction ' + from)
        : from
      const change = before === undefined || after === undefined ? '—' : shift(after - before, num)
      return `<tr><td>${road}</td><td>${entry}</td><td>${to}</td><td>${before ?? '—'}${label(boundaryBefore)}</td><td>${after ?? '—'}${label(boundaryAfter)}</td><td>${change}</td></tr>`
    })
  return `<section class="spill-report"><h3>Spillback · ${num(comparison.samples)} readings per direction</h3>
    <table><thead><tr><th>Receiving road</th><th>Entry at</th><th>To</th><th>Blocked A</th><th>Blocked B</th><th>B − A</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <p>Section marks a queue across two parts of one road. Lanes marks a change in lane count. Other readings are at junctions. Each ten-second reading counts once per direction during the measured period. A dash marks a missing section.</p></section>`
}

export function results(
  game: Game | undefined,
  result: Comparison,
  improvements: boolean,
  junction?: number,
  origin?: number,
  line?: number,
  district?: number,
  accessTime?: string,
) {
  const { before: a, after: b, matched, pairedDelta: delta, trips, gained, lost, limit } = result
  const transit = lineResults(result.lines, line)
  const areas = districtResults(result.districts, district, accessTime)
  const signals =
    junctionResults(game, result.junctions, junction) + spillbackTable(game, result.spillback)
  if (!trips)
    return (
      '<section>No trips were requested in this window. Check the reference demand or select a different start time.</section>' +
      transit +
      areas +
      signals
    )
  return `<section class="grid">
    <div>
      <h3>${num(trips)} requests · ${limit} min per trip</h3>
      <table><thead><tr><th>Outcome</th><th>Reference A</th><th>Plan B</th><th>B − A</th></tr></thead>
        <tbody>${row('Capped mean (s)', a.capped, b.capped, decimal)}
          ${row('Unserved', trips - a.completed, trips - b.completed)}
          ${row('Failed', a.failed, b.failed)}
          ${row('Still travelling or waiting', a.unfinished, b.unfinished)}
          ${row('Arrival mean (s)', a.mean, b.mean, decimal)}
          ${row('Arrival P90 (s)', a.p90, b.p90, decimal)}
        </tbody>
      </table>
      <p>The capped mean includes every request. Failed and unfinished trips count as ${limit} min each. Arrival times include the wait to enter the network.</p>
      <p>${num(matched)} arrived in both plans${delta === null ? '' : ', with a mean change of ' + shift(delta, decimal) + ' s'}. ${num(gained)} arrived only in B and ${num(lost)} only in A.</p>
    </div><div>${zones(game, result.origins, improvements)}</div>
  </section>${transit}${areas}${modeResults(result, origin)}${signals}`
}
