import type { Game } from '../../city/game.ts'
import { area } from '../../core/geometry.ts'
import { uses, type Use } from '../../core/model.ts'
import { validateDistrict } from '../../districts/model.ts'
import { districtReport } from '../../districts/report.ts'
import { btn, clock, esc, head, input, num, row, select, tabs } from '../html.ts'
import { districtStudy } from '../land/inspector.ts'
import { modeTable } from '../mode-table.ts'
import type { View } from '../view.ts'
import { selectedDistrict, type Boundary } from './editor.ts'

type Report = ReturnType<typeof districtReport>
const periods = { 15: '15m', 60: '1h', 180: '3h', 360: '6h', 720: '12h', 1440: '24h' }

function extent(squareMetres: number) {
  return squareMetres < 1000000
    ? +(squareMetres / 10000).toFixed(2) + ' ha'
    : (squareMetres / 1000000).toFixed(2) + ' km²'
}

function draftPanel(game: Game, v: View, draft: Boundary) {
  const count = draft.points.length
  const error = validateDistrict(game.city, draft.points, v.district)
  const instruction = draft.editing
    ? 'Drag a corner to move it or click a side to insert one. To remove a corner, select it and press Delete.'
    : 'Click the corners in order, then click the first one again or press Enter. Hold Alt to ignore nearby corners.'
  return (
    head(draft.editing ? 'Edit boundary' : 'New district', 'district/cancel') +
    `<section>
    <p>${instruction}</p>
    ${row(count + (count === 1 ? ' corner' : ' corners'), extent(area(draft.points)))}
    ${error && count >= 3 ? '<p class="bad">' + esc(error) + '</p>' : ''}
    <div class="buttons"><button class="solid" data-action="district/apply" ${error ? 'disabled' : ''}>${draft.editing ? 'Apply' : 'Create'}</button>
    ${btn('district/undo', 'Back', '', 'Undo a boundary edit (Backspace)')}${btn('district/cancel', 'Cancel', '', 'Discard the draft (Esc)')}</div>
    ${draft.selected !== undefined && (!draft.editing || count > 3) ? btn('district/delete', 'Remove corner ' + (draft.selected + 1), 'flat', 'Remove the selected corner (Delete)') : ''}
    <p>Boundaries can share edges and corners. Each zone belongs to the district that contains its centroid.</p>
  </section>`
  )
}

export function districtsPanel(game: Game, v: View) {
  if (v.boundary) return draftPanel(game, v, v.boundary)
  const d = selectedDistrict(game.city, v)
  if (!d)
    return (
      head('Districts') +
      `<section>
    ${btn('district/new', 'New district', 'wide solid', 'Draw a boundary around a mix of zones')}
    <p>Group zones by drawing a boundary. Select a district on the map or in the list to inspect journeys and set development limits.</p>
    </section><div id="district-report"></div>`
    )
  const report = districtReport(game, d, v.districtPeriod)
  const links =
    places(report.zones, 'zone-id/', 'Zones') +
    places(report.stops, 'tx/stop/', 'Stops') +
    places(report.lines, 'tx/line/', 'Lines')
  return (
    head(d.name, 'district/list') +
    `<section>
    <div class="buttons">${btn('district/list', 'All districts')}${btn('district/edit', 'Edit boundary')}</div>
    ${input('district/name', 'Name', d.name, 'required maxlength="80"')}
    ${select('district/development', 'Development', d.development ?? 'inherit', { inherit: 'City default', hold: 'Hold', low: 'Low density', medium: 'Medium density', high: 'High density' })}
    <p>${d.development === 'hold' ? 'Occupancy and expansion are frozen. No new automatic frontage is added.' : 'Density sets the initial capacity of new zones and limits future expansion. Individual zone plans take precedence.'}</p>
    </section><div id="district-report"></div>
    ${links ? '<section><h3>Places and services</h3>' + links + '</section>' : ''}
    <section>${btn('district/remove', 'Remove district', 'wide danger', 'Remove the boundary and keep all zones. Ctrl+Z undoes the edit.')}<p>All zones, stops and roads will stay in place.</p></section>`
  )
}

export function comparison(game: Game, id: number, period: number) {
  const d = game.city.districts?.find((row) => row.id === id)
  if (!d) return
  const report = districtReport(game, d, period)
  return {
    title: d.name,
    html:
      '<div class="district-report">' +
      breakdown(game, id, report, period) +
      '</div>' +
      places(report.zones, 'zone-id/', 'Zones') +
      places(report.stops, 'tx/stop/', 'Stops') +
      places(report.lines, 'tx/line/', 'Lines'),
  }
}

function places(
  list: { id: number; name: string; enabled?: boolean }[],
  key: string,
  title: string,
) {
  if (!list.length) return ''
  const links = list.map((item) =>
    btn(
      key + item.id,
      '<span class="ell">' +
        esc(item.name) +
        '</span>' +
        (item.enabled === false ? '<small>Disabled</small>' : ''),
      'flat',
      item.name,
    ),
  )
  return `<details data-group="${key}"><summary>${title} · ${num(list.length)}</summary>${links.join('')}</details>`
}

function breakdown(game: Game, id: number, r: Report, period: number) {
  const rows = (Object.keys(uses) as Use[])
    .map((use) => {
      const group = r.byUse[use]
      if (!group.count) return ''
      return `<tr><td>${uses[use]}</td><td>${num(group.count)}</td><td>${num(group.occupied)}</td><td>${num(group.capacity)}</td></tr>`
    })
    .join('')
  const length = +((r.until - r.since) / 60).toFixed(1)
  const share = r.transitShare === undefined ? '—' : (r.transitShare * 100).toFixed(1) + '%'
  return `<section data-completions="${r.total}">
    <div class="values">${row('Area', extent(r.area))}${row('Zones', num(r.zones.length))}${row('Residents', num(r.residents))}${row('Jobs', num(r.jobs))}${row('Residents/km²', num((1e6 * r.residents) / r.area))}${row('Jobs/km²', num((1e6 * r.jobs) / r.area))}</div>
    </section><section><h3>Completed journeys</h3>${tabs('district/period', periods, String(period))}
    ${modeTable([
      { title: 'Within', counts: r.internal },
      { title: 'In', counts: r.inbound },
      { title: 'Out', counts: r.outbound },
    ])}
    ${row('Transit share', share)}
    <p>${length ? length + ' min through ' + clock(r.until) + '. ' : 'Counts start with the next minute. '}Each trip counts once at arrival under the boundary in effect then. Transit includes mixed trips.</p>
    </section>${districtStudy(game, id, r.zones)}<section><h3>Land use</h3>
    ${rows ? '<table><thead><tr><th>Use</th><th>Zones</th><th>In use</th><th>Capacity</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p>No zone has its centroid inside this boundary.</p>'}
    </section><section><h3>Public transport</h3>
    ${row('Boardings · ' + length + ' min', num(r.boardings))}
    ${r.stops.length ? row('Stops', num(r.stops.length)) + row('Lines', num(r.lines.length)) : '<p>No stop has an entrance in this district.</p>'}
    </section>`
}

function list(game: Game, period: number) {
  const rows = (game.city.districts ?? []).map((d) => {
    const r = districtReport(game, d, period)
    return `<tr><td>${btn('district-id/' + d.id, '<span class="ell">' + esc(d.name) + '</span>', 'ref', d.name)}</td><td>${num(r.residents)}</td><td>${num(r.jobs)}</td><td>${num(r.total)}</td></tr>`
  })
  if (!rows.length) return ''
  return `<section><h3>Completed journeys</h3>${tabs('district/period', periods, String(period))}
    <table><thead><tr><th>District</th><th>Residents</th><th>Jobs</th><th>Trips</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <p>Trip counts begin when each district is created. A trip between two districts counts once in each. Residents and jobs are current.</p></section>`
}

export function updateDistricts(game: Game, v: View) {
  const panel = document.getElementById('district-report')
  if (!panel || panel.querySelector('[data-action^="district-id/"]:hover, :focus-visible')) return
  const stamp = [game.sim.districtTrips.closedAt, game.land.at, game.land.market].join('/')
  if (panel.dataset.stamp === stamp) return
  const d = selectedDistrict(game.city, v)
  panel.innerHTML = d
    ? breakdown(game, d.id, districtReport(game, d, v.districtPeriod), v.districtPeriod)
    : list(game, v.districtPeriod)
  panel.dataset.stamp = stamp
}
