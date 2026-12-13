import { distance, length, mix } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import { sample } from './grid.ts'
import type { TerrainData } from './grid.ts'

export interface RoadProfile {
  rise: number
  climb: number
  descent: number
  maxGrade: number
  water: number
  length: number
  heights: Float32Array
  grades: Float32Array
  wet: Uint8Array
}

// Heights and midpoint water samples are requested in increasing distance
// order, so only one pass through the road vertices is needed.
function alongRoad(map: TerrainData, points: Point[]) {
  let segment = 1,
    start = 0,
    span = distance(points[0], points[1])
  return (d: number) => {
    while (d > start + span && segment < points.length - 1) {
      start += span
      segment++
      span = distance(points[segment - 1], points[segment])
    }
    const a = points[segment - 1],
      b = points[segment],
      t = span ? (d - start) / span : 0
    return sample(map, mix(a, b, t))
  }
}

export function profile(
  map: TerrainData | undefined,
  points: Point[],
  gradeSeparated = false,
): RoadProfile | undefined {
  if (!map) return
  const total = length(points)
  if (!total) return
  const spacing = Math.max(1, Math.min(20, map.cell / 2))
  const n = Math.max(1, Math.ceil(total / spacing))
  const step = total / n
  const heights = new Float32Array(n + 1),
    wet = new Uint8Array(n)
  const read = alongRoad(map, points)
  let first = -1,
    water = 0
  for (let i = 0; i <= n; i++) {
    const value = read(step * i)
    if (value && first < 0) first = i
    heights[i] = value?.elevation ?? heights[Math.max(0, i - 1)]
    if (i < n && read(step * (i + 0.5))?.water) {
      wet[i] = 1
      water += step
    }
  }
  if (first < 0 && !water) return
  if (first > 0) heights.fill(heights[first], 0, first)
  const rise = heights[n] - heights[0]
  // Decks and tunnels use the grade between their endpoints. The water
  // distance is measured along the ground trace in either case.
  if (gradeSeparated) for (let i = 1; i < n; i++) heights[i] = heights[0] + (rise * i) / n
  const grades = new Float32Array(n)
  let climb = 0,
    descent = 0,
    maxGrade = 0
  const halfWindow = Math.floor(30 / step)
  for (let i = 0; i < n; i++) {
    const from = Math.max(0, i - halfWindow),
      to = Math.min(n, i + 1 + halfWindow)
    grades[i] = (heights[to] - heights[from]) / ((to - from) * step)
    const diff = heights[i + 1] - heights[i]
    if (diff > 0) climb += diff
    else descent -= diff
    maxGrade = Math.max(maxGrade, Math.abs(grades[i]))
  }
  return { rise, climb, descent, maxGrade, water, length: total, heights, grades, wet }
}

export function gradeAt(road: RoadProfile | undefined, metres: number, reverse = false) {
  if (!road) return 0
  const n = road.grades.length
  const i = Math.min(n - 1, Math.max(0, Math.floor((n * metres) / road.length)))
  return reverse ? -road.grades[n - 1 - i] : road.grades[i]
}
