import type { Direction } from '../../mobility/state.ts'
import { develops } from '../../city/development.ts'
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
    'Share of destination spaces reserved now. Housing is excluded. Select a zone to change the supply or fee.',
  transit: 'Share of local decisions involving public transport, including park &amp; ride.',
  drive:
    'Share of local decisions to drive directly to the destination. Taxis and park &amp; ride are counted separately.',
  unserved: 'Share of local requests for which no available mode could be used.',
}
const directions = { both: 'Both', origin: 'Originating', destination: 'Destination' }
const measures = { share: 'Mode share', volume: 'Volume', rate: 'Per resident / job' }
export type Measure = keyof typeof measures
const directionNotes = {
  both: 'Each request to or from a zone counts once.',
  origin: 'Requests starting in each zone.',
  destination: 'Requests bound for each zone, counted before departure.',
}

function scale(metric: MobilityMetric, measure: Measure) {
  if (metric === 'parking' || measure === 'share') return bands[metric]
  const cuts = measure === 'volume' ? [0, 1, 10, 100, 1000] : [0, Number.EPSILON, 0.01, 0.1, 0.5]
  const labels =
    measure === 'volume'
      ? ['0', '1–9', '10–99', '100–999', '≥1,000 requests']
      : ['0', '<0.01', '0.01–0.1', '0.1–0.5', '≥0.5 per resident or job']
  const colors = ['#e5eaec', ...bands[metric].map((b) => b[1])]
  return cuts.map((cut, i) => [cut, colors[i], labels[i]] as const)
}
export function mobilityLegend(metric: MobilityMetric, measure: Measure = 'share') {
  return [
    ...scale(metric, measure).map(([, color, title]) => [color, title] as const),
    [
      '#dadddf',
      metric === 'parking' ? 'Housing' : measure === 'rate' ? 'No data' : 'No requests',
    ] as const,
  ]
}

function historyNote(game: Game, direction: Direction) {
  const m = game.sim.mobility
  return direction !== 'both' && m.report().total > m.report(0, direction).total
    ? '<p>Older decisions have no direction and appear only under Both.</p>'
    : ''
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

export function districtReport(game: Game, zone: Zone, direction: Direction = 'both') {
  if (!game.city.mobility) return ''
  const report = game.sim.mobility.report(zone.id, direction)
  const { spaces, held } = parking(game, zone)
  const use =
    zone.use === 'housing' ? '' : row('Reserved now / spaces', num(held) + ' / ' + num(spaces))
  return `<h3 class="journey">Local travel decisions</h3>${use}
    <p>${period} · ${directionNotes[direction]}</p>${historyNote(game, direction)}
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

type Reading = { zone: Zone; count: number; total: number; score: number; value: string }
function base(zone: Zone) {
  if (!develops(zone.use)) return 'Special sites have no resident or job count'
  if (zone.occupied < 1) return zone.use === 'housing' ? 'No residents' : 'No occupied jobs'
}

function reading(
  game: Game,
  zone: Zone,
  metric: MobilityMetric,
  direction: Direction,
  measure: Measure,
): Reading | undefined {
  if (metric === 'parking') {
    if (zone.use === 'housing') return
    const { spaces, held } = parking(game, zone)
    return {
      zone,
      count: held,
      total: spaces,
      score: spaces ? held / spaces : Infinity,
      value: spaces ? num(held) + ' / ' + num(spaces) : 'No spaces',
    }
  }
  const r = game.sim.mobility.report(zone.id, direction)
  if (!r.total || (measure === 'rate' && base(zone))) return
  const count =
    metric === 'drive' ? r.car : metric === 'transit' ? r.transit + r.parkRide : r.unserved
  const score =
    measure === 'rate' ? count / zone.occupied : measure === 'share' ? count / r.total : count
  const value =
    measure === 'volume'
      ? num(count)
      : measure === 'share'
        ? percent(count, r.total)
        : score > 0 && score < 0.001
          ? '<0.001'
          : String(+score.toFixed(3))
  return { zone, count, total: r.total, score, value }
}

export function mobilityHint(
  game: Game,
  id: number,
  metric: MobilityMetric,
  direction: Direction = 'both',
  measure: Measure = 'share',
) {
  const zone = game.city.zones.find((z) => z.id === id)!
  if (!game.city.mobility) return zone.name
  const r = reading(game, zone, metric, direction, measure)
  if (metric === 'parking') return zone.name + ' · ' + (r ? 'Parking · ' + r.value : 'Housing')
  const title = zone.name + ' · ' + metrics[metric] + ' · ' + directions[direction] + ' · '
  if (!r) return title + ((measure === 'rate' && base(zone)) || 'No requests')
  const count = num(r.count) + ' of ' + num(r.total)
  if (measure === 'volume') return title + r.value + ' requests'
  if (measure === 'rate')
    return title + r.value + ' per ' + (zone.use === 'housing' ? 'resident' : 'job') + ' · ' + count
  return title + count + ' · ' + r.value
}

const cache = new WeakMap<Game, { key: string; colors: Map<number, string>; ranked: Reading[] }>()
function overview(game: Game, metric: MobilityMetric, direction: Direction, measure: Measure) {
  const key = [game.revision, Math.floor(game.sim.time / 10), metric, direction, measure].join('/')
  const old = cache.get(game)
  if (old?.key === key) return old
  const colors = new Map<number, string>()
  const ranked: Reading[] = []
  const palette = scale(metric, measure)
  if (game.city.mobility)
    for (const zone of game.city.zones) {
      const r = reading(game, zone, metric, direction, measure)
      if (!r) continue
      const band = palette.findLast(([limit]) => r.score >= limit)!
      colors.set(zone.id, band[1])
      if (metric === 'parking' || r.count) ranked.push(r)
    }
  ranked.sort((a, b) => b.score - a.score || b.count - a.count || b.total - a.total)
  const current = { key, colors, ranked: ranked.slice(0, 10) }
  cache.set(game, current)
  return current
}
export function mobilityPaint(
  game: Game,
  metric: MobilityMetric,
  direction: Direction = 'both',
  measure: Measure = 'share',
) {
  return overview(game, metric, direction, measure).colors
}

export function mobilityOverview(
  game: Game,
  metric: MobilityMetric,
  direction: Direction = 'both',
  measure: Measure = 'share',
) {
  const title = head('Mobility', '')
  if (!game.city.mobility)
    return (
      title +
      '<section>Enable <b>Car access and parking</b> in City to compare local travel choices.<div class="buttons">' +
      btn('city/mobility', 'City settings') +
      '</div></section>'
    )
  const parking = metric === 'parking'
  const report = game.sim.mobility.report(0, parking ? 'both' : direction)
  const { ranked } = overview(game, metric, direction, measure)
  const controls = parking
    ? ''
    : `<div class="mobility-options">${tabs('mobility-direction', directions, direction)}${tabs('mobility-measure', measures, measure)}</div>`
  const note = parking
    ? ''
    : `<p>${directionNotes[direction]} ${period}.</p>${historyNote(game, direction)}`
  const description = parking
    ? descriptions.parking
    : measure === 'share'
      ? descriptions[metric]
      : measure === 'volume'
        ? 'Requests for the selected mode or outcome, ranked by count.'
        : 'Requests per current resident in housing or per occupied job at workplaces. Special sites are excluded.'
  const header = parking
    ? '<th>Reserved / spaces</th>'
    : measure === 'volume'
      ? '<th>' + metrics[metric] + '</th><th>All</th>'
      : '<th>' + metrics[metric] + '</th><th>' + (measure === 'rate' ? 'Rate' : 'Share') + '</th>'
  const rows = ranked
    .map(({ zone, value, count, total }) => {
      const name = btn(
        'zone-id/' + zone.id,
        '<span class="ell">' + esc(zone.name) + '</span>',
        'ref',
        mobilityHint(game, zone.id, metric, direction, measure),
      )
      return `<tr><td>${name}</td>${parking ? '' : '<td>' + num(count) + '</td>'}<td>${!parking && measure === 'volume' ? num(total) : esc(value)}</td></tr>`
    })
    .join('')
  const empty = parking
    ? 'No destination zones yet.'
    : !report.total
      ? 'No requests yet.'
      : measure === 'rate'
        ? 'No qualifying requests at occupied homes or workplaces.'
        : metric === 'unserved'
          ? report.unserved
            ? 'No unserved requests at current zones.'
            : 'All requests had a travel option.'
          : 'No requests for this mode.'
  return `${title}<section>
      ${tabs('mobility-metric', metrics, metric)}${controls}
      <p>${description}</p>${note}
      ${rows ? `<table class="mobility-rank"><thead><tr><th>Zone</th>${header}</tr></thead><tbody>${rows}</tbody></table>` : '<p>' + empty + '</p>'}
    </section>
    <section><div class="row"><strong>Citywide</strong>${btn('city/mobility', 'City settings', 'ref')}</div>
      <p>${period}</p>
      ${distribution(report)}${indicators(report)}<p>${scope}</p>
    </section>`
}
