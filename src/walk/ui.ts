import { studyReturn } from '../transit/access-panel.ts'
import type { Game } from '../city/game.ts'
import { center, length } from '../core/geometry.ts'
import type { View } from '../ui/view.ts'
import { btn, esc, head, metres, notify, num, row, tabs } from '../ui/html.ts'
import { speed } from './network.ts'
import type { WalkPlan } from './model.ts'

type Tool = 'path' | 'bridge' | 'trace'
const tools = new WeakMap<Game, Tool>()
const control = (id: string) => document.getElementById('walk-' + id) as HTMLInputElement
const action = (id: string, label: string, style = '') => btn('walk/' + id, label, style)

function totals(game: Game) {
  const { active, totals } = game.sim.walk
  const { completed, distance, elapsed } = totals
  return (
    row('On foot now', num(active)) +
    row('Walks completed', num(completed)) +
    row('Mean length', completed ? metres(distance / completed) : '—') +
    row('Mean duration', completed ? (elapsed / 60 / completed).toFixed(1) + ' min' : '—')
  )
}

export function updateWalk(game: Game) {
  const output = document.getElementById('walk-totals')
  if (output) output.innerHTML = totals(game)
}

export function walkPanel(game: Game, v: View) {
  const tool = tools.get(game) ?? 'path'
  const plan = game.city.walk
  const paths = plan?.paths ?? []
  const name = control('name')?.value ?? ''
  const duration = length(v.points) / speed
  return (
    head('Walking') +
    (v.stationWalk ? studyReturn(game, v.stationWalk, tool, v.points) : '') +
    `<section>
    ${tabs('walk', { path: 'Footpath', bridge: 'Footbridge', trace: 'Route test' }, tool)}
    <p>${
      tool === 'trace'
        ? 'Choose two points and press Enter to trace a walk up to 4 km.'
        : 'Click successive points, then press Enter. ' +
          (tool === 'bridge'
            ? 'Only the ends connect to the walking network.'
            : 'Use a footbridge across water or an expressway.')
    }</p>
    ${tool === 'trace' ? '' : `<label class="row"><span>Name</span><input id="walk-name" maxlength="80" value="${esc(name)}" placeholder="Optional"></label>`}
    ${row('Length', metres(length(v.points)))}
    ${row('Time on foot', (duration / 60).toFixed(1) + ' min')}
    <div class="buttons">${action('apply', tool === 'trace' ? 'Trace route' : 'Build', 'solid')}${action('back', 'Back')}${action('clear', 'Clear')}</div>
  </section>
  <section><h3>Short trips</h3>
    ${row('Walk instead of ride', action('toggle', plan?.enabled ? 'On' : 'Off', plan?.enabled ? 'on' : ''))}
    <label class="row"><span>Walk preference</span><select id="walk-share">${[
      0.25, 0.5, 0.6, 0.75, 1, 1.25, 1.5, 2,
    ]
      .map(
        (n) =>
          '<option value="' +
          n +
          '" ' +
          (n === (plan?.share ?? 1) ? 'selected' : '') +
          '>' +
          n +
          '×</option>',
      )
      .join('')}</select></label>
    <div class="buttons">${action('set', 'Apply preference')}</div>
    <p>Walking becomes less likely with distance. Walking to transit stops and between platforms remains available in either mode.</p>
  </section>
  <section><h3>Trips entirely on foot</h3><div id="walk-totals">${totals(game)}</div></section>
  ${
    paths.length
      ? `<section><h3>Pedestrian links · ${paths.length}</h3>
    ${paths.map((path) => `<div class="row">${action('find-' + path.id, '<span class="ell">' + esc(path.name) + '</span>' + metres(length(path.points)), 'flat')}${action('remove-' + path.id, 'Remove', 'danger')}</div>`).join('')}
  </section>`
      : ''
  }`
  )
}

export function walkAction(arg: string, game: Game, v: View, render: () => void) {
  const [key, number] = arg.split('-')
  const tool = tools.get(game) ?? 'path'
  switch (key) {
    case 'path':
    case 'bridge':
    case 'trace':
      if (key === 'trace' || tool === 'trace') v.points = []
      tools.set(game, key)
      break
    case 'back':
      v.points.pop()
      break
    case 'clear':
      v.points = []
      break
    case 'find': {
      const path = game.city.walk!.paths.find((p) => p.id === Number(number))!
      v.center(center(path.points))
      v.zoom = Math.min(2, Math.max(0.05, (v.width - 150) / length(path.points)))
      break
    }
    case 'remove':
      game.edit((city) => {
        city.walk!.paths = city.walk!.paths.filter((p) => p.id !== Number(number))
      })
      break
    case 'set':
    case 'toggle':
      game.edit((city) => {
        const plan: WalkPlan = (city.walk ??= { paths: [], enabled: false, share: 1 })
        plan.share = Number(control('share').value)
        if (key === 'toggle') plan.enabled = !plan.enabled
      })
      break
    case 'apply': {
      const network = game.sim.transit.network.foot
      const points = v.points.map(({ x, y }) => ({ x, y }))
      if (tool === 'trace') {
        if (points.length !== 2) throw new Error('Choose a start and end point.')
        const route = network.route(points[0], points[1], 4000)
        if (!route) throw new Error('No walking route within 4 km.')
        v.points = route.points
        notify(metres(route.metres) + ' · ' + (route.seconds / 60).toFixed(1) + ' min on foot')
        break
      }
      if (length(points) < 2) throw new Error('Choose a path at least 2 m long.')
      const bridge = tool === 'bridge'
      if (!bridge && points.some((p, i) => i > 0 && !network.clear(points[i - 1], p)))
        throw new Error('Switch to Footbridge to cross water or a limited-access road.')
      const name = control('name').value.trim()
      game.edit((city) => {
        const plan: WalkPlan = (city.walk ??= { paths: [], enabled: false })
        const id = city.next++
        plan.paths.push({ id, points, bridge, name: name || (bridge ? 'Bridge ' : 'Path ') + id })
      })
      control('name').value = ''
      v.points = []
      break
    }
  }
  v.dirty = true
  render()
}
