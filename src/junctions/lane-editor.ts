import type { Game } from '../city/game.ts'
import type { Junction } from '../core/model.ts'
import { mergeLane } from '../core/ramps.ts'
import { turn, type Edge, type Graph } from '../core/routes.ts'
import { btn, esc, head, select } from '../ui/html.ts'
import type { View } from '../ui/view.ts'
import { automaticConnections } from './connections.ts'
import type { Arm } from './diagram.ts'

type Rules = NonNullable<Junction['connectors']>
type Edit = { approach: number; lane: number; before: Rules; after: Rules }

export function movementLabel(from: Edge, to: Edge) {
  const movement = turn(from, to)
  if (movement !== 'straight' || from.road.roundabout || to.road.roundabout) return movement
  if (to.road.kind === 'ramp' && from.road.kind !== 'ramp') return 'exit'
  if (from.road.kind === 'ramp' && to.road.kind !== 'ramp') return 'merge'
  return movement
}

function destinations(graph: Graph, from: Edge) {
  return graph.outgoing.get(from.to.id)!.filter((e) => from.connections.has(e.id))
}

function branches(graph: Graph, from: Edge) {
  const exits = destinations(graph, from).filter((e) => e.road !== from.road)
  const ramps = exits.filter((e) => e.road.kind === 'ramp' && !e.road.roundabout)
  const through = exits.find((e) => e.road.kind !== 'ramp' && turn(from, e) === 'straight')
  return {
    through,
    ramp: ramps.length === 1 ? ramps[0] : undefined,
    merge: from.road.kind === 'ramp' ? exits.find((e) => e.road.kind === 'highway') : undefined,
  }
}

// Lane numbers start at the driver's left. Aligning the right edges of
// two groups requires shifting the indices by the difference in width.
function matchLanes(from: Edge, to: Edge, right = false) {
  const n = to.road.lanes
  const shift = right ? n - from.road.lanes : 0
  return Array.from(
    { length: from.road.lanes },
    (_, i) => 1 << Math.max(0, Math.min(n - 1, i + shift)),
  )
}

export class LaneDraft {
  lane = 0
  rules: Rules
  readonly past: Edit[] = []
  readonly future: Edit[] = []
  readonly camera
  constructor(node: Junction, v: View) {
    this.rules = node.connectors ?? {}
    this.camera = { x: v.x, y: v.y, zoom: v.zoom }
  }

  masks(from: Edge, to: Edge) {
    const rules = this.rules[from.road.id]?.[to.road.id]
    if (!rules) return automaticConnections(from, to)
    // A saved movement can outlive a change to either road's width.
    // Start with the lanes that still exist in the running layout.
    return rules === from.to.connectors?.[from.road.id]?.[to.road.id]
      ? from.connections.get(to.id)!
      : rules
  }

  private set(from: Edge, to: Edge, masks: number[]) {
    const rules = (this.rules[from.road.id] ??= {})
    rules[to.road.id] = masks
  }

  private restore(from: Edge, to?: Edge) {
    const rules = this.rules[from.road.id]
    if (!rules) return
    if (to) delete rules[to.road.id]
    if (!to || !Object.keys(rules).length) delete this.rules[from.road.id]
  }

  undo(v: View, redo: boolean) {
    const command = (redo ? this.future : this.past).pop()
    if (!command) return
    v.approach = command.approach
    this.lane = command.lane
    this.rules = redo ? command.after : command.before
    const history = redo ? this.past : this.future
    history.push(command)
  }

  edit(graph: Graph, from: Edge, command: string) {
    const [key, id, number] = command.split(':')
    if (key === 'in') {
      this.lane = Number(id)
      return
    }
    const before = this.rules
    // Each command replaces one approach and retains the previous rules
    // for local undo. Only Apply enters the city's layout history.
    this.rules = { ...before, [from.road.id]: { ...before[from.road.id] } }
    if (key === 'out') {
      const exit = graph.edges.get(Number(id))!
      const masks = this.masks(from, exit).slice()
      masks[this.lane] ^= 1 << Number(number)
      this.set(from, exit, masks)
    } else if (key === 'reset') this.restore(from, id ? graph.edges.get(Number(id)) : undefined)
    else {
      const { through, ramp, merge } = branches(graph, from)
      if (key === 'stay' && through) this.set(from, through, matchLanes(from, through))
      if (merge && key === 'merge')
        this.set(
          from,
          merge,
          matchLanes(from, merge, mergeLane(from, merge) === merge.road.lanes - 1),
        )
      if ((key === 'dedicated' || key === 'shared') && through && ramp) {
        const side = mergeLane(from, ramp)
        const right = side === undefined ? Math.sin(ramp.start - from.end) > 0 : side > 0
        const main = matchLanes(from, through, !right)
        const branch = automaticConnections(from, ramp)
        const width = Math.min(ramp.road.lanes, from.road.lanes)
        for (let i = 0; i < main.length; i++) {
          const rank = right ? main.length - 1 - i : i
          if (rank < width && (key === 'dedicated' || rank < width - 1)) main[i] = 0
        }
        this.set(from, ramp, branch)
        this.set(from, through, main)
      }
    }
    if (JSON.stringify(before) !== JSON.stringify(this.rules)) {
      this.past.push({ approach: from.id, lane: this.lane, before, after: this.rules })
      this.future.length = 0
    }
  }
}

export function laneAction(arg: string, game: Game, v: View) {
  const graph = game.sim.graph
  const node = graph.nodes.get(v.selection!.id)!
  if (arg === 'lanes') {
    v.approach ??= graph.incoming.get(node.id)![0].id
    v.laneEdit = new LaneDraft(node, v)
  }
  const draft = v.laneEdit!
  if (arg === 'lanes' || arg === 'lane-fit') {
    v.center(node)
    v.zoom = Math.min(12, Math.max(6, Math.min(v.width, v.height) / 86))
  } else if (arg === 'lane-undo' || arg === 'lane-redo') {
    draft.undo(v, arg === 'lane-redo')
  } else if (arg === 'lane-apply' || arg === 'lane-cancel') {
    if (arg === 'lane-apply')
      game.edit((city) => {
        const junction = city.nodes.find((n) => n.id === node.id)!
        if (Object.keys(draft.rules).length) junction.connectors = structuredClone(draft.rules)
        else delete junction.connectors
      })
    v.stopMotion()
    Object.assign(v, draft.camera)
    v.laneEdit = undefined
  } else draft.edit(graph, graph.edges.get(v.approach!)!, arg.slice(5))
}

function presets(graph: Graph, from: Edge) {
  const { through, ramp, merge } = branches(graph, from)
  const buttons = []
  if (through && from.road.lanes > 1)
    buttons.push(
      btn(
        'junction/lane-stay',
        'Stay in lane',
        '',
        'Match through lanes from the left. Extra lanes merge into the last receiving lane.',
      ),
    )
  if (through && ramp && from.road.kind !== 'ramp') {
    buttons.push(
      btn(
        'junction/lane-shared',
        'Shared exit',
        '',
        'Keep the innermost exit lane open to through traffic as well.',
      ),
    )
    if (from.road.lanes > ramp.road.lanes)
      buttons.push(
        btn(
          'junction/lane-dedicated',
          'Exit only',
          '',
          'Reserve one approach lane for each ramp lane.',
        ),
      )
  }
  if (merge)
    buttons.push(
      btn(
        'junction/lane-merge',
        'Merge',
        '',
        'Match the ramp lanes to the nearest side of the expressway.',
      ),
    )
  return buttons.length ? '<div class="buttons">' + buttons.join('') + '</div>' : ''
}

function checks(arms: Arm[], from: Edge, d: LaneDraft) {
  const warnings: string[] = []
  const movements = arms.filter((a) => a.exit && from.connections.has(a.exit.id))
  if (!movements.length)
    return '<p>No open exits. Check permitted turns in the junction inspector.</p>'
  const masks = movements.map((a) => d.masks(from, a.exit!))
  for (let i = 0; i < from.road.lanes; i++) {
    if (!masks.some((m) => m[i])) warnings.push('Lane ' + (i + 1) + ' has no exit.')
  }
  for (const [i, arm] of movements.entries()) {
    const rules = masks[i]
    if (!rules.some(Boolean))
      warnings.push('No connection to ' + arm.key + '. This turn will be unavailable.')
    let used = 0
    for (const mask of rules) {
      // The lowest destination bit of this lane must not be left of a
      // higher destination bit already reached from a lane to its left.
      if (mask && used >= 2 * (mask & -mask)) {
        warnings.push('Paths to ' + arm.key + ' cross. Drivers must wait for one another.')
        break
      }
      used |= mask
    }
    const dest = arm.exit!
    const missing = []
    for (let lane = 0; lane < dest.road.lanes; lane++) {
      if (
        !arms.some(
          ({ arrival }) =>
            arrival?.connections.has(dest.id) &&
            d.masks(arrival, dest).some((m) => m & (1 << lane)),
        )
      )
        missing.push(arm.key + (lane + 1))
    }
    if (missing.length && rules.some(Boolean))
      warnings.push('No direct entry to ' + missing.join(', ') + '.')
  }
  return warnings.length ? '<p class="bad">' + warnings.join(' ') + '</p>' : ''
}

function choices(n: number, command: string, active: number, hint: string) {
  return (
    '<div class="lane-options">' +
    Array.from({ length: n }, (_, i) => {
      const on = !!(active & (1 << i))
      const title = esc(hint + (i + 1))
      return `<button data-action="junction/lane-${command}:${i}" aria-pressed="${on}" title="${title}" aria-label="${title}">${i + 1}</button>`
    }).join('') +
    '</div>'
  )
}

export function lanePanel(graph: Graph, v: View, arms: Arm[], from: Edge) {
  const d = v.laneEdit!
  const options = Object.fromEntries(
    arms.filter((a) => a.arrival).map((a) => [a.arrival!.id, a.key + ' · ' + a.label]),
  )
  const rows = arms
    .map(({ exit, key, label }) => {
      if (!exit || !from.connections.has(exit.id)) return ''
      if (exit.road === from.road)
        return d.lane === 0
          ? `<div class="lane-movement"><div class="lane-title"><strong>${key} · U-turn · lane 1</strong><span title="${esc(label)}">${esc(label)}</span><small>Fixed</small></div></div>`
          : ''
      const masks = d.masks(from, exit)
      const custom = d.rules[from.road.id]?.[exit.road.id]
      const state = custom
        ? btn(
            'junction/lane-reset:' + exit.id,
            'Reset',
            'ref',
            'Restore automatic connections to ' + label,
          )
        : '<small>Auto</small>'
      return `<div class="lane-movement">
      <div class="lane-title"><strong>${key} · ${movementLabel(from, exit)}</strong><span title="${esc(label)}">${esc(label)}</span>${state}</div>
      ${choices(exit.road.lanes, 'out:' + exit.id, masks[d.lane], 'Toggle ' + key + ' · ' + label + ' · lane ')}
    </div>`
    })
    .join('')
  const edited = JSON.stringify(from.to.connectors ?? {}) !== JSON.stringify(d.rules)
  return `${head('Lane connections · J' + from.to.id, 'junction/lane-cancel')}
    <section class="lane-editor">
      ${select('junction/approach', 'Approach', from.id, options)}
      <div class="row"><h3>Incoming lane</h3>${btn('junction/lane-fit', 'Centre junction', 'ref')}</div>
      ${choices(from.road.lanes, 'in', 1 << d.lane, 'Select incoming lane ')}
      <p>Lane 1 is on the driver’s left. Select a circle, then toggle the receiving lanes with the squares.</p>
      <h3>Exits from lane ${d.lane + 1}</h3>
      ${rows}
      ${checks(arms, from, d)}
      ${presets(graph, from)}
      <div class="buttons">${btn('junction/lane-reset', 'Reset approach', '', 'Restore automatic connections for this approach')}${edited ? btn('junction/lane-apply', 'Apply', 'solid', 'Apply all edited approaches as one change') : '<button disabled>Apply</button>'}${btn('junction/lane-cancel', 'Cancel', '', 'Discard lane edits (Esc)')}</div>
    </section><div id="lane-report"></div>`
}
