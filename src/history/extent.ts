import type { City, Point } from '../core/model.ts'
export function viewport(cities: City[]) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity
  function include({ x, y }: Point) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  for (const city of cities) {
    for (const road of city.roads) road.points.forEach(include)
    for (const zone of city.zones) zone.polygon.forEach(include)
    city.transit?.stops.forEach(include)
    for (const line of city.transit?.lines ?? []) {
      for (const section of line.guides ?? []) section?.forEach(include)
    }
    if (!city.roads.length && !city.zones.length && !city.transit?.stops.length && city.terrain) {
      const { x, y, cols, rows, cell } = city.terrain
      include({ x, y })
      include({ x: x + cols * cell, y: y + rows * cell })
    }
  }
  if (!Number.isFinite(minX)) include({ x: 0, y: 0 })
  const width = 1.08 * Math.max(600, maxX - minX, 2 * (maxY - minY))
  return {
    x: (maxX + minX - width) / 2,
    y: (maxY + minY - width / 2) / 2,
    width,
    height: width / 2,
  }
}

export type Extent = ReturnType<typeof viewport>

export function combined(boxes: Extent[]): Extent {
  const minX = Math.min(...boxes.map((b) => b.x))
  const minY = Math.min(...boxes.map((b) => b.y))
  const maxX = Math.max(...boxes.map((b) => b.x + b.width))
  const maxY = Math.max(...boxes.map((b) => b.y + b.height))
  const width = Math.max(maxX - minX, (maxY - minY) * 2)
  return {
    x: (maxX + minX - width) / 2,
    y: (maxY + minY - width / 2) / 2,
    width,
    height: width / 2,
  }
}
