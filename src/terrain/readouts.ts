import type { Point } from '../core/model.ts'
import { length } from '../core/geometry.ts'
import { slice } from '../core/network.ts'
import { metres, row } from '../ui/html.ts'
import type { RoadProfile, TerrainData } from './model.ts'
import { location, profile, sample } from './model.ts'
import { waterSpans } from './crossing.ts'

export function terrainReadout(map: TerrainData | undefined, p: Point) {
  const value = sample(map, p)
  if (!value) return ''
  const geo = location(map, p)
  const coordinates = geo ? ' · ' + geo.lat.toFixed(5) + ', ' + geo.lon.toFixed(5) : ''
  return value.elevation.toFixed(1) + ' m' + (value.water ? ' · Water' : '') + coordinates
}

export function roadReadout(
  map: TerrainData | undefined,
  path: Point[],
  bridge = false,
  tunnel = false,
) {
  if (!map || path.length < 2) return ''
  const spans = bridge || tunnel ? [] : waterSpans(map, path)
  if (!spans.length) {
    const road = profile(map, path, bridge || tunnel)
    return road
      ? 'Max ' +
          (road.maxGrade * 100).toFixed(1) +
          '%' +
          (tunnel ? ' · Tunnel' : bridge ? ' · Bridge' : '')
      : ''
  }
  let grade = 0,
    deck = 0,
    start = 0
  function inspect(a: number, b: number, elevated: boolean) {
    if (b > a) grade = Math.max(grade, profile(map, slice(path, a, b), elevated)?.maxGrade ?? 0)
  }
  for (const { from, to } of spans) {
    inspect(start, from, false)
    inspect(from, to, true)
    deck += to - from
    start = to
  }
  inspect(start, length(path), false)
  return 'Max ' + (grade * 100).toFixed(1) + '% · Bridge ' + metres(deck)
}

export function profileChart(road?: RoadProfile) {
  if (!road) return ''
  const { heights, wet } = road
  let high = -Infinity,
    low = Infinity
  for (const h of heights) {
    high = Math.max(high, h)
    low = Math.min(low, h)
  }
  const mid = Math.round((high + low) / 2)
  const interval = Math.max(1, Math.ceil(high - mid), Math.ceil(mid - low))
  const y = (h: number) => 36 - (28 * (h - mid)) / interval
  const x = (i: number) => 42 + (244 * i) / wet.length
  let path = '',
    water = ''
  const stride = Math.max(1, Math.ceil(wet.length / 488))
  function segment(i: number) {
    return x(i).toFixed(2) + ' ' + y(heights[i]).toFixed(2)
  }
  for (let i = 0; i < wet.length; i += stride) path += (i ? 'L' : 'M') + segment(i)
  path += 'L' + segment(wet.length)
  for (let i = 0; i < wet.length;) {
    if (!wet[i]) {
      i++
      continue
    }
    const start = i
    while (wet[i]) i++
    water +=
      '<rect x="' +
      x(start) +
      '" width="' +
      Math.max(1, x(i) - x(start)) +
      '" y="8" height="56" fill="#c1dce7"/>'
  }
  const ticks = [mid + interval, mid, mid - interval]
    .map((h) => '<text x="38" y="' + (y(h) + 3) + '" text-anchor="end">' + h + '</text>')
    .join('')
  return `<section>
    <div class="row"><h3>Elevation (m)</h3><span>Max grade ${(100 * road.maxGrade).toFixed(1)}%</span></div>
    <svg width="100%" viewBox="0 0 290 84" font-family="var(--mono)" font-size="10" fill="#3c4448" role="img" aria-label="Road elevation from start to end in metres">
      ${water}${ticks}
      <path d="M42 8H286M42 36H286M42 64H286M103 8V64M164 8V64M225 8V64" stroke="#d6dcde"/>
      <path d="M42 8V64H286V8" stroke="#87949a" fill="none"/>
      <path d="${path}" stroke="#284d60" stroke-width="1.6" fill="none"/>
      <text x="42" y="78">0</text><text x="164" y="78" text-anchor="middle">${metres(road.length / 2)}</text>
      <text x="286" y="78" text-anchor="end">${metres(road.length)}</text>
    </svg>
    ${row('Ascent / descent', road.climb.toFixed(1) + ' / ' + road.descent.toFixed(1) + ' m')}
    ${road.water ? row('Water crossing', metres(road.water)) : ''}
  </section>`
}
