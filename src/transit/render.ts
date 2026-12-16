import { mapMode, modeStops, stopQueues } from './filter.ts'
import type { Game } from '../city/game.ts'
import type { Car } from '../core/driving.ts'
import type { Point } from '../core/model.ts'
import { bounds } from '../core/space.ts'
import type { Bounds } from '../core/space.ts'
import type { View } from '../ui/view.ts'
import type { Draft } from './draft.ts'
import { addPoint } from './draft.ts'
import { editing, snapStop } from './editor.ts'
import type { Line, Mode, RunFrame, Stop } from './model.ts'
import { stationRange } from './access.ts'
import { radius } from './network.ts'
import { alignment, platform, railProblem, stopAngle, trackAxis, trainCars } from './rail.ts'
import { drawIntent, drawJourney } from './overlay.ts'
import { walkerPoint } from './walking.ts'
import { passengerPosition } from './position.ts'

import { stationLabels, type StationLabel, type LabelBox } from './labels.ts'
import { serviceIntent } from './connections.ts'
import { colour } from './colour.ts'

const buses = new WeakMap<Game, Map<number, Car>>()
export function busCars(game: Game, runs: RunFrame[]) {
  const { cars, transit } = game.sim
  let current = buses.get(game)
  if (!current) buses.set(game, (current = new Map()))
  for (const [id, car] of current) if (cars.get(car.id) !== car) current.delete(id)
  if (
    runs.some(
      (r) =>
        transit.network.lines.get(r.line)?.mode === 'bus' &&
        r.status === 'moving' &&
        !current.has(r.id),
    )
  )
    for (const car of cars.values()) if (car.busRun) current.set(car.busRun, car)
  return current
}

type Pose = { point: Point; angle: number }
export function busPose(
  game: Game,
  v: View,
  run: RunFrame,
  line: Line,
  car: Car | undefined,
  fraction: number,
): Pose {
  if (car && run.status !== 'boarding') {
    const { x, y, a } = v.pose(game, car, fraction)
    return { point: { x, y }, angle: a }
  }
  const { graph, transit } = game.sim
  const pattern = transit.network.patterns.get(line.id * run.direction)!
  const point = transit.network.stops.get(pattern.stops[run.index])!
  const outgoing = graph.edges.get(pattern.paths[run.index][0])!
  return { point, angle: outgoing.start }
}

function vehicle(
  ctx: CanvasRenderingContext2D,
  mode: Mode,
  tint: string,
  zoom: number,
  load: number,
  show: boolean,
  size: number,
  head: boolean,
) {
  const bus = mode === 'bus'
  const length = Math.max(bus ? 10 : 2, size * zoom)
  const height = Math.max(show ? 5 : 4, zoom * 3)
  if (!bus) ctx.translate(0, Math.max(0, 2 - 2.4 * zoom))
  ctx.beginPath()
  ctx.roundRect(-length / 2, -height / 2, length, height, head ? [0.5, 3, 3, 0.5] : 0.5)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = zoom > 0.4 ? 1.5 : 0.6
  ctx.stroke()
  ctx.fillStyle = tint
  ctx.fill()
  ctx.fillStyle = '#fff'
  if (head && length >= 6) ctx.fillRect(length / 2 - 3, -1.5, 1, 3)
  if (length > 28) {
    for (let i = 0; i < 4; i++)
      for (const y of [-0.36, 0.2])
        ctx.fillRect(-length * 0.43 + i * length * 0.22, y * height, length * 0.13, height * 0.16)
  }
  if (show && length >= 8) {
    const x = -length / 2 + 1.5
    const w = length - (head ? 5.5 : 3)
    const h = Math.max(2, height * 0.23)
    ctx.fillStyle = '#172430bd'
    ctx.fillRect(x, -h / 2, w, h)
    ctx.fillStyle = load >= 0.9 ? '#ffbe65' : '#fff'
    if (load > 0) ctx.fillRect(x, -h / 2, Math.max(1, w * Math.min(1, load)), h)
  }
}

function building(
  ctx: CanvasRenderingContext2D,
  s: Stop,
  z: number,
  tint: string,
  angle = s.angle ?? 0,
) {
  const { length, width } = platform(s)
  ctx.save()
  ctx.rotate((angle * Math.PI) / 180)
  ctx.scale(z, z)
  ctx.fillStyle = '#f2f5f4'
  ctx.strokeStyle = tint
  ctx.lineWidth = 1 / z
  ctx.fillRect(-length / 2, -width / 2, length, width)
  ctx.strokeRect(-length / 2, -width / 2, length, width)
  ctx.fillStyle = '#bdc9cd'
  for (const sign of [-1, 1]) {
    ctx.fillRect(4 - length / 2, sign * width * 0.34 - 1.6, length - 8, 3.2)
    ctx.fillStyle = '#778994'
    ctx.fillRect(-length / 2, sign * 2.4 - 0.85, length, 1.7)
    if (z > 2) {
      ctx.fillStyle = '#e7edeb'
      ctx.fillRect(-length / 2, sign * 2.4 - 0.575, length, 1.15)
    }
    ctx.fillStyle = '#bdc9cd'
  }
  if (z > 0.8) {
    ctx.fillStyle = tint
    for (const sign of [-1, 1])
      for (let i = -1; i <= 1; i++)
        ctx.fillRect((length * i) / 3 - 4, sign * width * 0.34 - 1.6, 8, 3.2)
  }
  ctx.restore()
}

function proposal(draft: Draft, snap?: ReturnType<typeof snapStop>) {
  const stops = draft.stops.slice(),
    guides = draft.guides.map((g) => g.slice())
  const edit = { ...draft, stops, guides }
  if (snap) {
    const { point, existing } = snap
    addPoint(edit, point, existing, () => ({
      x: point.x,
      y: point.y,
      id: draft.next,
      parking: 0,
      name: '',
    }))
  }
  return edit
}

const extents = new WeakMap<Point[], Bounds>()
const previews = new WeakMap<Draft, { key: string; tracks: Point[][] }>()
function preview(draft: Draft, edit: Draft) {
  const key =
    edit.stops
      .map((s, i) => [s.x, s.y, s.angle, ...edit.guides[i].flatMap((p) => [p.x, p.y])].join(','))
      .join('/') + edit.loop
  const previous = previews.get(draft)
  if (previous?.key === key) return previous.tracks
  const tracks = alignment(edit.stops, edit.mode, edit.guides, edit.loop)
  previews.set(draft, { key, tracks })
  return tracks
}

export function drawTransit(ctx: CanvasRenderingContext2D, game: Game, v: View, fraction = 0) {
  const active = v.tool === 'transit'
  if (!game.city.transit && !active) return
  if (!active && (v.layer !== 'network' || !v.vehicles)) return
  const { network } = game.sim.transit,
    frame = game.sim.transit.frame()
  const editor = editing(game),
    draft = active ? editor.draft : undefined
  const mode = active ? mapMode(editor) : undefined
  const visibleStops = modeStops(network, mode)
  const queues = stopQueues(network, frame, mode)
  const selectedRun = active && editor.run ? frame.runs.find((r) => r.id === editor.run) : undefined
  const passenger =
    active && frame.watched?.id === game.sim.transit.watching ? frame.watched?.rider : undefined
  const intent =
    selectedRun?.intent ??
    (active && editor.stop
      ? serviceIntent(game, frame, 'stop', editor.stop)
      : active && !draft && editor.line && editor.section === 'riders'
        ? serviceIntent(game, frame, 'line', editor.line)
        : undefined)
  const z = v.zoom
  const x = (p: Point) => (p.x - v.x) * z,
    y = (p: Point) => (p.y - v.y) * z
  const inside = (p: Point, margin = 64) =>
    Math.abs(x(p)) < v.width / 2 + margin && Math.abs(y(p)) < v.height / 2 + margin
  const visible = (track: Point[], margin = 4) => {
    let box = extents.get(track)
    if (!box) extents.set(track, (box = bounds(track)))
    const dx = v.width / (2 * z) + margin,
      dy = v.height / (2 * z) + margin
    return (
      box.left <= v.x + dx && box.right >= v.x - dx && box.top <= v.y + dy && box.bottom >= v.y - dy
    )
  }
  ctx.save()
  ctx.translate(v.x, v.y)
  ctx.scale(1 / z, 1 / z)
  ctx.lineJoin = ctx.lineCap = 'round'

  function path(points: Point[], tint: string, width: number, dash = false) {
    if (points.length < 2) return
    ctx.beginPath()
    ctx.moveTo(x(points[0]), y(points[0]))
    for (let i = 1; i < points.length; i++) ctx.lineTo(x(points[i]), y(points[i]))
    if (dash) ctx.setLineDash([5, 4])
    if (active) {
      ctx.strokeStyle = 'rgba(255,255,255,.9)'
      ctx.lineWidth = width + 2
      ctx.stroke()
    }
    ctx.strokeStyle = tint
    ctx.lineWidth = width
    ctx.stroke()
    if (dash) ctx.setLineDash([])
  }

  function circle(stop: Point, r: number, fill: string, stroke: string, width: number) {
    ctx.beginPath()
    ctx.arc(x(stop), y(stop), r, 0, 2 * Math.PI)
    ctx.fillStyle = fill
    ctx.strokeStyle = stroke
    ctx.lineWidth = width
    ctx.fill()
    ctx.stroke()
  }

  const chosen = active && editor.stop ? network.stops.get(editor.stop) : undefined
  if (chosen && editor.catchment) {
    const dist = stationRange(network, chosen)
    ctx.setLineDash([4, 3])
    circle(chosen, dist * z, 'rgba(10,85,110,.06)', '#46788c', 1)
    ctx.setLineDash([])
    for (const [id] of network.connections.get(chosen.id)!) {
      if (id !== chosen.id) path(network.transfers.get(chosen.id)!.get(id)!, '#2b454b', 1.4, true)
    }
  }

  for (const line of network.lines.values()) {
    if (mode && line.mode !== mode) continue
    if (!active && (line.mode === 'bus' || !line.enabled)) continue
    if (draft?.existing === line.id) continue
    const selected = active && (editor.line === line.id || selectedRun?.line === line.id)
    ctx.globalAlpha = active
      ? draft || passenger || ((editor.line || selectedRun) && !selected)
        ? 0.36
        : 1
      : 0.52
    const tint = network.issues.has(line.id) ? '#b14e26' : line.enabled ? colour(line) : '#828b90'
    const width = selected ? 4 : active ? 2.8 : 1.2
    if (line.mode === 'bus' && network.patterns.has(line.id)) {
      const painted = new Set<number>()
      for (const id of [line.id, -line.id]) {
        for (const route of network.patterns.get(id)!.paths)
          for (const edge of route) {
            if (painted.has(Math.abs(edge))) continue
            painted.add(Math.abs(edge))
            path(game.sim.graph.edges.get(edge)!.road.points, tint, width)
          }
      }
    } else if (network.patterns.has(line.id)) {
      if (z < 0.85) {
        for (const track of network.patterns.get(line.id)!.tracks)
          if (visible(track, 4 / z)) path(track, tint, width)
      } else {
        for (const id of [line.id, -line.id])
          for (const track of network.patterns.get(id)!.tracks) {
            if (!visible(track, 6)) continue
            const side = trackAxis(track).right
            path(side, tint, Math.max(width * 0.5, 1.7 * z))
            if (z > 2) {
              ctx.strokeStyle = '#e7edeb'
              ctx.lineWidth = 1.15 * z
              ctx.stroke()
            }
          }
      }
    } else {
      const stops = line.stops.map((id) => network.stops.get(id)!)
      if (line.mode === 'bus') path(line.loop ? [...stops, stops[0]] : stops, tint, width, true)
      else
        for (const track of alignment(stops, line.mode, line.guides, line.loop))
          path(track, tint, width, true)
    }
  }
  ctx.globalAlpha = 1

  let reserved: LabelBox[] | undefined
  if (intent || passenger) {
    ctx.save()
    ctx.scale(z, z)
    ctx.translate(-v.x, -v.y)
    if (intent) reserved = drawIntent(ctx, game, v, intent, editor.endpoint, editor.group)
    if (passenger) drawJourney(ctx, game, v, passenger, true)
    ctx.restore()
  }

  const drawing = active && (draft || editor.placing)
  const snap = drawing && v.pointer ? snapStop(game, v, v.pointer) : undefined
  if (snap && !snap.existing && (editor.placing === 'rail' || editor.placing === 'metro')) {
    ctx.save()
    ctx.translate(x(snap.point), y(snap.point))
    building(
      ctx,
      { ...snap.point, platform: editor.placing, name: '', id: 0, parking: 0 },
      z,
      '#14577e',
    )
    ctx.restore()
  }
  const headings = new Map<Stop, number>()
  if (draft) {
    const tint = colour(
      draft.existing ? network.lines.get(draft.existing)! : { id: 0, mode: draft.mode },
    )
    const edit = proposal(draft, snap)
    if (draft.mode === 'bus') {
      path(edit.loop ? [...edit.stops, edit.stops[0]] : edit.stops, tint, 2.5, true)
    } else {
      const tracks = preview(draft, edit)
      for (const [i, track] of tracks.entries()) {
        const a = track[0],
          b = track[1],
          c = track.at(-2)!,
          d = track.at(-1)!
        headings.set(edit.stops[i], (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI)
        headings.set(
          edit.stops[(i + 1) % edit.stops.length],
          (Math.atan2(d.y - c.y, d.x - c.x) * 180) / Math.PI,
        )
        const tight = railProblem(
          draft.mode,
          edit.stops[i],
          edit.stops[(i + 1) % edit.stops.length],
          track,
        )
        path(track, tight ? '#b86223' : tint, i === draft.guide ? 3.5 : 2.5, true)
      }
      for (const [i, points] of draft.guides.entries())
        for (const p of points) {
          const size = i === draft.guide ? 4 : 3
          ctx.fillStyle = 'white'
          ctx.strokeStyle = tint
          ctx.lineWidth = 1.5
          ctx.fillRect(x(p) - size, y(p) - size, 2 * size, 2 * size)
          ctx.strokeRect(x(p) - size, y(p) - size, 2 * size, 2 * size)
        }
    }
    if (snap && draft.guide === undefined && editor.catchment) {
      ctx.setLineDash([3, 4])
      circle(snap.point, z * radius(draft.mode), 'rgba(55,85,114,.05)', tint, 1)
      ctx.setLineDash([])
    }
  }

  const labels: StationLabel[] = []
  const focus = active ? (selectedRun?.line ?? editor.line) : undefined
  const station = (stop: Stop, draftIndex?: number) => {
    if (!inside(stop, stop.platform ? 64 + (platform(stop).length * z) / 2 : 64)) return
    if (visibleStops && !visibleStops.has(stop.id)) return
    const served = network.serves.get(stop.id) ?? []
    const lines = mode ? served.filter((p) => p.line.mode === mode) : served
    if (!active && !stop.platform && !lines.some((p) => p.line.mode !== 'bus')) return
    const hub = lines.some((p) => p.line.id !== lines[0].line.id)
    const selected = chosen === stop || snap?.existing === stop
    const focused = !focus || lines.some((p) => p.line.id === focus)
    const compact = z < 0.065 && network.stops.size > 30
    const r = active ? (hub ? (compact ? 4.5 : 6) : compact ? 2.7 : 4) : 2.1
    if (active && !focused && !selected) ctx.globalAlpha = 0.48
    const tint = lines.length ? colour(lines[0].line) : '#41494f'
    if (stop.platform && z > 0.24) {
      ctx.save()
      ctx.translate(x(stop), y(stop))
      building(ctx, stop, z, tint, headings.get(stop) ?? stopAngle(stop, served))
      ctx.restore()
      if (stop.entrance) {
        path([stop, stop.entrance], tint, 1.5, true)
        circle(stop.entrance, 3, tint, '#fff', 1)
      }
    }
    if (selected) circle(stop, r + 4, '#ffffffb0', '#164968', 1.5)
    circle(stop, r, 'white', hub ? '#162832' : tint, active ? 2 : 1.2)
    if (hub) circle(stop, 1.8, '#162832', '#162832', 0.5)
    ctx.globalAlpha = 1
    if (!active) return
    const queue = queues[stop.id] ?? 0
    const prefix = draftIndex !== undefined ? draftIndex + 1 + ' · ' : ''
    const name = stop.name.length > 23 ? stop.name.slice(0, 22) + '…' : stop.name
    const text = prefix + name + (stop.parking ? '  P' : '') + (queue ? '  [' + queue + ']' : '')
    const terminal = lines.some((p) => !p.line.loop && p.stops[0] === stop.id)
    const priority =
      selected || draftIndex !== undefined
        ? 4
        : !focused || draft
          ? -1
          : hub
            ? 3
            : terminal
              ? 2
              : queue >= 100
                ? 1
                : 0
    labels.push({ x: x(stop), y: y(stop), text, priority, queue })
  }
  for (const stop of network.stops.values()) if (!draft?.stops.includes(stop)) station(stop)
  if (draft) draft.stops.forEach(station)
  if (active) stationLabels(ctx, v, labels, reserved)
  if (snap && !snap.existing)
    circle(snap.point, draft?.guide === undefined ? 5 : 3, '#fff', '#164968', 2)
  if (v.vehicles) {
    const cars = active && (!mode || mode === 'bus') ? busCars(game, frame.runs) : undefined
    for (const run of frame.runs) {
      const line = network.lines.get(run.line)
      if (mode && line?.mode !== mode) continue
      if (focus && run.line !== focus) continue
      if (!line || draft?.existing === line.id || (!active && line.mode === 'bus')) continue
      const pattern = network.patterns.get(line.id * run.direction)
      if (!pattern || (line.mode !== 'bus' && !visible(pattern.tracks[run.index], 85 + 10 / z)))
        continue
      const train =
        line.mode === 'bus'
          ? [{ ...busPose(game, v, run, line, cars?.get(run.id), fraction), length: 11 }]
          : trainCars(pattern, run, game.sim.time + fraction)
      const middle = train[Math.floor(train.length / 2)]
      if (selectedRun === run)
        circle(middle.point, Math.max(12, z * 7), '#2181b426', '#14749a', 1.5)
      if (z < 0.085 && train.length > 1) {
        ctx.save()
        ctx.translate(x(middle.point), y(middle.point))
        ctx.rotate(middle.angle)
        vehicle(ctx, line.mode, colour(line), z, run.load / line.capacity, active, 11 / z, true)
        ctx.restore()
        continue
      }
      if (z > 1 && train.length > 1) {
        ctx.beginPath()
        ctx.moveTo(x(train[0].point), y(train[0].point))
        for (let i = 1; i < train.length; i++) ctx.lineTo(x(train[i].point), y(train[i].point))
        ctx.lineWidth = z * 0.7
        ctx.strokeStyle = '#475258'
        ctx.stroke()
      }
      for (const car of train) {
        if (!inside(car.point, 64 + (car.length * z) / 2)) continue
        ctx.save()
        ctx.translate(x(car.point), y(car.point))
        ctx.rotate(car.angle)
        vehicle(
          ctx,
          line.mode,
          colour(line),
          z,
          run.load / line.capacity,
          active,
          car.length,
          car === train[0],
        )
        ctx.restore()
      }
    }
    if (z >= 0.2)
      for (let i = 0; i < frame.walkerIds.length; i++) {
        const point = walkerPoint(frame, i, game.sim.time + fraction)
        if (inside(point)) circle(point, Math.min(2.5, 1.15 + z * 0.8), '#0e7466', '#fff', 0.8)
      }
    if (passenger) {
      const point = passengerPosition(game, v, frame)
      if (point) {
        circle(point, 9, '#0e74661a', '#006458', 1.5)
        circle(point, 4.5, '#006458', 'white', 1.5)
      }
    }
  }
  ctx.restore()
}
