import type { Game } from '../../city/game.ts'
import type { Zone } from '../../core/model.ts'
import { btn, esc, head, num, row, tabs } from '../html.ts'

type Report = ReturnType<Game['sim']['mobility']['report']>
const metrics = { parking: 'Parking', drive: 'Drive', transit: 'Transit', unserved: 'Unserved' }
export type MobilityMetric = keyof typeof metrics

const bands = {
  parking: [
    [0, '#548e86', '<60% reserved'],
    [0.6, '#bcaa5b', '60–85%'],
    [0.85, '#d77f44', '85–100%'],
    [1, '#b54330', 'Full'],
    [Infinity, '#726778', 'No spaces'],
  ],
  drive: [
    [0, '#cadce2', '<25% by car'],
    [0.25, '#87b2c4', '25–50%'],
    [0.5, '#4d84a1', '50–75%'],
    [0.75, '#23546e', '≥75%'],
  ],
  transit: [
    [0, '#d0ded8', '<5% transit'],
    [0.05, '#91c4b2', '5–15%'],
    [0.15, '#44968e', '15–30%'],
    [0.3, '#116664', '≥30%'],
  ],
  unserved: [
    [0, '#79a59f', '<1% unserved'],
    [0.01, '#d0b56d', '1–5%'],
    [0.05, '#df854f', '5–15%'],
    [0.15, '#b4442b', '≥15%'],
  ],
} as const
const descriptions = {
  parking:
    'Share of destination spaces reserved now. Housing is excluded. Select a district to change the supply or fee.',
  transit: 'Share of local decisions involving public transport, including park &amp; ride.',
  drive:
    'Share of local decisions to drive directly to the destination. Taxis and park &amp; ride are counted separately.',
  unserved: 'Share of local requests for which no available mode could be used.',
}
export function mobilityLegend(metric: MobilityMetric) {
  return [
    ...bands[metric].map(([, color, title]) => [color, title] as const),
    ['#dadddf', metric === 'parking' ? 'Housing' : 'No requests'] as const,
  ]
}

const period = 'Current and previous 23 clock hours'
const scope = 'Matched returns, service vehicles and regional connections are excluded.'
const choices = {
  car: 'Private car',
  taxi: 'Taxi',
  walk: 'Walk only',
  transit: 'Public transport',
  parkRide: 'Park &amp; ride',
  unserved: 'Unserved',
}
const percent = (n: number, total: number) => (total ? ((100 * n) / total).toFixed(1) + '%' : '—')

function distribution(report: Report) {
  const cells = (Object.keys(choices) as (keyof typeof choices)[]).map((mode) => {
    const count = report[mode]
    const share = percent(count, report.total)
    return `<tr><td>${choices[mode]}</td><td>${num(count)}</td><td style="--share:${report.total ? share : '0%'}">${share}</td></tr>`
  })
  return `<table class="choice-table" data-requests="${report.total}"><thead><tr><th>Local decisions</th><th>Requests</th><th>Share</th></tr></thead><tbody>
    ${cells.join('')}</tbody><tfoot><tr><td>All requests</td><td>${num(report.total)}</td><td></td></tr></tfoot></table>`
}

function indicators(report: Report) {
  return (
    row('Car available', num(report.carAvailable)) +
    row('Transit without a car', num(report.dependent)) +
    row('Parking full on request', num(report.parkingFull))
  )
}

function parking(game: Game, zone: Zone) {
  const spaces = game.sim.mobility.spaces(game.city, zone)
  const held = game.sim.mobility.occupied(zone.id)
  return { spaces, held }
}

export function districtReport(game: Game, zone: Zone) {
  if (!game.city.mobility) return ''
  const report = game.sim.mobility.report(zone.id)
  const { spaces, held } = parking(game, zone)
  const use =
    zone.use === 'housing' ? '' : row('Reserved now / spaces', num(held) + ' / ' + num(spaces))
  return `<h3 class="journey">Local travel decisions</h3>${use}
    <p>${period} · Each request to or from this district counts once.</p>
    ${distribution(report)}${indicators(report)}
    <p>Parking can be full even if another mode is chosen. ${scope}</p>`
}

export function cityReport(game: Game) {
  if (!game.city.mobility) return ''
  const report = game.sim.mobility.report()
  return `<section class="mobility-stats"><div class="row"><strong>Local travel decisions · current and previous 23 clock hours</strong>${btn('mobility-map', 'Mobility map')}</div>
  <div class="grid"><div>${distribution(report)}</div>
  <div>${indicators(report)}
    <p>Transit without a car counts people who chose public transport when no car was available. Parking full includes requests where another mode was chosen.</p>
    <p>Choices are recorded before departure. ${scope}</p></div></div></section>`
}

type Reading = { zone: Zone; count: number; share: number; value: string }
function reading(game: Game, zone: Zone, metric: MobilityMetric): Reading | undefined {
  if (metric === 'parking') {
    if (zone.use === 'housing') return
    const { spaces, held } = parking(game, zone)
    return {
      zone,
      count: held,
      share: spaces ? held / spaces : Infinity,
      value: spaces ? num(held) + ' / ' + num(spaces) : 'No spaces',
    }
  }
  const r = game.sim.mobility.report(zone.id)
  if (!r.total) return
  const count =
    metric === 'drive' ? r.car : metric === 'transit' ? r.transit + r.parkRide : r.unserved
  return { zone, count, share: count / r.total, value: percent(count, r.total) }
}

export function mobilityHint(game: Game, id: number, metric: MobilityMetric) {
  const zone = game.city.zones.find((z) => z.id === id)!
  if (!game.city.mobility) return zone.name
  const result = reading(game, zone, metric)
  if (!result) return zone.name + (metric === 'parking' ? ' · Housing' : ' · No requests')
  const amount =
    metric === 'parking'
      ? ''
      : num(result.count) + ' of ' + num(game.sim.mobility.report(id).total) + ' · '
  return zone.name + ' · ' + metrics[metric] + ' · ' + amount + result.value
}

const cache = new WeakMap<Game, { key: string; colors: Map<number, string>; ranked: Reading[] }>()
function overview(game: Game, metric: MobilityMetric) {
  const key = [game.revision, Math.floor(game.sim.time / 10), metric].join('/')
  const old = cache.get(game)
  if (old?.key === key) return old
  const colors = new Map<number, string>()
  const ranked: Reading[] = []
  if (game.city.mobility)
    for (const zone of game.city.zones) {
      const r = reading(game, zone, metric)
      if (!r) continue
      const band = bands[metric].findLast(([limit]) => r.share >= limit)!
      colors.set(zone.id, band[1])
      if (metric === 'parking' || r.count) ranked.push(r)
    }
  ranked.sort((a, b) =>
    metric === 'parking'
      ? b.share - a.share || b.count - a.count
      : b.count - a.count || b.share - a.share,
  )
  const current = { key, colors, ranked: ranked.slice(0, 10) }
  cache.set(game, current)
  return current
}
export function mobilityPaint(game: Game, metric: MobilityMetric) {
  return overview(game, metric).colors
}

export function mobilityOverview(game: Game, metric: MobilityMetric) {
  const title = head('Mobility', '')
  if (!game.city.mobility)
    return (
      title +
      '<section>Enable <b>Car access and parking</b> in City to compare local travel choices.<div class="buttons">' +
      btn('city/mobility', 'City settings') +
      '</div></section>'
    )
  const report = game.sim.mobility.report()
  const { ranked } = overview(game, metric)
  const parking = metric === 'parking'
  const empty = {
    drive: 'No direct car trips in this period.',
    transit: 'No public transport trips in this period.',
    unserved: 'All requests had a travel option.',
    parking: 'No destination districts yet.',
  }
  const caption = parking
    ? 'Ranked by share reserved.'
    : 'Ranked by the selected count. Trips to or from a district count once.'
  const rows = ranked
    .map(
      ({ zone, value, count }) =>
        `<tr><td>${btn('zone-id/' + zone.id, `<span class="ell">${esc(zone.name)}</span>`, 'ref', zone.name)}</td>${parking ? '' : '<td>' + num(count) + '</td>'}<td>${value}</td></tr>`,
    )
    .join('')
  return `${title}<section>
      ${tabs('mobility-metric', metrics, metric)}
      <p>${descriptions[metric]}</p>
      ${rows ? `<table class="mobility-rank"><thead><tr><th>District</th>${parking ? '<th>Reserved / spaces</th>' : '<th>' + metrics[metric] + '</th><th>Share</th>'}</tr></thead><tbody>${rows}</tbody></table><p>${caption}</p>` : '<p>' + (!parking && !report.total ? 'No requests yet.' : empty[metric]) + '</p>'}
    </section>
    <section><div class="row"><strong>Citywide</strong>${btn('city/mobility', 'City settings', 'ref')}</div>
      <p>${period}</p>
      ${distribution(report)}${indicators(report)}<p>${scope}</p>
    </section>`
}
