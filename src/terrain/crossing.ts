import { distance, length } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import { addRoad, addSections } from '../core/network.ts'
import type { Span } from '../core/network.ts'
import { visitWater } from './model.ts'
import type { TerrainData } from './model.ts'

// Four metres of dry bank support each end. At a tip of the alignment the
// abutment can move farther inland to leave a buildable approach.
export function waterSpans(map: TerrainData, line: Point[]) {
  const spans: Span[] = []
  const total = length(line)
  let station = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      d = distance(a, b)
    if (!d) continue
    visitWater(map, a, b, (start, end) => {
      const coveredFrom = station + d * start,
        coveredTo = station + d * end
      const from = Math.max(0, Math.min(total - 8, coveredFrom - 4))
      const to = Math.min(total, Math.max(8, coveredTo + 4))
      const last = spans.at(-1)
      if (last && from - last.to < 8) {
        last.to = to
        last.coveredTo = coveredTo
      } else spans.push({ from, to, coveredFrom, coveredTo })
    })
    station += d
  }
  return spans
}

export const buildRoad: typeof addRoad = (city, line, kind, options = {}) => {
  if (!city.terrain || options.bridge || options.tunnel) return addRoad(city, line, kind, options)
  const spans = waterSpans(city.terrain, line)
  return addSections(city, line, kind, options, spans)
}
