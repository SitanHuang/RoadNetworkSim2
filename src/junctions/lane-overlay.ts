import { distance } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import type { Edge, Graph } from '../core/routes.ts'
import { lanePose, uTurnArc } from '../ui/trajectory.ts'
import type { View } from '../ui/view.ts'
import { approaches } from './diagram.ts'

type Pose = ReturnType<typeof lanePose>

type Marker = Pose & {
  edge: Edge
  incoming: boolean
  lane: number
  label: string
  action: string
}

// At shallow forks the first metres of two roads can overlap. Place the
// second row farther along its branch so each handle can be selected.
export function laneMarkers(graph: Graph, v: View) {
  const from = graph.edges.get(v.approach!)!
  const id = from.to.id
  const z = v.zoom
  const markers: Marker[] = []
  const add = (edge: Edge, incoming: boolean, letter: string) => {
    const returning = edge.id === -from.id
    if (returning && !from.connections.get(edge.id)?.[0]) return
    const before = incoming ? edge.setback : graph.edges.get(-edge.id)?.setback
    const limit = edge.length * 0.7
    const start = Math.min(limit, Math.max((before ?? from.setback) + 6, Math.min(130 / z, 34)))
    const lane = (i: number, d: number) =>
      lanePose(graph, edge, incoming ? edge.length - d : d, i, z, v.lanesVisible)
    const row = (d: number) =>
      Array.from({ length: returning ? 1 : edge.road.lanes }, (_, i) => ({
        ...lane(i, d),
        edge,
        incoming,
        lane: i,
        label: letter + (i + 1),
        action: returning ? '' : incoming ? 'lane-in:' + i : 'lane-out:' + edge.id + ':' + i,
      }))
    let dots = row(start)
    for (let d = start + 26 / z; d < Math.min(limit, start + 100 / z); d += 26 / z) {
      if (!dots.some((p) => markers.some((q) => distance(p, q) * z < 24))) break
      dots = row(d)
    }
    markers.push(...dots)
  }
  add(from, true, '')
  const arms = approaches(graph.incoming.get(id)!, graph.outgoing.get(id)!)
  for (const arm of arms)
    if (arm.exit && from.connections.has(arm.exit.id)) add(arm.exit, false, arm.key)
  return markers
}

export function laneMarkerAt(graph: Graph, v: View, point: Point) {
  let best = 13 / v.zoom
  let nearest: Marker | undefined
  for (const m of laneMarkers(graph, v)) {
    if (!m.action) continue
    const gap = distance(m, point)
    if (gap < best) {
      best = gap
      nearest = m
    }
  }
  return nearest
}

function bend(ctx: CanvasRenderingContext2D, a: Pose, b: Pose) {
  const length = distance(a, b) * 0.38
  ctx.bezierCurveTo(
    a.x + Math.cos(a.a) * length,
    a.y + Math.sin(a.a) * length,
    b.x - Math.cos(b.a) * length,
    b.y - Math.sin(b.a) * length,
    b.x,
    b.y,
  )
}

function connector(
  ctx: CanvasRenderingContext2D,
  a: Marker,
  b: Marker,
  graph: Graph,
  v: View,
  active: boolean,
) {
  const z = v.zoom
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  if (a.edge.id === -b.edge.id) {
    const { start, end, center, radius } = uTurnArc(graph, a.edge, b.edge, z, v.lanesVisible)
    bend(ctx, a, start)
    ctx.arc(center.x, center.y, radius, start.a + Math.PI / 2, start.a - Math.PI / 2, true)
    bend(ctx, end, b)
  } else bend(ctx, a, b)
  ctx.strokeStyle = '#17272cc0'
  ctx.lineWidth = (active ? 5 : 3) / z
  ctx.stroke()
  ctx.strokeStyle = active ? '#37e8cf' : '#bdd0da'
  ctx.lineWidth = (active ? 3 : 1.5) / z
  ctx.stroke()
}

function handle(ctx: CanvasRenderingContext2D, m: Marker, z: number, on: boolean) {
  ctx.save()
  ctx.translate(m.x, m.y)
  ctx.scale(1 / z, 1 / z)
  ctx.beginPath()
  if (m.incoming) ctx.arc(0, 0, 10, 0, Math.PI * 2)
  else if (m.action) ctx.rect(-10, -10, 20, 20)
  else {
    ctx.moveTo(0, -13)
    ctx.lineTo(13, 0)
    ctx.lineTo(0, 13)
    ctx.lineTo(-13, 0)
    ctx.closePath()
  }
  ctx.fillStyle = on ? '#37e8cf' : '#f6f9fa'
  ctx.fill()
  ctx.strokeStyle = '#17272c'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = '#13272c'
  ctx.font = 'bold ' + (m.incoming ? 12 : 11) + 'px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(m.label, 0, 0.5)
  ctx.restore()
}

export function drawLaneOverlay(ctx: CanvasRenderingContext2D, graph: Graph, v: View) {
  const markers = laneMarkers(graph, v)
  const draft = v.laneEdit!
  const from = graph.edges.get(v.approach!)!
  const inputs = markers.filter((p) => p.incoming)
  const outputs = markers.filter((p) => !p.incoming)
  const masks = new Map<number, number[]>()
  for (const m of outputs)
    if (!masks.has(m.edge.id)) masks.set(m.edge.id, draft.masks(from, m.edge))
  const linked = (index: number, m: Marker) => (masks.get(m.edge.id)![index] & (1 << m.lane)) !== 0
  const z = v.zoom
  for (const active of [false, true]) {
    for (const source of inputs) {
      if ((source.lane === draft.lane) !== active) continue
      for (const target of outputs)
        if (linked(source.lane, target)) connector(ctx, source, target, graph, v, active)
    }
  }
  for (const m of markers)
    handle(ctx, m, z, m.incoming ? m.lane === draft.lane : linked(draft.lane, m))
}
