import { growthBalance } from '../city/development.ts'
import type { City, Point, Road } from '../core/model.ts'
import { openPlan, type Archive } from './book.ts'

import { combined, type Extent } from './extent.ts'
function points(path: Point[], box: Extent) {
  return path
    .map(
      ({ x, y }) =>
        Math.round((((x - box.x) * 1200) / box.width) * 10) / 10 +
        ',' +
        Math.round((((y - box.y) * 600) / box.height) * 10) / 10,
    )
    .join(' ')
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
    const w = widths[kind]
    if (!layers.has(w)) layers.set(w, [])
    layers.get(w)!.push(path)
  }
  return [...layers]
    .map(([width, list]) => `<path stroke-width="${width}" d="${list.join('')}"/>`)
    .join('')
}

export function mapFrame(city: City, box: Extent, current?: City) {
  const lots = new Map<string, string[]>()
  for (const zone of city.zones) {
    const color =
      zone.use === 'housing' ? '#659c84' : zone.use === 'industry' ? '#b4883d' : '#6b89ad'
    const opacity = Math.min(
      1,
      0.15 + Math.round((7 * zone.occupied) / Math.max(1, zone.capacity)) / 10,
    )
    const style = `fill="${color}" fill-opacity="${opacity}"`
    if (!lots.has(style)) lots.set(style, [])
    lots.get(style)!.push('M' + points(zone.polygon, box) + 'Z')
  }
  const blocks = [...lots]
    .map(([style, paths]) => `<path ${style} fill-rule="nonzero" d="${paths.join('')}"/>`)
    .join('')
  const streets = roads(city, box)
  const today = current ? roads(current, box) : undefined
  const changes = today
    ? `<g stroke="#b13e18" stroke-dasharray="5 3">${drawRoads(streets, today)}</g><g stroke="#0079b5">${drawRoads(today, streets)}</g>`
    : ''
  const stations = city.transit?.stops ?? []
  const stationsById = new Map(stations.map((s) => [s.id, s]))
  const rail =
    city.transit?.lines
      .filter((l) => l.mode !== 'bus')
      .map((l) => {
        const stops = l.loop ? [...l.stops, l.stops[0]] : l.stops
        const path = stops.flatMap((id, i) => {
          const s = stationsById.get(id)
          return s ? [s, ...(l.guides?.[i] ?? [])] : []
        })
        return `<polyline stroke="#853571" stroke-width="2.8" points="${points(path, box)}"/>`
      })
      .join('') ?? ''
  const stops = stations
    .map((s) => {
      const [x, y] = points([s], box).split(',')
      return `<circle cx="${x}" cy="${y}" r="2.6" stroke="#853571" fill="#fff"/>`
    })
    .join('')
  return `${blocks}<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${today ? '#94989c' : '#303a40'}">${drawRoads(streets)}</g>${rail}${stops}${changes}</g>`
}

export async function animatedMap(frames: Archive) {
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
      `<g visibility="${values[0]}"><animate attributeName="visibility" calcMode="discrete" values="${values.join(';')}" dur="${n * 0.9}s" repeatCount="indefinite"/>${mapFrame(city, box)}<text x="18" y="628" font-family="sans-serif" font-size="18" fill="#26323a">${text}</text></g>`,
    )
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="644" viewBox="0 0 1200 644"><rect width="1200" height="644" fill="#fafaf8"/>${layers.join('')}</svg>`
}
