import type { Point } from '../core/model.ts'
import type { Game } from '../city/game.ts'
import type { Editor } from '../ui/editor.ts'
import type { View } from '../ui/view.ts'
import { btn, esc, head, num, row, tabs } from '../ui/html.ts'
import { accessTotals, previewAccess, stationAccess, type DistrictAccess } from './access.ts'
import { fitAccess, selectAccess, type WalkStudy } from './access-map.ts'
import { accessSearchMetres, radius } from './network.ts'
import { buttons, section, table } from './components.ts'

function sample(game: Game, study: WalkStudy) {
  return stationAccess(game, study.stop, study.limit)
}

export function walkStudyAction(game: Game, v: View, editor: Editor, key: string, id: number) {
  if (key === 'open') return selectAccess(game, v, id)
  const study = v.stationWalk!
  switch (key) {
    case 'close':
      v.stationWalk = undefined
      break
    case 'fit':
      fitAccess(game, v)
      break
    case 'range':
      selectAccess(game, v, study.stop, id)
      if (study.zone && sample(game, v.stationWalk!).some((r) => r.zone.id === study.zone))
        v.stationWalk!.zone = study.zone
      break
    case 'zone':
      study.zone = study.zone === id ? undefined : id
      study.entrance = undefined
      break
    case 'entrance':
      study.entrance = study.entrance === id ? undefined : id
      break
    case 'build':
      study.before = accessTotals(sample(game, study)).reached
      study.entrance = undefined
      editor.tool('walk', study)
      break
    case 'return':
      editor.tool('transit', study)
      break
  }
  v.dirty = true
}

function change(delta: number) {
  return (delta > 0 ? '+' : '') + delta + (Math.abs(delta) === 1 ? ' entrance' : ' entrances')
}

function status(game: Game, study: WalkStudy) {
  const { reached, detour, gap } = accessTotals(sample(game, study))
  const difference = study.before === undefined ? 0 : reached - study.before
  return (
    row('Reached / inside circle', num(reached) + ' / ' + num(reached + detour + gap)) +
    (study.before !== undefined ? row('Change after edits', change(difference)) : '')
  )
}

function forecast(game: Game, study: WalkStudy, tool: string, points: Point[]) {
  if (points.length < 2 || tool === 'trace') return ''
  const bridge = tool === 'bridge'
  const foot = game.sim.transit.network.foot
  if (!bridge && points.some((p, i) => i > 0 && !foot.clear(points[i - 1], p)))
    return '<p>Choose Footbridge to test this crossing.</p>'
  const current = accessTotals(sample(game, study))
  const next = previewAccess(game, study.stop, study.limit, {
    id: game.city.next,
    points,
    bridge,
    name: '',
  })
  return (
    row('Proposed link', change(next.reached - current.reached)) +
    row('Est. residents', num(current.residents) + ' → ' + num(next.residents)) +
    row('Est. jobs', num(current.jobs) + ' → ' + num(next.jobs))
  )
}

export function studyReturn(game: Game, study: WalkStudy, tool: string, points: Point[]) {
  return section(
    '<h3>' +
      esc(game.sim.transit.network.stops.get(study.stop)!.name) +
      ' · ' +
      study.limit +
      ' m</h3>',
    status(game, study),
    forecast(game, study, tool, points),
    btn('study/return', 'Back to walk access', 'wide'),
  )
}

function totals(game: Game, study: WalkStudy) {
  const { residents, jobs } = accessTotals(sample(game, study))
  return row('Est. residents', num(residents)) + row('Est. jobs', num(jobs))
}

export function refreshStudy(game: Game, study: WalkStudy) {
  const target = document.getElementById('access-totals')
  if (target) target.innerHTML = totals(game, study)
}

function doors(r: DistrictAccess, study: WalkStudy) {
  const heading = esc(r.zone.name) + ' · ' + (r.fallback ? 'District fallback' : 'Inside circle')
  const rows = r.nearby.map(({ status, route }, i) => {
    const label = status === 'gap' ? 'No route' : status === 'detour' ? 'Longer' : 'In range'
    return [
      btn(
        'study/entrance/' + i,
        label,
        study.entrance === i ? 'on' : 'ref',
        'Highlight entrance ' + (i + 1),
      ),
      route ? Math.ceil(route.metres) + ' m' : '—',
      route ? (route.seconds / 60).toFixed(1) : '—',
    ]
  })
  return section('<h3>' + heading + '</h3>', table(['Entrance', 'Walk', 'Min'], rows))
}

export function accessPanel(game: Game, study: WalkStudy) {
  const network = game.sim.transit.network
  const stop = network.stops.get(study.stop)!
  const list = sample(game, study)
  const { reached, detour, gap } = accessTotals(list)
  const service = network.serves.get(stop.id)
  const selected = list.find((r) => r.zone.id === study.zone)
  const rows = list.map(({ zone, reached, total, nearby, fallback }) => {
    const name = esc(zone.name) + (fallback ? ' *' : '')
    const title =
      zone.name + ' · ' + nearby.length + ' inside the circle · ' + total + ' in district'
    return [
      `<button data-action="study/zone/${zone.id}" data-preview="zone-id/${zone.id}" class="${zone.id === study.zone ? 'on' : 'ref'}" title="${esc(title)}">${name}</button>`,
      reached + ' / ' + total,
      String(nearby.filter((entry) => entry.status === 'detour').length),
      String(nearby.filter((entry) => entry.status === 'gap').length),
    ]
  })
  const warning = service?.length
    ? ''
    : '<p>No enabled line serves this stop. Coverage is hypothetical.</p>'
  return (
    head('Walk access', 'study/close') +
    section(
      '<h3>' + esc(stop.name) + '</h3>',
      tabs(
        'study/range',
        {
          400: '400 m',
          800: '800 m',
          1600: '1,600 m',
          [accessSearchMetres]: num(accessSearchMetres) + ' m',
        },
        String(study.limit),
      ),
      '<p>Use ' +
        radius('bus') +
        ' m for a bus stop or ' +
        radius('metro') +
        ' m for rail as a reference. Riders can walk farther. The selected distance only affects this report.</p>',
      warning,
      status(game, study),
      '<div id="access-totals">' + totals(game, study) + '</div>',
      buttons(btn('study/fit', 'Fit area'), btn('study/build', 'Build walking link', 'solid')),
      `<div class="access-key"><b>●</b> ${reached} in range <b>○</b> ${detour} longer <b>×</b> ${gap} no route</div>`,
      '<p>A hollow point marks a longer walk. A cross means no route was found within ' +
        num(accessSearchMetres) +
        ' m.</p>',
    ) +
    (selected ? doors(selected, study) : '') +
    section(
      '<h3>District entrances</h3>',
      rows.length
        ? '<div class="access-list">' +
            table(['District', 'In / all', 'Longer', 'Gap'], rows) +
            '</div>'
        : '<p>No district entrances inside the circle.</p>',
      '<p>Longer walks and gaps are counted inside the circle. Residents and jobs are weighted by the share of all district entrances in reach.' +
        (list.some((r) => r.fallback) ? ' * District without driveways.' : '') +
        '</p>',
    )
  )
}
