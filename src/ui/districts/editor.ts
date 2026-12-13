import type { Game } from '../../city/game.ts'
import { distance, project } from '../../core/geometry.ts'
import type { City, Point } from '../../core/model.ts'
import { addDistrict, districtAt, validateDistrict, type District } from '../../districts/model.ts'
import type { View } from '../view.ts'

/** Every drag is one undo step. Saved vertices remain immutable until Apply. */
export class Boundary {
  points: Point[]
  editing: boolean
  selected?: number
  moving?: number
  past: Point[][] = []
  future: Point[][] = []

  constructor(district?: District) {
    this.points = district?.polygon.slice() ?? []
    this.editing = !!district
  }

  step(redo = false) {
    const points = (redo ? this.future : this.past).pop()
    if (!points) return
    ;(redo ? this.past : this.future).push(this.points)
    this.points = points
    this.selected = this.moving = undefined
  }

  private checkpoint() {
    this.past.push(this.points.slice())
    this.future.length = 0
  }

  remove() {
    if (this.selected === undefined || (this.editing && this.points.length <= 3)) return
    this.checkpoint()
    this.points.splice(this.selected, 1)
    this.selected = undefined
  }

  corner(point: Point, zoom: number) {
    let nearest = 9 / zoom
    let found: number | undefined
    for (const [i, p] of this.points.entries()) {
      const gap = distance(p, point)
      if (gap < nearest) {
        nearest = gap
        found = i
      }
    }
    return found
  }

  side(point: Point, zoom: number) {
    if (!this.editing) return
    let nearest = 7 / zoom
    let found: number | undefined
    for (const [i, p] of this.points.entries()) {
      const gap = project([p, this.points[(i + 1) % this.points.length]], point).distance
      if (gap < nearest) {
        nearest = gap
        found = i + 1
      }
    }
    return found
  }

  beginMove(start: Point, zoom: number) {
    const index = this.corner(start, zoom)
    if (index === undefined) return
    this.checkpoint()
    this.moving = this.selected = index
  }

  cancelMove() {
    if (this.moving !== undefined) {
      this.points = this.past.pop()!
      this.moving = undefined
    }
  }

  click(p: Point, zoom: number) {
    const corner = this.corner(p, zoom)
    this.selected = corner
    if (corner !== undefined) return
    const index = this.editing ? this.side(p, zoom) : this.points.length
    if (index === undefined) return
    this.checkpoint()
    this.points.splice(index, 0, p)
    this.selected = index
  }
}

export function selectedDistrict(city: City, v: View) {
  return city.districts?.find((d) => d.id === v.district)
}

export function districtAim(city: City, v: View, p: Point, free: boolean) {
  const draft = v.boundary
  if (!draft) {
    v.snapName = districtAt(city, p)?.name ?? ''
    return
  }
  if (draft.moving === undefined) {
    const corner = draft.corner(p, v.zoom)
    if (corner !== undefined) {
      v.snap = draft.points[corner]
      v.snapName =
        !draft.editing && corner === 0 && draft.points.length >= 3 ? 'Close' : 'Drag corner'
      return
    }
    if (draft.editing) {
      if (draft.side(p, v.zoom) !== undefined) v.snapName = 'Insert corner'
      return
    }
  }
  if (free) return
  let nearest = 8 / v.zoom
  for (const d of city.districts ?? []) {
    if (d.id === v.district) continue
    for (const vertex of d.polygon) {
      const gap = distance(vertex, p)
      if (gap < nearest) {
        nearest = gap
        v.snap = vertex
        v.snapName = d.name + ' · Corner'
      }
    }
  }
}

export function districtClick(game: Game, v: View, p: Point) {
  if (!v.boundary) v.district = districtAt(game.city, p)?.id
  else if (v.snapName === 'Close') districtAction(game, v, 'apply')
  else v.boundary.click(p, v.zoom)
  v.dirty = true
}

export function districtAction(game: Game, v: View, key: string, value?: number) {
  const chosen = selectedDistrict(game.city, v)
  const draft = v.boundary
  switch (key) {
    case 'open':
      v.district = value
      v.boundary = undefined
      v.fitPoints(selectedDistrict(game.city, v)!.polygon)
      break
    case 'list':
      v.district = undefined
      break
    case 'period':
      v.districtPeriod = value!
      break
    case 'new':
      v.district = undefined
      v.boundary = new Boundary()
      break
    case 'edit':
      v.boundary = new Boundary(chosen)
      break
    case 'remove':
      game.edit((city) => {
        city.districts = city.districts!.filter((d) => d.id !== chosen!.id)
      })
      v.district = undefined
      break
    case 'apply': {
      const polygon = draft!.points
      const issue = validateDistrict(game.city, polygon, v.district)
      if (issue) throw new Error(issue)
      game.edit((city) => {
        if (chosen) selectedDistrict(city, v)!.polygon = polygon
        else v.district = addDistrict(city, polygon).id
      })
      v.boundary = undefined
      break
    }
    case 'cancel':
      v.boundary = undefined
      break
    case 'delete':
      draft!.remove()
      break
    case 'undo':
    case 'redo':
      draft!.step(key === 'redo')
      break
  }
  v.dirty = true
}

export function districtChange(game: Game, v: View, key: string, value: string) {
  if (key === 'name') {
    const district = selectedDistrict(game.city, v)!
    const name = value.trim()
    if (name && name !== district.name) game.metadata({ type: 'district', id: district.id, name })
  } else
    game.edit((city) => {
      selectedDistrict(city, v)!.development = value as District['development']
    })
  v.dirty = true
}
