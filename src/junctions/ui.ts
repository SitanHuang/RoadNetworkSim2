import { bearing } from '../ui/roads/direction.ts'
import { maximumLead } from './advance-green.ts'
import { approachHistory } from './history.ts'
import { districtModesPanel } from '../ui/district-modes.ts'
import type { Game } from '../city/game.ts'
import { value } from '../city/growth.ts'
import type { Junction } from '../core/model.ts'
import { green, turn } from '../core/routes.ts'
import type { Edge } from '../core/routes.ts'
import type { Selection, View } from '../ui/view.ts'
import { btn, esc, head, input, num, row, select } from '../ui/html.ts'
import { approaching } from './queues.ts'
import { approaches, diagram, timing, detectorTiming } from './diagram.ts'
import type { Arm } from './diagram.ts'
import { drawMovements, drawPlan } from './overlay.ts'
import { laneAction, lanePanel, movementLabel } from './lane-editor.ts'
import { drawLaneOverlay } from './lane-overlay.ts'
import { convertRoundabout, DesignError, diameterLimits, planRoundabout } from './roundabout.ts'
import type { Design, Roundabout } from './roundabout.ts'

type Draft = {
  selection: Selection
  design: Design
  camera: { x: number; y: number; zoom: number }
  plan?: Roundabout
  error?: string
  charge?: number
}
const drafts = new WeakMap<View, Draft>()
function draftFor(v: View) {
  const draft = drafts.get(v)
  if (draft?.selection === v.selection) return draft
}
const numberField = (key: string, label: string, n: number, min: number, max: number) =>
  input(key, label, n, `min="${min}" max="${max}" step="1"`)

function refresh(draft: Draft, game: Game) {
  const city = game.city,
    id = draft.selection.id
  draft.plan = undefined
  draft.error = undefined
  try {
    const plan = planRoundabout(city, id, draft.design)
    draft.plan = plan
    if (game.policy.mode === 'budget') {
      const old = city.roads.filter((r) => r.a === id || r.b === id)
      const after = value({ ...city, roads: plan.arms.concat(plan.roads), nodes: plan.nodes })
      const before = value({ ...city, roads: old, nodes: [game.sim.graph.nodes.get(id)!] })
      draft.charge = Math.max(0, after - before)
    }
  } catch (error) {
    if (!(error instanceof DesignError)) throw error
    draft.error = error.message
  }
}

function previewPanel(node: Junction, draft: Draft) {
  const { design, plan, charge } = draft
  const [min, max] = diameterLimits[design.lanes]
  return `${head('Roundabout · Junction ' + node.id, 'junction/cancel')}<section>
    ${input('junction/name', 'Ring name', design.name, 'maxlength="80"')}
    ${select('junction/lanes', 'Circulating lanes', design.lanes, { 1: '1 lane', 2: '2 lanes' })}
    ${numberField('junction/diameter', 'Outer Ø (m)', design.diameter, min, max)}
    ${row('Diameter range', min + '–' + max + ' m')}
    ${node.banned.length || node.connectors ? input('junction/resetTurns', 'Remove turn restrictions and lane connections', !!design.resetTurns) : ''}
    </section><section>${
      plan
        ? `
      ${row('Approaches', plan.arms.length)}
      ${row('Centreline radius', plan.radius.toFixed(1) + ' m')}
      ${row('Splitter radius', plan.forks.toFixed(1) + ' m')}
      ${row('Circulating speed', plan.speed + ' km/h')}
      ${charge !== undefined ? row('Construction', num(charge)) : ''}
      <p>Entries yield to circulating traffic. Each link can be edited after construction.</p>`
        : `<p class="bad">${esc(draft.error)}</p>`
    }
    <div class="buttons">${btn('junction/cancel', 'Cancel')}
      ${plan ? btn('junction/build', 'Build roundabout', 'solid') : '<button disabled>Build roundabout</button>'}</div>
    </section>`
}

function gateway(node: Junction, game: Game) {
  const market = game.city.markets?.find((m) =>
    m.links.some((l) => l.kind === 'road' && l.ref === node.id),
  )
  const g = node.gateway
  return `<section>${input('external', 'External connection', !!g)}
    ${g?.automatic && !market ? '<p>Automatic traffic depends on residents and jobs. Edit a field to keep the rates fixed.</p>' : ''}
    ${
      g
        ? input('gateway/name', 'Name', g.name) +
          (market
            ? row('Regional demand', btn('region/' + market.id, esc(market.name), 'ref'))
            : numberField('gateway/inbound', 'Inbound (veh/h)', g.inbound, 0, 12000) +
              numberField('gateway/outbound', 'Outbound (veh/h)', g.outbound, 0, 12000)) +
          numberField('gateway/through', 'Through (veh/h)', g.through, 0, 12000) +
          (market
            ? '<p>Through traffic is separate from regional demand.</p>'
            : '<p>Morning peak flows reverse in the evening. Through traffic needs a second connection.</p>')
        : ''
    }</section>`
}

function selected(ins: Edge[], v: View) {
  return ins.find((e) => e.id === v.approach) ?? ins[0]
}

function turns(node: Junction, arms: Arm[], from: Edge, priority: boolean) {
  const incoming = arms.filter((a) => a.arrival)
  const exits = arms.filter((a) => a.exit)
  const options = Object.fromEntries(incoming.map((a) => [a.arrival!.id, a.key + ' · ' + a.label]))
  const rules = { auto: 'By axis', priority: 'Priority', yield: 'Yield', stop: 'Stop and yield' }
  return `<section>
    ${select('approach', 'Approach', from.id, options)}
    ${from.control === 'signal' && from.next.some((e) => turn(from, e) === 'right') ? input('junction/redTurn', 'Right on red', !node.noRightOnRed?.includes(from.road.id), 'title="On red, stop before turning and yield to traffic and pedestrians on both crossings. Applies only to permitted right turns from this approach."') : ''}
    ${priority ? select('junction/rule', 'Right of way', node.rules?.[from.road.id] ?? 'auto', rules) : ''}
    <div style="display:grid;grid-template-columns:48% 1fr;gap:10px;align-items:center;margin-top:6px">
      ${diagram(arms, from)}
      <div><h3>Permitted exits</h3>
        ${
          exits
            .map(({ key, exit, road, label }) => {
              if (road === from.road)
                return input(
                  'junction/uTurn',
                  key + ' · U-turn',
                  from.next.includes(exit!),
                  'title="Return along the same road from lane 1 to lane 1. At signals, wait for green."',
                )
              return input(
                'turn/' + from.road.id + '/' + road.id,
                `<span title="${esc(label)}">${key} · ${movementLabel(from, exit!)}</span>`,
                from.connections.has(exit!.id),
              )
            })
            .join('') || '<small>No exit</small>'
        }
        <div class="buttons" style="margin-top:7px">${btn('focus/' + from.road.id, 'Inspect road')}</div>
      </div>
    </div>
    <div class="buttons" style="margin-top:6px">${btn('junction/lanes', 'Lane connections…', '', 'Set which receiving lanes each approach lane can reach')}</div>
    ${node.connectors?.[from.road.id] ? '<p>Custom lane connections' + (from.connections.size > from.next.length ? ' · Some turns have no connected lanes.' : '.') + '</p>' : ''}
    </section>`
}

function advanceFields(node: Junction, arms: Arm[]) {
  const incoming = arms.flatMap((arm) => (arm.arrival ? [arm.arrival] : []))
  const options: Record<string, string> = { 0: 'Together' }
  for (const { arrival, road, key, label } of arms) {
    if (!arrival || !maximumLead(arrival)) continue
    if (incoming.some((e) => e !== arrival && e.primary === arrival.primary))
      options[road.id] = key + ' · ' + bearing(arrival) + ' → ' + label
  }
  const plan = node.advanceGreen
  if (!plan && Object.keys(options).length === 1) return ''
  const active = plan && options[plan.road] && incoming.find((e) => e.road.id === plan.road)
  if (plan && !active) options[plan.road] = 'Inactive · Road ' + plan.road
  const pick = select('junction/first', 'Advance green', plan?.road ?? 0, options)
  if (!plan) return pick
  if (!active)
    return (
      pick +
      '<p>No opposing approach or too little green. Select Together to remove the setting.</p>'
    )
  const max = maximumLead(active)
  const seconds = Math.min(plan.seconds, max)
  const note =
    plan.seconds > max
      ? 'Limited to ' + seconds + ' s of the requested ' + plan.seconds + ' s. '
      : ''
  return (
    pick +
    numberField('junction/lead', 'Head start (s)', seconds, 1, max) +
    '<p>' +
    note +
    'The selected approach starts at the usual time. Others on this axis start later and all finish together.</p>'
  )
}

function signalFields(node: Junction, arms: Arm[]) {
  const limits = node.actuated
  const mode = select('junction/timing', 'Timing', limits ? 'actuated' : 'fixed', {
    fixed: 'Fixed time',
    actuated: 'Vehicle detection',
  })
  if (limits)
    return (
      mode +
      numberField('junction/main', 'Main limit (s)', limits.main, 10, 120) +
      numberField('junction/cross', 'Cross limit (s)', limits.cross, 10, 120) +
      '<p>Each limit starts when a vehicle on the opposing approach requests green.</p>'
    )
  return (
    mode +
    numberField('cycle', 'Cycle (s)', node.cycle, 30, 240) +
    numberField('split', 'Main share (%)', Math.round(node.split * 100), 20, 80) +
    numberField('offset', 'Offset (s)', node.offset, 0, 240) +
    advanceFields(node, arms)
  )
}

function effective(node: Junction, ins: Edge[]) {
  if (node.control !== 'auto') return node.control
  const control = ins[0]?.control ?? 'free'
  return control === 'stop' ? 'priority' : control
}

export function junctionPanel(game: Game, v: View) {
  const graph = game.sim.graph,
    id = v.selection!.id
  const node = graph.nodes.get(id)!
  const draft = draftFor(v)
  if (draft) return previewPanel(node, draft)
  const ins = graph.incoming.get(id)!
  const arms = approaches(ins, graph.outgoing.get(id)!)
  const from = selected(ins, v)
  if (v.laneEdit) return lanePanel(graph, v, arms, from)
  const control = effective(node, ins)
  const axis = Object.fromEntries(arms.map((a) => [a.road.id, a.key + ' · ' + a.label]))
  const options = {
    signal: 'Signal',
    priority: 'Priority',
    stop: 'All-way stop',
    free: 'Uncontrolled',
  }
  const auto = node.control === 'auto' ? 'Auto · ' + options[control] : 'Automatic'
  const ring = arms.find((a) => a.road.roundabout)?.road.roundabout
  return `${head('Junction ' + id)}<section>
    ${input('name', 'Name', node.name ?? '', 'maxlength="80"')}
    ${select('control', 'Control', node.control, { auto, ...options })}
    ${control === 'signal' || control === 'priority' ? select('priority', 'Main axis', node.priority ?? 0, { 0: 'Automatic', ...axis }) : ''}
    ${control === 'signal' ? signalFields(node, arms) : ''}
    ${ring ? row('Roundabout', ring) : arms.length >= 3 ? `<div class="buttons">${btn('junction/preview', 'Design roundabout…')}</div>` : ''}
    </section>
    ${from ? turns(node, arms, from, control === 'priority') : ''}
    ${from || node.gateway ? `<section id="detail">${junctionDetail(game, v)}</section>` : ''}
    ${gateway(node, game)}`
}

export function junctionDetail(game: Game, v: View) {
  const { graph, time, traffic } = game.sim,
    id = v.selection!.id
  const node = graph.nodes.get(id)!
  const ins = graph.incoming.get(id)!,
    from = selected(ins, v)
  const arms = approaches(ins, graph.outgoing.get(id)!)
  const modes = node.gateway ? districtModesPanel(game, -id, v.districtMinutes) : ''
  if (!from) return modes
  const signal = effective(node, ins) === 'signal'
  return `${from.phase ? detectorTiming(node, from.phase, time) : signal ? timing(node, time, arms) : ''}
    <table><thead><tr><th>From</th><th>Rule</th><th title="Mean vehicle speed at the last 10-second sample">km/h</th><th title="Vehicles below 5 km/h at the last 10-second sample">Queue</th></tr></thead>
    <tbody>${arms
      .map(({ arrival: e, label, key }) => {
        if (!e) return ''
        const t = traffic.get(e.id)!
        const rule = signal
          ? e.primary
            ? 'Main'
            : 'Cross'
          : e.control === 'priority'
            ? e.primary
              ? 'Priority'
              : 'Yield'
            : e.control === 'stop'
              ? 'Stop'
              : 'Free'
        const dot = signal
          ? `<i class="dot" style="background:${green(e, time) ? '#2b7468' : '#bf4736'}"></i>`
          : ''
        return `<tr data-action="junction/from-${e.id}" style="cursor:pointer">
        <td class="${e === from ? 'approach' : ''}">${btn('focus/' + e.road.id, `<span class="ell">${key} · ${esc(label)}</span>`, 'ref', 'Inspect ' + label)}</td>
        <td>${dot}${rule}</td><td>${t.count ? Math.round(t.speed * 3.6) : '—'}</td><td>${t.queue}</td></tr>`
      })
      .join(
        '',
      )}</tbody></table>${approachHistory(game, arms, v.roadMinutes)}${approaching(game, from)}${modes}`
}

export function junctionAction(arg: string, game: Game, v: View, render: () => void) {
  const selection = v.selection!
  if (arg === 'lanes' || arg.startsWith('lane-')) laneAction(arg, game, v)
  if (arg.startsWith('from-')) v.approach = Number(arg.slice(5))
  if (arg === 'preview') {
    const node = game.sim.graph.nodes.get(selection.id)!
    const draft: Draft = {
      selection,
      design: { lanes: 1, diameter: 40, name: node.name ?? '' },
      camera: { x: v.x, y: v.y, zoom: v.zoom },
    }
    refresh(draft, game)
    drafts.set(v, draft)
    v.center(node)
    v.scale(Math.min(v.width, v.height) / (125 * v.zoom))
  }
  if (arg === 'cancel') {
    Object.assign(v, draftFor(v)!.camera)
    drafts.delete(v)
  }
  if (arg === 'build') {
    const draft = draftFor(v)!
    game.edit((c) => convertRoundabout(c, selection.id, draft.design))
    drafts.delete(v)
    v.reset()
    v.selection = selection
  }
  v.dirty = true
  render()
}

export function junctionChange(
  key: string,
  value: string | number | boolean,
  game: Game,
  v: View,
  render: () => void,
) {
  const id = v.selection!.id
  if (key === 'approach') {
    v.approach = Number(value)
    v.laneEdit!.lane = 0
  } else if (key === 'first' || key === 'lead') {
    const road = key === 'first' ? Number(value) : game.sim.graph.nodes.get(id)!.advanceGreen!.road
    const edge = game.sim.graph.incoming.get(id)!.find((e) => e.road.id === road)
    if (edge) v.approach = edge.id
    game.edit((c) => {
      const node = c.nodes.find((n) => n.id === id)!
      if (!edge) delete node.advanceGreen
      else {
        const seconds = key === 'first' ? (node.advanceGreen?.seconds ?? 8) : Number(value)
        node.advanceGreen = { road, seconds: Math.min(seconds, maximumLead(edge)) }
      }
    })
  } else if (key === 'timing' || key === 'main' || key === 'cross') {
    game.edit((c) => {
      const node = c.nodes.find((n) => n.id === id)!
      if (key === 'timing') {
        if (value === 'fixed') delete node.actuated
        else node.actuated = { main: 35, cross: 25 }
      } else node.actuated![key] = Number(value)
    })
  } else if (key === 'redTurn' || key === 'uTurn') {
    const road = selected(game.sim.graph.incoming.get(id)!, v).road.id
    game.edit((c) => {
      const node = c.nodes.find((n) => n.id === id)!
      const rule = key === 'redTurn' ? 'noRightOnRed' : 'uTurns'
      const roads = new Set(node[rule])
      if (key === 'redTurn' ? !value : value) roads.add(road)
      else roads.delete(road)
      if (roads.size) node[rule] = [...roads]
      else delete node[rule]
      if (key === 'uTurn' && value) {
        node.banned = node.banned.filter(([a, b]) => a !== road || b !== road)
        const masks = node.connectors?.[road]
        if (masks?.[road]) {
          delete masks[road]
          if (!Object.keys(masks).length) delete node.connectors![road]
          if (!Object.keys(node.connectors!).length) delete node.connectors
        }
      }
    })
  } else if (key === 'rule') {
    const from = selected(game.sim.graph.incoming.get(id)!, v)
    game.edit((c) => {
      const node = c.nodes.find((n) => n.id === id)!
      const rules: NonNullable<Junction['rules']> = (node.rules ??= {})
      if (value === 'auto') delete rules[from.road.id]
      else rules[from.road.id] = value as 'stop' | 'yield' | 'priority'
    })
  } else {
    const draft = draftFor(v)!
    const design = draft.design
    if (key === 'lanes') {
      design.lanes = Number(value) as 1 | 2
      const [min, max] = diameterLimits[design.lanes]
      if (design.diameter < min || design.diameter > max)
        design.diameter = design.lanes === 2 ? 58 : 40
    }
    if (key === 'name') design.name = String(value)
    if (key === 'diameter') design.diameter = Number(value)
    if (key === 'resetTurns') design.resetTurns = Boolean(value)
    refresh(draft, game)
    const fit = Math.min(v.width, v.height) / (2 * design.diameter)
    if (v.zoom > fit) v.scale(fit / v.zoom)
  }
  v.dirty = true
  render()
}

export function drawJunction(ctx: CanvasRenderingContext2D, game: Game, v: View) {
  if (v.selection?.type !== 'node') return
  const draft = draftFor(v)
  const id = v.selection.id,
    graph = game.sim.graph
  const node = graph.nodes.get(id)!
  ctx.save()
  if (v.laneEdit) drawLaneOverlay(ctx, graph, v)
  else if (draft) drawPlan(ctx, v.zoom, node, draft.design, draft.plan)
  else {
    const from = selected(graph.incoming.get(id)!, v)
    if (from) drawMovements(ctx, v.zoom, from, graph.outgoing.get(id)!)
  }
  ctx.restore()
}
