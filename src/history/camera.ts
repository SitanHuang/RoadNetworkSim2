import { develops } from '../city/development.ts'
import { center } from '../core/geometry.ts'
import type { City } from '../core/model.ts'
import type { Extent } from './extent.ts'

// Pointer, viewport and paths share the exported map's coordinate system.
export function navigate(): Extent {
  return { x: 0, y: 0, width: 1200, height: 600 }
}

function fit(view: Extent): Extent {
  return {
    ...view,
    x: Math.max(0, Math.min(1200 - view.width, view.x)),
    y: Math.max(0, Math.min(600 - view.height, view.y)),
  }
}

export function zoomBy(view: Extent, x: number, y: number, factor: number) {
  const width = Math.max(1200 / 64, Math.min(1200, view.width / factor))
  const ratio = width / view.width
  return fit({ x: x + (view.x - x) * ratio, y: y + (view.y - y) * ratio, width, height: width / 2 })
}

export function panBy(view: Extent, dx: number, dy: number) {
  return fit({ ...view, x: view.x - dx, y: view.y - dy })
}

export function visibleTotals(city: City, box: Extent) {
  const zones = city.zones
    .filter((z) => develops(z.use))
    .map((z) => {
      const c = center(z.polygon)
      return {
        x: (1200 * (c.x - box.x)) / box.width,
        y: (600 * (c.y - box.y)) / box.height,
        home: z.use === 'housing',
        amount: z.occupied,
      }
    })
  return (view: Extent) => {
    let residents = 0,
      jobs = 0
    for (const z of zones) {
      if (z.x < view.x || z.x > view.x + view.width || z.y < view.y || z.y > view.y + view.height)
        continue
      if (z.home) residents += z.amount
      else jobs += z.amount
    }
    return { residents, jobs }
  }
}
