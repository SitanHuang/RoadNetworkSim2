import { growthBalance } from '../city/development.ts'
import type { City, Point, Road } from '../core/model.ts'
import { grid } from '../terrain/grid.ts'
import { shoreline } from '../terrain/render.ts'
import { openPlan, type Archive } from './book.ts'
import { occupancyChanges } from './changes.ts'
import { combined, type Extent } from './extent.ts'

export const colors = {
  light: {
    surface: '#fafaf8',
    water: '#c6dce7',
    coast: '#8fb6c9',
    muted: '#a8adae',
    road: '#323b3f',
    rail: '#863573',
    housing: '#56947e',
    industry: '#b4883d',
    other: '#6281a9',
    old: '#c04717',
    new: '#0669ba',
    gain: '#248767',
    loss: '#ba5274',
  },
  dark: {
    surface: '#191f23',
    water: '#293f51',
    coast: '#365a73',
    muted: '#596269',
    road: '#ced6d8',
    rail: '#f5aad4',
    housing: '#589781',
    industry: '#d8a453',
    other: '#7498cc',
    old: '#fe995a',
    new: '#72c7ff',
    gain: '#54c5a0',
    loss: '#de7190',
  },
}
type Palette = typeof colors.light
function position(x: number, y: number, box: Extent) {
  return (
    Math.round(((x - box.x) * 1200000) / box.width) / 1000 +
    ',' +
    Math.round(((y - box.y) * 600000) / box.height) / 1000
  )
}

function points(path: Point[], box: Extent) {
  return path.map(({ x, y }) => position(x, y, box)).join(' ')
}

function water(city: City, box: Extent, c: Palette) {
  const terrain = city.terrain
  if (!terrain) return ''
  const { x, y, cell, cols, rows } = terrain
  const path: string[] = []
  const add = (prefix: string, u: number, v: number) =>
    path.push(prefix + position(x + u * cell, y + v * cell, box))
  shoreline(
    {
      moveTo: (u, v) => add('M', u, v),
      lineTo: (u, v) => add('L', u, v),
      closePath: () => path.push('Z'),
    },
    grid(terrain).water,
    cols,
    rows,
  )
  return `<path data-water="" fill="${c.water}" fill-rule="evenodd" stroke="${c.coast}" stroke-width=".65" vector-effect="non-scaling-stroke" d="${path.join('')}"/>`
}

function roads(city: City, box: Extent) {
  return new Map(
    city.roads.map((r) => [
      r.id,
      { path: 'M' + points(r.points, box), kind: r.kind, lanes: r.lanes },
    ]),
  )
}

function drawRoads(streets: ReturnType<typeof roads>, reference?: ReturnType<typeof roads>) {
  const widths: Record<Road['kind'], number> = { street: 1, avenue: 1.8, ramp: 1.2, highway: 3 }
  const layers = new Map<number, string[]>()
  for (const [id, { path, kind, lanes }] of streets) {
    const match = reference?.get(id)
    if (match && match.kind === kind && match.path === path && match.lanes === lanes) continue
    const w = widths[kind] + (reference ? 1.3 : 0)
    if (!layers.has(w)) layers.set(w, [])
    layers.get(w)!.push(path)
  }
  return [...layers]
    .map(
      ([width, list]) =>
        `<path vector-effect="non-scaling-stroke" stroke-width="${width}" d="${list.join('')}"/>`,
    )
    .join('')
}

function blocks(city: City, box: Extent, c: Palette, latest?: City) {
  const layers = new Map<string, string[]>()
  function add(color: string, intensity: number, polygon: Point[]) {
    const opacity = 0.14 + Math.min(8, Math.round(8 * intensity)) / 10
    const style = `fill="${color}" fill-opacity="${opacity}"`
    if (!layers.has(style)) layers.set(style, [])
    layers.get(style)!.push('M' + points(polygon, box) + 'Z')
  }
  if (latest) {
    for (const { zone, delta } of occupancyChanges(city, latest)) {
      const color = Math.abs(delta) < 0.5 ? c.muted : delta > 0 ? c.gain : c.loss
      add(color, Math.abs(delta) / Math.max(1, 0.4 * zone.capacity), zone.polygon)
    }
  } else {
    for (const z of city.zones) {
      const color = z.use === 'housing' ? c.housing : z.use === 'industry' ? c.industry : c.other
      add(color, z.occupied / Math.max(1, z.capacity), z.polygon)
    }
  }
  return [...layers].map(([style, paths]) => `<path ${style} d="${paths.join('')}"/>`).join('')
}

// Compare a line one section at a time so extending the terminus leaves
// the existing trunk and the interchange stops unchanged.
function routes(city: City, box: Extent, focus?: number[]) {
  const all = new Map(city.transit?.stops.map((s) => [s.id, s]))
  const rail = new Map<string, string>()
  const stations = new Map<number, string>()
  for (const line of city.transit?.lines ?? []) {
    if (!line.enabled || line.mode === 'bus' || (focus && !focus.includes(line.id))) continue
    const ids = line.loop ? [...line.stops, line.stops[0]] : line.stops
    for (let i = 0; i < ids.length - 1; i++) {
      const a = all.get(ids[i]),
        b = all.get(ids[i + 1])
      if (!a || !b) continue
      for (const stop of [a, b]) stations.set(stop.id, position(stop.x, stop.y, box))
      const path = [a, ...(line.guides?.[i] ?? []), b]
      if (a.id > b.id) path.reverse()
      const section = points(path, box)
      rail.set(line.id + ' ' + section, section)
    }
  }
  return { rail, stations }
}

function drawRoutes(
  network: ReturnType<typeof routes>,
  color: string,
  base: string,
  change?: 'old' | 'new',
  reference?: ReturnType<typeof routes>,
) {
  const lines: string[] = []
  for (const [id, section] of network.rail) {
    if (reference?.rail.has(id)) continue
    lines.push('M' + section)
  }
  const stops: string[] = []
  for (const [id, p] of network.stations) {
    if (reference?.stations.get(id) === p) continue
    stops.push('M' + p + 'h0')
  }
  const stroke = (width: number, ink: string, d: string, style = '') =>
    `<path vector-effect="non-scaling-stroke" stroke="${ink}" stroke-width="${width}" ${style} d="${d}"/>`
  const path = lines.join('')
  const dots = stops.join('')
  const marker = change ? `data-change="${change}-rail"` : ''
  const dashed = change === 'old' ? 'stroke-dasharray="7 7"' : ''
  return lines.length || stops.length
    ? `<g ${marker}>${lines.length ? stroke(5, base, path, dashed) + stroke(3, color, path, dashed) : ''}${stops.length ? stroke(7, color, dots) + stroke(4, base, dots) : ''}</g>`
    : ''
}

export function mapFrame(
  city: City,
  box: Extent,
  current?: City,
  c: Palette = colors.light,
  focus?: number[],
  showTransit = true,
) {
  const streets = roads(city, box)
  const rail = showTransit ? routes(city, box) : undefined
  let changes = ''
  if (current) {
    const latest = roads(current, box)
    changes = `<g stroke="${c.new}">${drawRoads(latest, streets)}</g><g stroke="${c.old}" stroke-dasharray="4 6">${drawRoads(streets, latest)}</g>`
    if (rail) {
      const now = routes(current, box)
      changes +=
        drawRoutes(now, c.new, c.surface, 'new', rail) +
        drawRoutes(rail, c.old, c.surface, 'old', now)
    }
  }
  const lines = rail ? drawRoutes(rail, current || focus ? c.muted : c.rail, c.surface) : ''
  const spotlight = rail && focus ? drawRoutes(routes(city, box, focus), c.rail, c.surface) : ''
  return (
    water(city, box, c) +
    blocks(city, box, c, current) +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${current ? c.muted : c.road}">${drawRoads(streets)}</g>${lines}${spotlight}${changes}</g>`
  )
}
export async function animatedMap(frames: Archive, showTransit = true) {
  const box = combined(frames.map((f) => f.extent))
  const n = frames.length
  const layers: string[] = []
  for (const [i, frame] of frames.entries()) {
    const { city } = await openPlan(frame)
    const { time } = frames[i]
    const { residents, jobs } = growthBalance(city)
    const label = city.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    const date = new Date(time * 1000).toISOString().slice(11, 16)
    const text = `${label} · Day ${Math.floor(time / 86400) + 1} · ${date} · ${Math.round(residents)} residents · ${Math.round(jobs)} jobs`
    const values = Array.from({ length: n }, (_, j) => (i === j ? 'visible' : 'hidden'))
    layers.push(
      `<g visibility="${values[0]}"><animate attributeName="visibility" calcMode="discrete" values="${values.join(';')}" dur="${n * 0.9}s" repeatCount="indefinite"/><svg width="1200" height="600" overflow="hidden">${mapFrame(city, box, undefined, colors.light, frame.opened, showTransit)}</svg><text x="18" y="628" font-family="sans-serif" font-size="18" fill="#26323a">${text}</text></g>`,
    )
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="644" viewBox="0 0 1200 644"><rect width="1200" height="644" fill="#fafaf8"/>${layers.join('')}</svg>`
}
