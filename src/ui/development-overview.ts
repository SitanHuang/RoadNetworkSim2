import { marketName } from './market.ts'
import { developmentReport, growthBand, type GrowthMetric } from '../city/growth-report.ts'
import type { Game, DevelopmentSample } from '../city/game.ts'
import { uses } from '../core/model.ts'
import { btn, clock, esc, num, row, tabs } from './html.ts'
import { signed } from './growth.ts'

type ZoneReport = ReturnType<typeof developmentReport>['districts'][number]
const labels = {
  forecast: 'Next hour',
  construction: 'Construction',
  access: 'Access',
  density: 'Density',
}

export const growthColours = {
  forecast: [
    ['#ad5336', '<−2%'],
    ['#e8a26b', '−2 to −0.5%'],
    ['#ced3d5', '±0.5%'],
    ['#99cbbd', '+0.5 to 2%'],
    ['#489e93', '+2 to 5%'],
    ['#155e5e', '≥+5% of capacity'],
  ],
  access: [
    ['#c37148', '<80%'],
    ['#c9b274', '80–90%'],
    ['#7bb8ad', '90–96%'],
    ['#236d6c', '≥96% access'],
  ],
  density: [
    ['#c9dce2', '<30'],
    ['#89b4c4', '30–80'],
    ['#508aa1', '80–150'],
    ['#23546e', '≥150 per ha'],
  ],
  construction: [
    ['#aeb4bd', 'Off or locked'],
    ['#d89e61', 'Constrained'],
    ['#728ca9', 'At limit'],
    ['#248777', 'Building'],
  ],
} as const

type Report = ReturnType<typeof developmentReport>
const reports = new WeakMap<Game, { key: string; report: Report; byId: Map<number, ZoneReport> }>()

function current(game: Game) {
  const { mode, market, pace, densify, balance } = game.policy
  const key = [
    game.revision,
    game.development.at(-1)!.time,
    mode,
    market,
    pace,
    densify,
    balance < 0,
  ].join('/')
  let saved = reports.get(game)
  if (saved?.key !== key) {
    const report = developmentReport(game)
    saved = { key, report, byId: new Map(report.districts.map((d) => [d.zone.id, d])) }
    reports.set(game, saved)
  }
  return saved
}

export function growthPaint(game: Game, metric: GrowthMetric) {
  const { districts } = current(game).report
  return new Map(districts.map((d) => [d.zone.id, growthColours[metric][growthBand(d, metric)][0]]))
}

const details = {
  forecast:
    'Projected change in residents or jobs as a share of capacity. Zones are ranked by the number of people moving in or out.',
  construction:
    'Progress towards adding floor space. Select a zone to see its current constraints and density limit.',
  access:
    'Homes are scored by access to jobs and services, and workplaces by access to residents. Select a zone to compare travel costs. Construction requires 80% access.',
  density:
    'Residents in housing zones or occupied jobs in workplaces per hectare. Special destinations are excluded.',
}

function value(d: ZoneReport, metric: GrowthMetric) {
  if (metric === 'access') return (Math.floor(d.access * 1000) / 10).toFixed(1) + '%'
  if (metric === 'density') return num(d.density) + '/ha'
  if (metric === 'forecast') return signed(d.change)
  return {
    building: d.progress + '% built',
    access: 'Access',
    balance: d.zone.use === 'housing' ? 'Jobs' : 'Workers',
    occupancy: 'Occupancy',
    ceiling: 'At limit',
    debt: 'Debt',
    disabled: 'Off',
    locked: 'Locked',
    paused: 'Paused',
    held: 'District hold',
  }[d.plan.status]
}

function rank(d: ZoneReport, metric: GrowthMetric) {
  switch (metric) {
    case 'forecast':
      return Math.abs(d.change)
    case 'access':
      return -d.access
    case 'density':
      return d.density
    case 'construction':
      return d.plan.status === 'building' ? 100 + d.progress : d.progress
  }
}

export function growthHint(game: Game, id: number, metric: GrowthMetric) {
  const district = current(game).byId.get(id)
  if (!district) return ''
  const { zone } = district
  return (
    zone.name +
    ' · ' +
    num(zone.occupied) +
    ' ' +
    (zone.use === 'housing' ? 'residents' : 'jobs') +
    ' · ' +
    labels[metric] +
    '  ' +
    value(district, metric).replace('&lt;', '<')
  )
}

function series(samples: DevelopmentSample[], key: 'residents' | 'jobs') {
  const title = key === 'jobs' ? 'Jobs' : 'Residents'
  const first = samples[0],
    last = samples.at(-1)!
  const values = samples.map((d) => d[key])
  const max = Math.max(...values),
    min = Math.min(...values)
  const x = (time: number) => 62 + (244 * (time - first.time)) / (last.time - first.time)
  const points = samples.map(
    (d) =>
      x(d.time).toFixed(1) +
      ',' +
      (min === max ? 29 : 51 - (44 * (d[key] - min)) / (max - min)).toFixed(1),
  )
  const targets = samples.map((d, i) => {
    const start = i ? (x(samples[i - 1].time) + x(d.time)) / 2 : 62
    const end = i + 1 < samples.length ? (x(samples[i + 1].time) + x(d.time)) / 2 : 306
    return `<rect x="${start}" width="${end - start}" y="0" height="56"><title>${clock(d.time)} · ${num(d[key])} ${title.toLowerCase()}</title></rect>`
  })
  const axis =
    min === max
      ? `<text x="56" y="32">${num(min)}</text>`
      : `<text x="56" y="11">${num(max)}</text><text x="56" y="54">${num(min)}</text>`
  return `<div class="growth-trend">${row(title, signed(last[key] - first[key]) + ' · ' + clock(first.time) + '–' + clock(last.time))}
    <svg viewBox="0 0 316 59" role="img" aria-label="${title}, ${num(first[key])} to ${num(last[key])}">
      ${axis}<path stroke="var(--line)" d="M62 7H306M62 29H306M62 51H306M62 7V51M184 7V51M306 7V51"/>
      <polyline fill="none" stroke="${key === 'jobs' ? '#ba7735' : 'var(--accent)'}" stroke-width="1.6" points="${points.join(' ')}"/>
      ${targets.join('')}
    </svg></div>`
}

export function developmentOverview(game: Game, metric: GrowthMetric) {
  const { districts, residents, jobs, building, workers } = current(game).report
  const balance = Math.round(jobs.count - workers)
  const header = `<div class="head"><h1>Development</h1>${btn('city', 'City settings', 'ref')}</div>
    <section>${tabs('growth-metric', labels, metric)}<p>${details[metric]}</p></section>`
  if (!districts.length)
    return (
      header + '<section>Build streets and assign housing or workplaces to see growth.</section>'
    )
  const summary = [
    ['Residents', residents],
    ['Jobs', jobs],
  ] as const
  const rows = summary.map(
    ([label, total]) =>
      `<tr><td>${label}</td><td>${num(total.count)}</td><td>${num(total.capacity)}</td><td>${signed(total.change)}</td></tr>`,
  )
  const ranked = districts.slice().sort((a, b) => rank(b, metric) - rank(a, metric))
  const entries = ranked.map((d) => {
    const zone = d.zone
    const swatch = growthColours[metric][growthBand(d, metric)][0]
    const name = btn(
      'zone-id/' + zone.id,
      `<i class="dot" style="background:${swatch}"></i><span class="ell">${esc(zone.name)}</span>`,
      'flat',
      zone.name + ' · ' + uses[zone.use] + ' · ' + num(zone.occupied) + ' in use',
    )
    return `<tr><td>${name}</td><td>${num(zone.occupied)}</td><td>${value(d, metric)}</td></tr>`
  })
  const trend =
    game.development.length > 1
      ? series(game.development, 'residents') + series(game.development, 'jobs')
      : '<section>The first change is recorded at the next five-minute update.</section>'
  return `<div class="growth-overview">${header}
  <table><thead><tr><th>City</th><th>Now</th><th>Capacity</th><th>Next hour</th></tr></thead><tbody>${rows.join('')}</tbody></table>
  <section>${row('Development market', marketName(game))}${row('Jobs minus resident workers', signed(balance))}${row('Under construction', num(building) + ' / ' + num(districts.length))}
  ${game.policy.mode === 'fixed' || !game.policy.pace ? '<p>Occupancy and construction are held.</p>' : ''}</section>
  <div class="head"><h1>Recorded change</h1><span class="mono">5 min · up to 24 h</span></div>
  ${trend}
  <table class="growth-ranking"><thead><tr><th>Zone</th><th>In use</th><th>${labels[metric]}</th></tr></thead><tbody>${entries.join('')}</tbody></table></div>`
}
