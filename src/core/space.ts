import type { Point } from './model.ts'

export type Bounds = { left: number; top: number; right: number; bottom: number }
export function bounds(points: Point[], margin = 0): Bounds {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const p of points) {
    left = Math.min(left, p.x)
    top = Math.min(top, p.y)
    right = Math.max(right, p.x)
    bottom = Math.max(bottom, p.y)
  }
  return { left: left - margin, top: top - margin, right: right + margin, bottom: bottom + margin }
}

export class SpatialIndex<T> {
  private cells = new Map<number, Map<number, T[]>>()
  private scale: number
  constructor(size = 500) {
    this.scale = size
  }

  insert(item: T, box: Bounds) {
    for (let x = Math.floor(box.left / this.scale); x <= Math.floor(box.right / this.scale); x++) {
      if (!this.cells.has(x)) this.cells.set(x, new Map())
      const column = this.cells.get(x)!
      for (
        let y = Math.floor(box.top / this.scale);
        y <= Math.floor(box.bottom / this.scale);
        y++
      ) {
        if (!column.has(y)) column.set(y, [])
        column.get(y)!.push(item)
      }
    }
  }

  within(box: Bounds) {
    const items = new Set<T>()
    const x0 = Math.floor(box.left / this.scale),
      y0 = Math.floor(box.top / this.scale)
    const x1 = Math.floor(box.right / this.scale),
      y1 = Math.floor(box.bottom / this.scale)
    for (const [x, column] of this.cells) {
      if (x < x0 || x > x1) continue
      for (const [y, cell] of column)
        if (y >= y0 && y <= y1) for (const item of cell) items.add(item)
    }
    return items
  }
}
