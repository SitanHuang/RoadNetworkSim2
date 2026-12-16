import { mapMode, modeStops } from './filter.ts'
import type { BoardingWindow } from './boarding.ts'
import type { Period } from './activity.ts'
import type { Game } from '../city/game.ts'
import { distance } from '../core/geometry.ts'
import { bounds } from '../core/space.ts'
import type { Point } from '../core/model.ts'
import type { View } from '../ui/view.ts'
import { notify } from '../ui/html.ts'
import type { Group } from './intent.ts'
import type { Draft } from './draft.ts'
import { addPoint, easeCurve, editDraft, prepareLine } from './draft.ts'
import { changeProperty, newStop, stopWarning, setHeading } from './properties.ts'
import { passengerPosition } from './position.ts'
import { alignment, platformHit, roadside } from './rail.ts'
import type { Mode, Stop } from './model.ts'

export interface Editor {
  mode?: Mode
  page: 'lines' | 'stops' | 'journeys' | 'matrix'
  section?: 'route' | 'riders' | 'demand' | 'runs' | 'edit'
  line?: number
  stop?: number
  run?: number
  endpoint?: number
  window?: BoardingWindow
  period?: Period | 'now' | 'all'
  group: Group
  placing?: 'new' | 'move' | 'rail' | 'metro'
  draft?: Draft
  revision: number
  catchment: boolean
  warning?: string
}

const editors = new WeakMap<Game, Editor>()

export function restoreEditing(game: Game, editor: Editor) {
  editors.set(game, editor)
}

export function editing(game: Game) {
  let editor = editors.get(game)
  if (!editor) {
    editor = { page: 'lines', group: 'destinations', catchment: true, revision: game.revision }
    editors.set(game, editor)
  }
  if (editor.revision !== game.revision) {
    editor.revision = game.revision
    editor.warning = undefined
    editor.draft = editor.placing = undefined
    const { network } = game.sim.transit
    if (editor.line && !network.lines.has(editor.line)) editor.line = undefined
    if (editor.stop && !network.stops.has(editor.stop)) editor.stop = undefined
  }
  return editor
}

export function snapStop(game: Game, v: View, p: Point) {
  const editor = editing(game)
  const { draft } = editor
  if (draft?.guide !== undefined) return { point: p }
  let best = Math.min(220, 12 / v.zoom),
    match: Stop | undefined
  if (draft && draft.stops.length >= 3 && draft.at === draft.stops.length && !draft.loop) {
    const first = draft.stops[0]
    if (distance(first, p) < best) return { existing: first, point: first }
  }
  const visible = modeStops(game.sim.transit.network, mapMode(editor))
  for (const stop of game.sim.transit.network.stops.values()) {
    if (visible && !visible.has(stop.id)) continue
    if (stop.id === editor.stop && editor.placing === 'move') continue
    const gap =
      v.zoom > 0.24 && platformHit(stop, p, game.sim.transit.network.serves.get(stop.id))
        ? 0
        : distance(p, stop)
    if (gap < best) {
      match = stop
      best = gap
    }
  }
  if (match) return { existing: match, point: match }
  const mode =
    editor.placing === 'move' && editor.stop
      ? game.sim.transit.network.stops.get(editor.stop)?.platform
      : editor.placing
  if (mode === 'metro' || mode === 'rail') return { point: roadside(game.city, p, mode) }
  best = editor.draft?.mode === 'bus' ? 180 : Math.min(120, 10 / v.zoom)
  let point = p
  for (const node of game.sim.graph.nodes.values()) {
    const gap = distance(p, node)
    if (
      gap < best &&
      game.sim.graph.outgoing
        .get(node.id)!
        .some((e) => e.road.kind === 'street' || e.road.kind === 'avenue')
    ) {
      best = gap
      point = node
    }
  }
  return { point }
}

function saveLine(game: Game, editor: Editor, draft: Draft) {
  const commit = prepareLine(draft)
  if (typeof commit === 'string') {
    editor.warning = commit
    return
  }
  game.edit((city) => {
    editor.line = commit(city)
  })
  editor.page = 'lines'
  if (editor.mode) editor.mode = draft.mode
  editor.draft = undefined
}

function showSection(v: View, draft: Draft, index: number) {
  draft.guide = index
  const track = alignment(draft.stops, draft.mode, draft.guides, draft.loop)[index]
  const { left, right, top, bottom } = bounds(track, 100)
  v.center({ x: (left + right) / 2, y: (top + bottom) / 2 })
  if (v.width && v.height) v.zoom = Math.min(2, v.width / (right - left), v.height / (bottom - top))
}

export function transitClick(game: Game, v: View, p: Point) {
  game.sim.transit.watch()
  const editor = editing(game)
  editor.warning = undefined
  const { draft, placing } = editor
  const { point, existing } = snapStop(game, v, p)
  if (draft) {
    const warning = addPoint(
      draft,
      point,
      existing,
      () =>
        newStop(game.city, point, draft.next, (game.city.transit?.stops.length ?? 0) - draft.next),
      point !== p,
    )
    if (warning) notify(warning)
  } else if (placing) {
    if (existing) return notify('There is already a stop here.')
    let moved: Stop | undefined
    if (placing === 'move') {
      const stop = game.sim.transit.network.stops.get(editor.stop!)!
      moved = { ...stop, x: point.x, y: point.y }
      if (stop.platform && stop.platform !== 'bus') {
        delete moved.entrance
        Object.assign(moved, point)
      }
      editor.warning = stopWarning(game, moved)
      if (editor.warning) return
    }
    game.edit((city) => {
      const plan = (city.transit ??= { stops: [], lines: [] })
      if (placing !== 'move') {
        editor.stop = city.next++
        const base = newStop(city, point, editor.stop, plan.stops.length + 1)
        plan.stops.push(
          placing === 'new' ? base : { ...base, ...roadside(city, p, placing), platform: placing },
        )
      } else plan.stops[plan.stops.findIndex((s) => s.id === editor.stop)] = moved!
    })
    editor.placing = undefined
    editor.page = 'stops'
  } else if (existing) {
    editor.run = editor.endpoint = undefined
    editor.page = 'stops'
    editor.stop = existing.id
    editor.line = undefined
  } else {
    editor.run = editor.endpoint = undefined
    editor.stop = editor.line = undefined
    editor.page = 'lines'
  }
  v.dirty = true
}

export function selectPassenger(game: Game, v: View, id: number) {
  if (v.tool !== 'transit') {
    v.reset()
    v.tool = 'transit'
  }
  const editor = editing(game)
  editor.page = 'journeys'
  editor.stop =
    editor.line =
    editor.run =
    editor.endpoint =
    editor.draft =
    editor.placing =
      undefined
  game.sim.transit.watch(id)
  v.dirty = true
}

export function transitAction(game: Game, v: View, command: string) {
  const [, key, arg] = command.split('/')
  const editor = editing(game)
  editor.warning = undefined
  const id = Number(arg)
  const { network } = game.sim.transit
  v.dirty = true
  if (['run', 'line', 'stop'].includes(key) && v.tool !== 'transit') {
    editor.draft = undefined
    v.reset()
    v.tool = 'transit'
  }
  if (['line', 'stop', 'tab', 'run'].includes(key)) {
    editor.section = undefined
    editor.run = editor.endpoint = undefined
    game.sim.transit.watch()
  }
  const { draft } = editor
  if (draft && editDraft(draft, key, id)) return
  switch (key) {
    case 'passenger':
      selectPassenger(game, v, id)
      break
    case 'find-passenger': {
      const point = passengerPosition(game, v, game.sim.transit.frame())
      if (point) v.center(point)
      break
    }
    case 'section':
      editor.section = arg as Editor['section']
      editor.endpoint = undefined
      break
    case 'mode':
      editor.mode = arg === 'all' ? undefined : (arg as Mode)
      break
    case 'tab':
      editor.page = arg as Editor['page']
      editor.stop = editor.line = editor.draft = editor.placing = undefined
      break
    case 'stop':
      editor.stop = id
      editor.line = editor.placing = undefined
      editor.page = 'stops'
      v.center(network.stops.get(id)!)
      break
    case 'line':
      if (editor.mode) editor.mode = network.lines.get(id)!.mode
      editor.line = id
      editor.stop = editor.placing = undefined
      editor.page = 'lines'
      break
    case 'run':
      if (editor.mode) {
        const run = game.sim.transit.frame().runs.find((r) => r.id === id)
        editor.mode = run && network.lines.get(run.line)?.mode
      }
      editor.run = id
      editor.line = editor.stop = editor.placing = editor.draft = undefined
      editor.page = 'lines'
      break
    case 'period':
      editor.period = arg === 'now' || arg === 'all' ? arg : (id as Period)
      break
    case 'window':
      editor.window = arg === 'live' ? undefined : (id as BoardingWindow)
      editor.endpoint = undefined
      break
    case 'group':
      if (editor.group !== arg) editor.endpoint = undefined
      editor.group = arg as Group
      break
    case 'origin':
    case 'destination':
      editor.endpoint = editor.endpoint === id ? undefined : id
      break
    case 'locate':
      v.center(network.stops.get(id)!)
      break
    case 'place':
      editor.placing = arg as Editor['placing']
      break
    case 'new':
      editor.draft = { mode: arg as Mode, stops: [], at: 0, next: -1, guides: [], loop: false }
      break
    case 'auto-angle':
      setHeading(game, editor, undefined)
      break
    case 'relax':
      if (draft) editor.warning = easeCurve(draft)
      break
    case 'repair':
    case 'edit': {
      if (key === 'repair' && draft) {
        showSection(v, draft, id)
        break
      }
      const line = network.lines.get(key === 'repair' ? editor.line! : id)!
      const stops = line.stops.map((k) => network.stops.get(k)!)
      const guides = stops.map((_, i) => line.guides?.[i]?.slice() ?? [])
      editor.draft = {
        mode: line.mode,
        existing: line.id,
        stops,
        at: stops.length,
        next: -1,
        guides,
        loop: !!line.loop,
      }
      if (key === 'repair') showSection(v, editor.draft, id)
      break
    }
    case 'save':
      if (draft) saveLine(game, editor, draft)
      break
    case 'cancel':
      editor.placing = editor.draft = undefined
      break
    case 'delete':
      game.edit((city) => {
        const plan = city.transit!
        if (editor.line) plan.lines = plan.lines.filter((l) => l.id !== editor.line)
        if (editor.stop && !plan.lines.some((l) => l.stops.includes(editor.stop!)))
          plan.stops = plan.stops.filter((s) => s.id !== editor.stop)
      })
      editor.stop = editor.line = undefined
      break
  }
}

export function transitChange(game: Game, v: View, key: string, value: string | number | boolean) {
  if (key === 'tx/muted') v.muteRoads = Boolean(value)
  else changeProperty(game, editing(game), key, value)
  v.dirty = true
}
