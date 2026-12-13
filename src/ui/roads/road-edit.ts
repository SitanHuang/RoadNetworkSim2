import type { Game } from '../../city/game.ts'
import {
  corridorFor,
  corridorPaths,
  exceptions,
  sharedDefaults,
} from '../../city/road-corridors.ts'
import { classes, type Road } from '../../core/model.ts'
import { names } from '../../core/vehicles.ts'
import { length } from '../../core/geometry.ts'
import { routeEstimate } from '../../core/travel-time.ts'
import { btn, esc, head, input, metres, num, row, select, tabs } from '../html.ts'
import { accent, dot, stroke, type Context } from '../map/drawing.ts'
import { pavement } from '../roadways.ts'
import { width } from '../scale.ts'
import type { View } from '../view.ts'
import type { RoadDraft } from './road-draft.ts'

export function editButton(game: Game, road: Road) {
  if (road.roundabout) return ''
  const group = corridorFor(game.city, road.id)
  const label = group ? 'Edit corridor · ' + group.name : 'Edit multiple sections…'
  const local = group && exceptions(road, group).length
  return (
    `<div class="buttons road-edit-button">${btn('road-edit/open', esc(label), '', label + ' · Preview sections before applying speed, lane or access changes')}</div>` +
    (local
      ? `<div class="row"><span>Local exceptions</span>${btn('road-edit/reset', 'Use defaults', 'ref', 'Restore the speed, lane and access defaults defined by this corridor')}</div>`
      : '')
  )
}

function endpoints(d: RoadDraft, game: Game) {
  const options = Object.fromEntries(
    d.chain.nodes.map((id) => {
      const n = game.sim.graph.nodes.get(id)!
      return ['j' + id, 'J' + id + (n.name ? ' · ' + n.name : '')]
    }),
  )
  return `${select('road-edit/from', 'A · Start', 'j' + d.from, options)}
    ${select('road-edit/to', 'B · End', 'j' + d.to, options)}
    ${tabs('road-edit', { from: 'Pick A', to: 'Pick B', swap: 'Swap ends' }, d.endpoint)}
    <p>Click a junction along the dashed line. Changing either end resets manual picks.${d.loop ? ' Swap ends for the other arc, or choose Full loop for both.' : ''}</p>`
}

function selection(d: RoadDraft, game: Game) {
  const scopes: Record<string, string> = {
    section: 'Section',
    stretch: 'Stretch',
    chain: d.loop ? 'Full loop' : 'Alignment',
  }
  if (d.named.length) scopes.named = 'Named road · ' + d.anchor.name
  if (d.group) scopes.saved = 'Corridor · ' + d.group.name
  const span = d.roads.reduce((sum, r) => sum + length(r.points), 0)
  const current = sharedDefaults(d.roads)
  const counts = new Map<string, number>()
  for (const road of d.roads) {
    const name = classes[road.kind].title
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return `<section>
   ${select('road-edit/scope', 'Start with', d.scope, scopes)}
   ${d.scope === 'stretch' ? endpoints(d, game) : ''}
   <div class="row"><b>${d.ids.size} ${d.ids.size === 1 ? 'section' : 'sections'} · ${metres(span)}</b>${btn('road-edit/fit', 'Fit selection', 'ref')}</div>
   ${counts.size > 1 ? row('Sections by class', [...counts].map(([key, n]) => key + ' ' + n).join(' · ')) : ''}
   ${d.ids.size ? row('Current limits', (current.speed ? current.speed + ' km/h' : 'Mixed speeds') + ' · ' + (current.lanes ? current.lanes + ' lane' + (current.lanes === 1 ? '' : 's') : 'Mixed lanes')) : ''}
   <p>${d.manual ? 'Custom selection. ' : ''}Click a section to add or remove it. Shift-click to add a whole alignment.</p>
   </section>`
}

function access(d: RoadDraft) {
  const mode = select('road-edit/access', 'Vehicle access', d.access, {
    keep: 'Unchanged',
    set: 'Set restrictions',
    all: 'Allow all',
  })
  if (d.access !== 'set') return mode
  return (
    mode +
    '<p>Uncheck classes to restrict. This replaces the road access rule. Equal hours apply all day.</p>' +
    Object.entries(names)
      .map(([key, label]) =>
        input('road-edit/allow/' + key, label, !d.rule.exclude.some((v) => v === key)),
      )
      .join('') +
    input('road-edit/start', 'Restrict from (h)', d.rule.from, 'required min="0" max="23"') +
    input('road-edit/end', 'Until (h)', d.rule.to, 'required min="0" max="23"')
  )
}

function membership(d: RoadDraft) {
  const group = d.editing
  if (!group && !d.canSave && !d.save)
    return '<p>Some sections already belong to a corridor. You can change their settings here without regrouping them.</p>'
  const save = group ? '' : input('road-edit/save', 'Save as corridor', d.save)
  if (!d.saving) return save
  const changed = group ? d.members.filter((id) => !d.ids.has(id)).length : 0
  const count = group
    ? d.roads.filter((r) => r.corridor === group.id && exceptions(r, group).length).length
    : 0
  const defaults = group?.defaults
  const labels = []
  if (defaults?.speed) labels.push(defaults.speed + ' km/h')
  if (defaults?.lanes) labels.push(defaults.lanes + ' lane' + (defaults.lanes === 1 ? '' : 's'))
  if (defaults?.pedestrians) labels.push('Pedestrians · ' + defaults.pedestrians)
  if (defaults?.policy !== undefined) labels.push(defaults.policy ? 'Restricted' : 'All vehicles')
  return (
    save +
    input('road-edit/name', 'Corridor name', d.name, 'required maxlength="80"') +
    (labels.length ? row('Defaults', labels.join(' · ')) : '') +
    (count ? input('road-edit/keep', 'Keep local exceptions (' + count + ')', d.keep) : '') +
    (changed
      ? `<p>Applying removes ${changed} ${changed === 1 ? 'section' : 'sections'} from this corridor and keeps their current limits.</p>`
      : '')
  )
}

function numberField(
  key: 'speed' | 'lanes',
  label: string,
  d: RoadDraft,
  min: number,
  max: number,
) {
  return `<label class="row"><span>${label}</span><input type="number" data-field="road-edit/${key}" placeholder="Unchanged" min="${min}" max="${max}" value="${d.patch[key] ?? ''}"></label>`
}

export function draftPanel(d: RoadDraft, game: Game) {
  return (
    head('Edit road sections', 'road-edit/cancel') +
    selection(d, game) +
    `<section>
  ${numberField('speed', 'Speed limit (km/h)', d, 10, 160)}
  ${numberField('lanes', 'Lanes per direction', d, 1, 6)}
  ${select('road-edit/pedestrians', 'Pedestrians', d.patch.pedestrians ?? 'keep', { keep: 'Unchanged', auto: 'Auto by section', allow: 'Allow', block: 'Block' })}
  ${access(d)}
  ${membership(d)}
  ${game.policy.mode === 'budget' ? row('Construction', '<b id="bulk-cost">' + num(d.charge) + '</b>') : ''}
  <div class="buttons">${btn('road-edit/apply', 'Apply to ' + num(d.ids.size), 'solid')}${btn('road-edit/cancel', 'Cancel')}</div>
  ${d.editing ? '<details><summary>Remove grouping</summary><p>Keep the roads and their settings.</p>' + btn('road-edit/disband', 'Dissolve corridor', 'danger') + '</details>' : ''}
  </section><section id="road-estimates"></section>`
  )
}

export function estimates(game: Game, d: RoadDraft) {
  const graph = game.sim.graph
  const paths = corridorPaths(graph, d.ids)
  if (!paths.length) return '<p>No open car route in the selection.</p>'
  const rows = paths
    .slice(0, 8)
    .map((path) => {
      const first = graph.edges.get(path[0])!,
        last = graph.edges.get(path.at(-1)!)!
      const cost = routeEstimate(graph, path)
      let label = first.from.id + ' → ' + last.to.id
      if (first.from.id === last.to.id) {
        // Map coordinates increase to the south.
        const orientation = path.reduce((sum, id) => {
          const { from, to } = graph.edges.get(id)!
          return sum + from.x * to.y - from.y * to.x
        }, 0)
        label = (orientation > 0 ? 'CW' : 'CCW') + ' · ' + first.from.id
      }
      const worst = path
        .map((id) => game.sim.traffic.get(id)!)
        .reduce((a, b) => (a.queue >= b.queue ? a : b))
      const queue = worst.queue
        ? btn(
            'road-edit/queue/' + worst.edge.id,
            String(worst.queue),
            'ref',
            'Locate the longest queue · Road ' +
              worst.edge.road.id +
              ' towards J' +
              worst.edge.to.id,
          )
        : '0'
      const flow = game.sim.traffic.get(last.id)!.flow
      const delay = cost.total - cost.running
      return `<tr><td>${label}</td><td>${(cost.total / 60).toFixed(1)}</td><td>${(delay / 60).toFixed(1)}</td><td>${flow}</td><td>${queue}</td></tr>`
    })
    .join('')
  return `<h3>Current car routes</h3><table><thead><tr><th title="Start and end junctions, or a clockwise (CW) or counterclockwise (CCW) loop">Route</th><th title="Estimated time along the selected sections">Min</th><th title="Time above free flow in minutes">Delay</th><th title="Vehicles leaving the last section in the last complete minute">Exits/min</th><th title="Longest queue on the route at the last ten-second reading">Max Q</th></tr></thead><tbody>${rows}</tbody></table>
 <p>${paths.length > 8 ? 'First eight routes. ' : ''}Current estimates in minutes. Exits count all traffic leaving the last section. Click a queue to locate it.</p>`
}

export function drawDraft(ctx: Context, game: Game, v: View, d: RoadDraft) {
  const z = v.zoom
  ctx.save()
  if (d.scope === 'stretch') {
    ctx.setLineDash([5 / z, 4 / z])
    const chain = new Set(d.chain.ids)
    for (const r of game.city.roads)
      if (chain.has(r.id)) stroke(ctx, pavement(game.sim.graph, r), 2 / z, '#e88b30')
    ctx.setLineDash([])
  }
  for (const r of d.roads) {
    const line = pavement(game.sim.graph, r)
    const w = width(r, z, v.lanesVisible)
    stroke(ctx, line, (w + 5) / z, '#008faeaf')
    stroke(ctx, line, 1.4 / z, '#fff')
  }
  if (d.focus) {
    const edge = game.sim.graph.edges.get(d.focus)!
    stroke(ctx, pavement(game.sim.graph, edge.road), 4 / z, '#dc631b')
    dot(ctx, edge.to, 5 / z, '#dc631b')
  }
  if (d.scope === 'stretch') {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold ' + 12 / z + 'px sans-serif'
    for (const [label, id] of [
      ['A', d.from],
      ['B', d.to],
    ] as const) {
      const node = game.sim.graph.nodes.get(id)!
      dot(ctx, node, 11 / z, 'white')
      dot(ctx, node, 10 / z, accent)
      ctx.fillStyle = 'white'
      ctx.fillText(label, node.x, node.y)
    }
  }
  ctx.restore()
}
