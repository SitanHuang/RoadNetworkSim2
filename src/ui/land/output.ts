import type { Game } from '../../city/game.ts'
import { uses, type Zone } from '../../core/model.ts'
import { business } from '../../economy/enterprise.ts'
import { trend } from './trend.ts'
import { signed } from '../growth.ts'
import { outputHistory, outputChange, outputSummary } from '../../economy/output.ts'
import { btn, clock, esc, num, row } from '../html.ts'

function index(productivity: number | undefined) {
  return productivity === undefined ? '—' : (100 * productivity).toFixed(1)
}

function historyChart(game: Game, id?: number) {
  const series = outputHistory(game.land.history, id)
  if (series.length < 2) return ''
  const split = outputChange(series[0], series.at(-1)!)
  return (
    trend('Output history', series, 'var(--accent)') +
    row('Change from filled jobs', signed(split.jobs)) +
    row('Change from output per job', signed(split.productivity))
  )
}

export function districtOutput(game: Game, id: number, zones: Zone[]) {
  if (game.policy.economy === false || !zones.some(business)) return ''
  const totals = outputSummary(zones)
  return (
    row(btn('land-map/output', 'Value added · worker-days/day', 'ref'), num(totals.output)) +
    row(
      btn('land-map/productivity', 'Output per job · reference 100', 'ref'),
      index(totals.productivity),
    ) +
    historyChart(game, id)
  )
}

function comparison(title: string, groups: { label: string; zones: Zone[] }[]) {
  const rows = groups
    .filter((group) => group.zones.length)
    .map(({ label, zones }) => ({ label, ...outputSummary(zones) }))
    .sort((a, b) => b.output - a.output)
    .map(
      ({ label, output, jobs, productivity }) =>
        `<tr><td>${label}</td><td>${num(jobs)}</td><td>${index(productivity)}</td><td>${num(output)}</td></tr>`,
    )
  return `<table class="growth-ranking"><thead><tr><th>${title}</th><th>Jobs</th><th title="Output per job, reference 100">Per job</th><th title="Worker-days per day">Output</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
}

function districts(game: Game, sites: Zone[]) {
  if (!game.city.districts?.length) return ''
  const members = new Map<number | undefined, Zone[]>()
  for (const zone of sites) {
    const id = game.sim.districtTrips.districtFor(zone.id)
    const group = members.get(id) ?? []
    group.push(zone)
    members.set(id, group)
  }
  const groups = game.city.districts.map(({ id, name }) => ({
    label: btn('district-id/' + id, '<span class="ell">' + esc(name) + '</span>', 'flat', name),
    zones: members.get(id) ?? [],
  }))
  groups.push({ label: 'Outside districts', zones: members.get(undefined) ?? [] })
  return comparison('District', groups)
}

export function outputOverview(game: Game, sites: Zone[]) {
  if (!sites.length)
    return '<section>Enable Regional competition in City and choose access-based development with a positive pace. Add offices, shops or factories to see output.</section>'
  const totals = outputSummary(sites)
  const sectors = ['office', 'retail', 'industry'] as const
  return `<section>
    ${row('City value added · worker-days/day', num(totals.output))}
    ${row('Filled jobs', num(totals.jobs))}
    ${row('Output per job · reference 100', index(totals.productivity))}
    ${row('Productivity survey', clock(game.land.at))}
    ${historyChart(game)}
    ${btn('help/output', 'Value added and regional orders', 'ref')}
    </section>
    ${comparison(
      'Use',
      sectors.map((use) => ({ label: uses[use], zones: sites.filter((z) => z.use === use) })),
    )}
    ${districts(game, sites)}`
}
