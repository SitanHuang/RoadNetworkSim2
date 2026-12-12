import { marketAccess } from '../city/development.ts'
import type { Game } from '../city/game.ts'
import { developmentReport } from '../city/growth-report.ts'
import { endpoint } from '../core/external.ts'
import { btn, esc, num, row, select } from './html.ts'
import { signed } from './growth.ts'

const labels = { local: 'Local · 4.5 min', city: 'City · 10 min', regional: 'Regional · 15 min' }

export function marketName(game: Game) {
  return labels[game.policy.market ?? 'local']
}

export function marketSettings(game: Game) {
  const { policy } = game
  if (policy.mode === 'planned' || policy.mode === 'fixed') return ''
  return (
    select('market', 'Development market', policy.market ?? 'local', labels) +
    '<div id="market-preview" aria-live="polite">' +
    marketPreview(game) +
    '</div>'
  )
}

export function marketPreview(game: Game) {
  const { residents, jobs, building, districts } = developmentReport(game)
  if (!districts.length) return '<p>Longer trips can support development in a wider market.</p>'
  const values = (label: string, total: typeof residents) =>
    `<tr><td>${label}</td><td>${num(total.count)}</td><td>${num(total.target)}</td><td>${signed(total.change)}</td></tr>`
  return `<table><thead><tr><th>City</th><th>Now</th><th>Target</th><th>Next hour</th></tr></thead><tbody>
    ${values('Residents', residents)}${values('Jobs', jobs)}
    </tbody></table>
    <p>If each activity costs the selected number of minutes, access is about 80%. ${num(building)} of ${num(districts.length)} districts can build now. Targets reflect current capacity, access, jobs per resident worker and the city budget.</p>`
}

function percent(value: number) {
  return (Math.floor(value * 1000) / 10).toFixed(1) + '%'
}

export function connectionsPanel(game: Game, id: number) {
  const components = game.connections.get(id)
  const raw = game.access.get(id) ?? 0
  const score = marketAccess(raw, game.policy.market)
  const held = game.policy.mode === 'planned' || game.policy.mode === 'fixed'
  const heading =
    '<h3 class="journey">Access to destinations</h3>' +
    row('Access · ' + marketName(game), percent(score)) +
    (held ? '<p>Access does not affect occupancy in this mode.</p>' : '')
  if (!components?.length)
    return heading + '<p>No occupied destinations or gateways for this activity.</p>'
  const rows = components.map(({ group, cost, mode, penalty, destination }) => {
    if (destination === undefined) return `<tr><td>${group}</td><td colspan="3">No route</td></tr>`
    const name = endpoint(game.city, destination) ?? 'Unnamed'
    const target = destination < 0 ? 'node-id/' + -destination : 'zone-id/' + destination
    const place = btn(
      target,
      '<span class="ell">' + esc(name) + '</span>',
      'ref',
      name + ' · Right-click to locate',
    )
    const weight = penalty ?? 0
    const tip =
      ((cost - weight) / 60).toFixed(1) +
      ' min travel cost + ' +
      (weight / 60).toFixed(1) +
      ' min for destination size'
    return `<tr><td>${group}</td><td>${place}</td><td>${mode}</td><td title="${tip}">${(cost / 60).toFixed(1)}</td></tr>`
  })
  return (
    heading +
    `<table class="connections"><thead><tr><th>Activity</th><th>Best site</th><th>Mode</th><th title="Travel cost with a penalty for smaller destinations">Min</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <p>${score === raw ? '' : 'Before market adjustment · ' + percent(raw) + '. '}Hover over the minutes for travel and size costs.</p>`
  )
}
