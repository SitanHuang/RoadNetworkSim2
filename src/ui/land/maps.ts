import { valueAdded } from '../../economy/output.ts'
import { outputOverview } from './output.ts'
import { business } from '../../economy/enterprise.ts'
import { tradeOverview } from '../enterprise.ts'
import type { Game } from '../../city/game.ts'
import { develops } from '../../city/development.ts'
import { area } from '../../core/geometry.ts'
import { uses, type Zone } from '../../core/model.ts'
import { daytimePopulation, districtLand, districtStudies } from '../../land/summary.ts'
import type { LandReading } from '../../land/valuation.ts'
import { btn, clock, esc, num, row, select, tabs } from '../html.ts'

const gain = ['#ac593b', '#d69867', '#c7cecc', '#6dafaa', '#216767']
const amount = ['#d3e1e3', '#9cc7cb', '#61a2b1', '#397592', '#163e5d']
const harm = ['#ccdad6', '#abbcb1', '#d7af71', '#c77849', '#903c2e']
type Scale = { cuts: number[]; colors: string[]; unit?: string }
const score = { cuts: [20, 40, 60, 80], colors: amount }
const share = { cuts: [5, 15, 30, 50], colors: harm, unit: '%' }
const index = { cuts: [10, 25, 50, 75], colors: harm }
const counts = { cuts: [], colors: amount }
type Definition = [string, string, Scale, (r: LandReading, z: Zone, g: Game) => number | undefined]
export const landMaps = {
  output: [
    'Economic output',
    'Daily value added is estimated in worker-days from filled jobs and productivity. Filled regional orders are included in the total.',
    counts,
    (_, z) => valueAdded(z),
  ],
  orders: [
    'Regional orders',
    'Daily orders from outside buyers, measured in worker-days. Select a site to see its market and delivery route.',
    { cuts: [], colors: amount },
    (_, z) => business(z)?.orders,
  ],
  productivity: [
    'Productivity',
    'Output per worker relative to a site with 4,900 accessible jobs. Better connections can increase output without adding workers.',
    { cuts: [85, 95, 105, 115], colors: gain },
    (_, z) => {
      const f = business(z)
      return f ? 100 * f.productivity : undefined
    },
  ],
  value: [
    'Land value',
    'Value reflects the current use. The city average is 100, weighted by land area.',
    { cuts: [80, 95, 105, 120], colors: gain },
    (r) => r.value,
  ],
  change: [
    'Value change',
    'Change in index points since the earliest recorded survey, up to 24 hours ago.',
    { cuts: [-5, -0.5, 0.5, 5], colors: gain },
    (_, z, g) => g.land.change(z.id),
  ],
  pressure: [
    'Pressure',
    'Share of capacity in demand under competition with all district holds lifted, even if growth is paused.',
    { cuts: [40, 65, 80, 95], colors: amount, unit: '%' },
    (r) => 100 * r.pressure,
  ],
  vacancy: [
    'Vacancy',
    'Unused share of built capacity, including buildings awaiting reopening.',
    share,
    (_, z) => 100 * (1 - z.occupied / z.capacity),
  ],
  potential: [
    'Expansion',
    'Additional residents or jobs supported at the density limit if demand holds. Capacity locks and district holds apply.',
    counts,
    (r) => r.potential,
  ],
  daytime: [
    'Daytime density',
    'Typical daytime population per hectare. Includes workers at their jobs and other residents at home.',
    { cuts: [20, 60, 120, 240], colors: amount, unit: '/ha' },
    (_, z) => (daytimePopulation(z) * 10000) / area(z.polygon),
  ],
  housing: [
    'Housing suitability',
    'Job access, shops and services with penalties for noise, detours and car dependence. Scale 0–100.',
    score,
    (r) => r.suitability.housing,
  ],
  office: [
    'Office suitability',
    'Worker and customer access plus nearby services. Scale 0–100.',
    score,
    (r) => r.suitability.office,
  ],
  retail: [
    'Retail suitability',
    'Customer and worker access plus local foot traffic. Scale 0–100.',
    score,
    (r) => r.suitability.retail,
  ],
  industry: [
    'Industrial suitability',
    'Worker access and truck connections to regional gateways. Scale 0–100.',
    score,
    (r) => r.suitability.industry,
  ],
  jobs30: [
    'Jobs in 30 min',
    'Estimated jobs within 30 weighted minutes from each site, with car availability taken into account.',
    counts,
    (r) => r.jobs30,
  ],
  workers45: [
    'Workers in 45 min',
    'Estimated workers who can reach each site within 45 weighted minutes.',
    counts,
    (r) => r.workers45,
  ],
  customers: [
    'Customer access',
    'Residents who can reach the site. Each additional 20 weighted minutes reduces their contribution by 63%.',
    counts,
    (r) => r.customers,
  ],
  carFreeJobs: [
    'Car-free job access',
    'Equivalent jobs reachable by transit or on foot. Each additional 20 weighted minutes reduces their contribution by 63%.',
    counts,
    (r) => r.carFreeJobs,
  ],
  carDependence: [
    'Car dependence',
    'Share of access lost without a car. Measures jobs from housing and customers at other sites.',
    share,
    (r) => 100 * r.carDependence,
  ],
  noise: [
    'Road noise',
    'Nearby traffic exposure on a scale of 0–100. This index has no acoustic units.',
    index,
    (r) => 100 * r.noise,
  ],
  severance: [
    'Severance',
    'Local walking barriers and detours on a scale of 0–100. Higher values indicate worse connections.',
    index,
    (r) => 100 * r.severance,
  ],
  footfall: [
    'Foot traffic',
    'Walkers within 100 m of the zone centre at the survey time, including transfers.',
    { cuts: [1, 3, 6, 12], colors: amount },
    (r) => r.footfall,
  ],
} satisfies Record<string, Definition>
export type LandMetric = keyof typeof landMaps
export function isLandMetric(key: string): key is LandMetric {
  return Object.hasOwn(landMaps, key)
}

export function landControls(metric: string) {
  const options: Record<string, string> = { '': 'Select a map' }
  for (const [key, [title]] of Object.entries(landMaps)) options[key] = title
  return (
    tabs(
      'growth-metric',
      {
        value: 'Value',
        pressure: 'Pressure',
        vacancy: 'Vacancy',
        noise: 'Noise',
        orders: 'Orders',
        output: 'Output',
      },
      metric,
    ) + select('landMetric', 'Land study', isLandMetric(metric) ? metric : '', options)
  )
}

function scaleCuts(max: number) {
  const step = 10 ** Math.floor(Math.log10(Math.max(1, max / 50)))
  const interval = Math.max(1, Math.round(max / (5 * step)) * step)
  return [1, 2, 3, 4].map((i) => i * interval)
}

function survey(game: Game, metric: LandMetric, active: boolean) {
  const [, , scale, read]: Definition = landMaps[metric]
  const rows: { zone: Zone; value: number }[] = []
  for (const zone of active ? game.city.zones : []) {
    const r = game.land.readings.get(zone.id)
    if (!r || !develops(zone.use)) continue
    const value = read(r, zone, game)
    if (value !== undefined) rows.push({ zone, value })
  }
  rows.sort((a, b) => b.value - a.value)
  const cuts = scale.cuts.length ? scale.cuts : scaleCuts(rows[0]?.value ?? 0)
  const unit = scale.unit ?? ''
  const paint = new Map<number, string>()
  const hints = new Map<number, string>()
  const labels = new Map<number, string>()
  const format = (n: number) =>
    (scale === counts ? '≈ ' : '') +
    (metric === 'change' && n > 0 ? '+' : '') +
    (scale === counts || metric === 'footfall' ? num(n) : n.toFixed(1)) +
    unit
  for (const { zone, value } of rows) {
    const band = cuts.filter((v) => value >= v).length
    paint.set(zone.id, scale.colors[band])
    const label = format(value)
    labels.set(zone.id, label)
    hints.set(zone.id, zone.name + ' · ' + landMaps[metric][0] + '  ' + label)
  }
  const legend = scale.colors.map((color, i): [string, string] => [
    color,
    (i === 0
      ? '<' + cuts[0]
      : i === cuts.length
        ? '≥' + cuts[i - 1]
        : cuts[i - 1] + '–' + cuts[i]) + unit,
  ])
  return { rows, paint, hints, labels, legend, format }
}

const cache = new WeakMap<
  Game,
  {
    metric: LandMetric
    at: number
    active: boolean
    readings: Game['land']['readings']
    data: ReturnType<typeof survey>
  }
>()
export function landSurvey(game: Game, metric: LandMetric) {
  const previous = cache.get(game)
  const at = game.development.at(-1)!.time
  const readings = game.land.readings
  const { economy, mode, pace } = game.policy
  const active =
    (metric !== 'output' && metric !== 'orders' && metric !== 'productivity') ||
    (economy !== false && mode !== 'fixed' && mode !== 'planned' && pace > 0)
  if (
    previous?.metric === metric &&
    previous.active === active &&
    previous.at === at &&
    previous.readings === readings
  )
    return previous.data
  const data = survey(game, metric, active)
  cache.set(game, { metric, at, active, readings, data })
  return data
}

function districtTable(game: Game) {
  const studies = districtStudies(game).filter((d) => d.study.value !== undefined)
  if (!studies.length) return ''
  studies.sort((a, b) => b.study.value! - a.study.value!)
  const rows = studies.map(({ district, study }) => {
    const link = btn(
      'district-id/' + district.id,
      '<span class="ell">' + esc(district.name) + '</span>',
      'flat',
      district.name,
    )
    return `<tr><td>${link}</td><td>${study.value!.toFixed(1)}</td><td>${(100 * study.pressure!).toFixed(1)}%</td><td>${num(study.daytime)}</td></tr>`
  })
  return `<table class="growth-ranking"><thead><tr><th>District</th><th>Value</th><th>Pressure</th><th title="Typical daytime population">Daytime</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
}

export function landOverview(game: Game, metric: LandMetric) {
  const { rows, paint, format } = landSurvey(game, metric)
  if (game.land.at < 0) return '<section>Calculating access and land value…</section>'
  const entries = rows.map(({ zone: z, value }) => {
    const link = btn(
      'zone-id/' + z.id,
      '<i class="dot" style="background:' +
        paint.get(z.id) +
        '"></i><span class="ell">' +
        esc(z.name) +
        '</span>',
      'flat',
      z.name + ' · ' + uses[z.use],
    )
    return (
      '<tr><td>' + link + '</td><td>' + uses[z.use] + '</td><td>' + format(value) + '</td></tr>'
    )
  })
  const ranking = `<div class="head"><h1>${landMaps[metric][0]}</h1><span class="mono">${num(rows.length)} zones</span></div>
 <table class="growth-ranking"><thead><tr><th>Zone</th><th>Use</th><th>${metric === 'output' ? 'Output' : 'Reading'}</th></tr></thead><tbody>${entries.join('')}</tbody></table>`
  if (metric === 'output')
    return (
      outputOverview(
        game,
        rows.map(({ zone }) => zone),
      ) + (rows.length ? ranking : '')
    )
  const d = districtLand(game.city.zones, game.land.readings)
  const start = game.land.history[0]?.time
  const period =
    metric === 'change' && start !== undefined
      ? game.land.at - start >= 86340
        ? '24 h to '
        : clock(start) + '–'
      : ''
  return `${metric === 'orders' || metric === 'productivity' ? tradeOverview(game) : ''}<section>${row('Survey · 15 min', period + clock(game.land.at))}${row('Typical daytime population', num(d.daytime))}
 ${row('Vacant places · residents / jobs', num(d.vacantHomes) + ' / ' + num(d.vacantJobs))}
 ${row('Expansion · residents / jobs', num(d.potentialHomes) + ' / ' + num(d.potentialJobs))}
 ${row('Abandoned zones', num(d.abandoned))}
 ${btn('help/land', 'Land study methods', 'ref')}</section>
 ${metric === 'value' || metric === 'pressure' ? districtTable(game) : ''}
 ${ranking}`
}
