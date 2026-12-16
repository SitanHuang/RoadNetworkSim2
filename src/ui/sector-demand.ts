import { densityPlan } from '../city/density.ts'
import type { Game } from '../city/game.ts'
import { uses } from '../core/model.ts'
import { respondsToDemand, sectors, type MarketStudy, type SectorUse } from '../economy/markets.ts'
import { demandDisplay, labels, unit } from './demand-strip.ts'
import { signed } from './growth.ts'
import { btn, esc, num, row } from './html.ts'
import { landMaps, landSurvey } from './land/maps.ts'
import { trend } from './land/trend.ts'

function constraint(study: MarketStudy, use: SectorUse) {
  const r = study.rows[use]
  const workers = use !== 'housing' && study.labour.ratio > 1.25
  const labourLimited = workers && r.expected > r.eligible && r.capacity > 0
  if (!r.expected && !r.capacity)
    return 'Build a street with housing and workplaces to establish a local market.'
  if (r.accessGap >= 1 && r.accessGap >= Math.max(0, r.gap))
    return 'Some existing space is hard to reach. Check access before adding capacity.'
  if (r.held >= 1 && r.expected > r.capacity - r.held && r.gap <= 0)
    return 'Vacant space is held by district policy. Check the district’s development plan.'
  if (r.closed >= 1 && r.expected > r.capacity - r.closed && r.gap <= 0)
    return 'Some capacity is closed. A site can reopen once demand covers half its capacity.'
  if (labourLimited)
    return 'Jobs outnumber available workers. Check housing and travel from residential areas.'
  if (r.gap >= 1)
    return 'Expected demand exceeds built capacity. Check suitable sites for expansion or rezoning.'
  if (r.factor < 0.995 && r.occupied > r.expected)
    return 'Demand is below current occupancy. Expect more vacancies if demand stays low.'
  if (r.gap <= -1)
    return 'Existing capacity can cover expected demand. Check vacancies before zoning more land.'
  return 'Expected demand is close to built capacity.'
}

function history(game: Game, use: SectorUse) {
  const start = game.development.findLastIndex((s) => !s.gap) + 1
  const samples = game.development.slice(start).map((s) => ({ time: s.time, value: s.gap![use] }))
  if (samples.length < 2) return '<p>The trend starts after two five-minute readings.</p>'
  return trend('Gap · ' + unit(use), samples, 'var(--accent)')
}

function householdReport(game: Game, study: MarketStudy) {
  const { homes } = study
  const readings = game.development.slice(-288)
  const samples = readings.slice(readings.findLastIndex((s) => s.migration === undefined) + 1)
  const net = samples.reduce((sum, s) => sum + s.migration!, 0)
  const formed = samples.reduce((sum, s) => sum + s.formed!, 0)
  return `<section><h3>Housing and employment</h3>
    ${row('Households', num(homes.count))}
    ${row('Housing cost / income', homes.burden.toFixed(1) + '%')}
    ${row('Local jobs filled', num(study.labour.jobs))}
    ${row('Other employment estimate', num(study.otherJobs))}
    ${row('Outside jobs within reach', num(study.outside))}
    ${
      samples.length && respondsToDemand(game.policy)
        ? `<h3 class="journey">Changes · last ${samples.length === 288 ? '24 h' : samples.length * 5 + ' min'}</h3>
      ${row('Net migration · residents', signed(net))}
      ${row('Households formed locally', signed(formed))}
      <p>Local formation is the net change in households among existing residents. Both figures exclude direct edits.</p>`
        : ''
    }
    </section>`
}

function drivers(game: Game, study: MarketStudy, use: SectorUse) {
  const r = study.rows[use]
  const { goods } = study
  const housing = use === 'housing'
  return `<section><h3>Current demand · ${unit(use)}</h3>
    ${housing ? '' : row('Households', num(r.households))}
    ${row(housing ? 'Supported by local jobs' : 'Local businesses', num(r.firms))}
    ${row(housing ? 'Other employment' : 'Other local buyers', num(r.fixed))}
    ${housing ? '' : row('Investment demand', num(r.investment))}
    ${row(housing ? 'Supported by outside jobs' : 'Regional orders', num(r.regional))}
    ${row('Starting allowance', num(r.startup))}
    ${row('Current total', num(r.desired))}
    </section>
    ${
      housing
        ? householdReport(game, study)
        : r.pool > 0
          ? `<section><h3>Regional investment · jobs</h3>
      ${row('Available across the region', num(r.pool))}
      ${row('Local share', ((100 * r.investment) / r.pool).toFixed(1) + '%')}
      ${row('Outside share', (100 * (1 - r.investment / r.pool)).toFixed(1) + '%')}
      <p>${!r.capacity || game.policy.economy === false ? 'The reference location gets half the pool.' : 'Access, productivity and land costs affect how much investment the city attracts.'}</p></section>`
          : ''
    }
    ${
      use === 'industry' || use === 'retail'
        ? `<section><h3>Goods · worker-days per day</h3>
    ${row('Local orders', num(goods.orders))}
    ${row('From local factories', num(goods.local))}
    ${row('Imported', num(goods.imported))}
    ${row('Unfilled', num(goods.unfilled))}
    <p>Truck access limits deliveries. Unfilled orders reduce household shopping. Industrial demand includes orders currently filled by imports.</p></section>`
        : ''
    }`
}

function sites(game: Game, use: SectorUse) {
  const { rows, paint, format } = landSurvey(game, use)
  const best = rows
    .filter(({ zone }) => !zone.building && !zone.hub && densityPlan(game.city, zone) !== 'hold')
    .slice(0, 4)
  if (!best.length) return ''
  const list = best.map(({ zone, value }) => {
    const name = btn(
      'zone-id/' + zone.id,
      `<i class="dot" style="background:${paint.get(zone.id)}"></i><span class="ell">${esc(zone.name)}</span>`,
      'flat',
      zone.name + ' · ' + uses[zone.use],
    )
    return `<tr><td>${name}</td><td>${uses[zone.use]}</td><td>${format(value)}</td></tr>`
  })
  return `<section><div class="row"><h3>${landMaps[use][0]} · map</h3>${btn('land-map/' + use, 'All sites', 'ref')}</div>
    <table class="growth-ranking"><thead><tr><th>Zone</th><th>Current use</th><th>Score / 100</th></tr></thead><tbody>${list.join('')}</tbody></table>
    <p>${landMaps[use][1]}</p></section>`
}

export function demandPanel(game: Game, use: SectorUse) {
  const header = `<div class="head"><h1>Market demand</h1>${btn('growth-metric/forecast', 'Growth', 'ref')}${btn('help/growth', 'Model', 'ref')}</div>`
  const display = demandDisplay(game)
  if (!display) return header + '<section>Calculating travel costs…</section>'
  const { study } = display
  const r = study.rows[use]
  const active = respondsToDemand(game.policy)
  const table = sectors.map((key) => {
    const { expected, capacity, gap } = study.rows[key]
    return `<tr${key === use ? ' class="sector-active"' : ''}><td>${btn('sector-demand/' + key, labels[key], 'flat', uses[key] + ' · ' + unit(key))}</td><td>${num(expected)}</td><td>${num(capacity)}</td><td>${signed(Math.round(gap))}</td></tr>`
  })
  return `${header}<section>
    <table class="sector-list"><thead><tr><th>Use</th><th>Demand</th><th>Built</th><th>Gap</th></tr></thead><tbody>${table.join('')}</tbody></table>
    <p>The gap is demand minus built capacity, measured in residents for housing and jobs for other uses.</p>
    ${active ? '' : '<p>Estimates only. Local market demand is inactive under the current city settings.</p>'}
    </section>
    <section><h3>${uses[use]} · ${unit(use)}</h3>
      ${row('Occupied', num(r.occupied))}
      ${row('Vacant', num(r.capacity - r.occupied))}
      ${r.held >= 0.5 ? row('Vacant under district holds', num(r.held)) : ''}
      ${r.closed ? row('Closed capacity', num(r.closed)) : ''}
      ${row('Demand limited by access', num(r.accessGap))}
      ${active ? '<p>' + constraint(study, use) + '</p>' : ''}
      <div class="buttons">${btn('land-map/access', 'Access')}${btn('land-map/vacancy', 'Vacancy')}${btn('city', 'City settings')}</div>
    </section>
    ${active ? `<section>${history(game, use)}<p>After one development day, expected demand reflects about 63% of a sustained change. The gap is recorded every five minutes for up to 24 hours.</p></section>` : ''}
    ${drivers(game, study, use)}
    ${sites(game, use)}`
}
