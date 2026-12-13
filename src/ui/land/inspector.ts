import { districtOutput } from './output.ts'
import type { Game } from '../../city/game.ts'
import { develops, phaseSeconds } from '../../city/development.ts'
import { uses, type Zone } from '../../core/model.ts'
import { activeUse, contributions, factors, landUses } from '../../land/valuation.ts'
import { districtLand } from '../../land/summary.ts'
import { btn, clock, num, row } from '../html.ts'
import { trend } from './trend.ts'
import type { LandMetric } from './maps.ts'

const percent = (n: number) => (n * 100).toFixed(1) + '%'
const points = (n: number) => (n > 0 ? '+' : '') + n.toFixed(1)
const link = (metric: LandMetric, title: string) =>
  btn('land-map/' + metric, title, 'ref', 'Map ' + title.toLowerCase())

export function sitePanel(game: Game, z: Zone) {
  const r = game.land.readings.get(z.id)
  if (!r || !develops(z.use)) return ''
  const current = activeUse(z)
  const change = game.land.change(z.id)
  const start = game.land.history[0]?.time
  const delta =
    change === undefined || (start === game.land.at && change === 0)
      ? ''
      : row(
          game.land.at - start! >= 86340 ? '24 h change' : 'Change since ' + clock(start!),
          points(change) + ' pts',
        )
  const scores = landUses
    .map((use) => {
      const score = r.suitability[use]
      return `<tr><td>${link(use, uses[use])}</td><td><div class="site-scale"><i style="width:${score}%"></i></div></td><td>${score.toFixed(1)}</td></tr>`
    })
    .join('')
  const breakdown = contributions(r, current)
    .map(({ key, points: p }) => row(factors[key], points(p)))
    .join('')
  const active = game.policy.mode !== 'planned' && game.policy.competition !== false
  const status = z.abandoned
    ? 'Abandoned'
    : z.vacancyTime
      ? 'Low demand · ' + (z.vacancyTime / phaseSeconds).toFixed(1) + ' d'
      : ''
  return `<h3 class="journey">Land study · ${clock(game.land.at)}</h3>
 ${row(link('value', 'Land value'), r.value.toFixed(1) + ' · city 100')}${delta}
 ${row(link('pressure', 'Pressure'), percent(r.pressure))}
 ${row(link('vacancy', 'Vacancy'), percent(1 - z.occupied / z.capacity))}
 ${status ? row('Building', status) : ''}
 ${row(link('potential', 'Expansion'), num(r.potential) + (current === 'housing' ? ' residents' : ' jobs'))}
 ${row('Competition', active ? r.bid.toFixed(2) + '×' : 'Off')}
 <h3>Suitability · 0–100</h3>
 <table class="site-scores"><tbody>${scores}</tbody></table>
 <h3>${uses[current]} · contributions</h3>${breakdown}
 <h3>Access and surroundings</h3>
 ${row(link('jobs30', 'Jobs in 30 min'), '≈ ' + num(r.jobs30))}
 ${row(link('workers45', 'Workers in 45 min'), '≈ ' + num(r.workers45))}
 <table><thead><tr><th>Weighted access</th><th>All</th><th>Car-free</th></tr></thead>
 <tbody><tr><td>Jobs</td><td>${num(r.jobs)}</td><td>${num(r.carFreeJobs)}</td></tr>
 <tr><td>Customers</td><td>${num(r.customers)}</td><td>${num(r.carFreeCustomers)}</td></tr></tbody></table>
 ${row(link('carDependence', 'Car dependence'), percent(r.carDependence))}
 ${row(link('noise', 'Road noise'), (100 * r.noise).toFixed(1) + ' / 100')}
 ${row(link('severance', 'Severance'), (100 * r.severance).toFixed(1) + ' / 100')}
 ${row(link('footfall', 'Walkers within 100 m'), num(r.footfall))}
 <p>Weighted access falls with travel cost. In large cities, jobs, residents and services are sampled. ${btn('help/land', 'Study methods', 'ref')}</p>`
}

export function districtStudy(game: Game, id: number, zones: Zone[]) {
  const d = districtLand(zones, game.land.readings)
  if (d.value === undefined) return ''
  const history = game.land.history.flatMap((s) => {
    const value = s.districts.find(([key]) => key === id)?.[1]
    return value === undefined ? [] : [{ time: s.time, value }]
  })
  const last = history.at(-1)
  if (last && last.time < game.land.at) history.push({ time: game.land.at, value: d.value })
  const chart = history.length > 1 ? trend('Land value', history, 'var(--accent)', true) : ''
  return `<section><h3>Land study · ${clock(game.land.at)}</h3>
 ${row(link('value', 'Land value'), d.value.toFixed(1) + ' · city 100')}
 ${row(link('pressure', 'Pressure'), percent(d.pressure!))}
 ${row(link('daytime', 'Daytime population'), num(d.daytime))}
 ${districtOutput(game, id, zones)}
 ${row(link('vacancy', 'Vacant · residents / jobs'), num(d.vacantHomes) + ' / ' + num(d.vacantJobs))}
 ${row(link('potential', 'Expansion · residents / jobs'), num(d.potentialHomes) + ' / ' + num(d.potentialJobs))}
 ${row('Abandoned zones', num(d.abandoned))}
 ${d.jobs30 === undefined ? '' : '<h3>Average resident</h3>' + row(link('jobs30', 'Jobs in 30 min'), '≈ ' + num(d.jobs30)) + row(link('noise', 'Road noise'), (100 * d.noise!).toFixed(1) + ' / 100') + row(link('carDependence', 'Car dependence'), percent(d.dependence!))}
 ${d.workers45 === undefined ? '' : '<h3>Average job</h3>' + row(link('workers45', 'Workers in 45 min'), '≈ ' + num(d.workers45))}
 ${btn('help/land', 'Study methods', 'ref')}</section>${chart}`
}
