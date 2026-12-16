import { VehicleLookup } from './vehicle-lookup.ts'
import { districtAim, type Boundary } from './districts/editor.ts'
import { vehiclePose } from './trajectory.ts'
import { pavement } from './roadways.ts'
import { width } from './vehicles.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import type { Road, Junction, City, Point, Kind, Use } from '../core/model.ts'
import type { Game } from '../city/game.ts'
import { at, curve, distance, inside, length, project } from '../core/geometry.ts'
import { individual } from './scale.ts'
import type { Detail } from './scale.ts'
import type { Car } from '../core/driving.ts'

export const tools = {
  inspect: 'Inspect',
  road: 'Build roads',
  zone: 'Land use',
  districts: 'Districts',
  erase: 'Demolish',
  route: 'Route planner',
  measure: 'Measure',
  walk: 'Walking',
  transit: 'Public transport',
  terrain: 'Terrain',
  trace: 'Reference image',
  search: 'Find',
}
export const layers = {
  network: 'Network',
  speed: 'Traffic',
  flow: 'Volume',
  zones: 'Land use',
  growth: 'Growth',
  mobility: 'Mobility',
}
export type Tool = keyof typeof tools
export type Selection = { type: 'node' | 'road' | 'zone' | 'car' | 'walker'; id: number }

export class View {
  width = 0
  height = 0
  zoom = 1
  x = 0
  y = 0
  dirty = true
  layer: keyof typeof layers = 'network'
  demandSector?: import('../economy/markets.ts').SectorUse
  growthMetric:
    import('../city/growth-report.ts').GrowthMetric | import('./land/maps.ts').LandMetric =
    'forecast'
  mobilityDirection: import('../mobility/state.ts').Direction = 'both'
  mobilityMeasure: import('./mobility/overview.ts').Measure = 'share'
  mobilityMetric: import('./mobility/overview.ts').MobilityMetric = 'parking'
  roadEdit?: import('./roads/road-draft.ts').RoadDraft
  laneEdit?: import('../junctions/lane-editor.ts').LaneDraft
  section?: import('./roads/section.ts').SectionDraft
  catchment?: import('./catchment.ts').Catchment
  districtMinutes = 0
  district?: number
  districtPeriod = 1440
  boundary?: Boundary
  trafficMetric: 'speed' | 'queue' | 'frequency' | 'signals' | 'progression' | 'spillback' = 'speed'
  stationWalk?: import('../transit/access-map.ts').WalkStudy
  timeline?: number
  byDirection = false
  mapMinutes = 0
  roadMinutes = 60
  tool: Tool = 'inspect'
  selection?: Selection
  hover?: Selection
  intent: import('./intent.ts').Intent = 'off'
  follow = false
  labels = true
  lots = true
  lanesVisible = false
  vehicles = true
  muteRoads = true
  detail: Detail = 'auto'
  nodes = false
  pointer?: Point
  snap?: Point
  snapName = ''
  points: Point[] = []
  shape = 'line'
  tangent?: number
  angle = 15
  kind: Kind = 'street'
  speed = 40
  lanes = 1
  pedestrians: Road['pedestrians'] = 'auto'
  oneWay = false
  bridge = false
  tunnel = false
  underground = false

  get hideOutputTraffic() {
    return this.layer === 'growth' && this.growthMetric === 'output' && this.detail !== 'individual'
  }

  get canViewTunnels() {
    return (
      ['road', 'inspect', 'erase', 'route', 'search', 'measure'].includes(this.tool) &&
      !this.catchment &&
      !this.stationWalk
    )
  }

  onLevel(road: Road) {
    return !!road.tunnel === this.underground
  }
  roadName = ''
  freshName = false
  use: Use = 'housing'
  density = 0
  zoneStyle = 'district'
  comparison?: import('./route-panel.ts').RouteComparison
  get path() {
    return this.comparison?.current?.path ?? []
  }
  routeStart?: number
  routeEnd?: number
  approach?: number
  calibrate = false
  dragging?: number

  fraction = 0
  private destination?: Point
  private coast?: Point
  private targetZoom?: number
  private anchor?: Point
  private indexed?: City
  private roads = new SpatialIndex<Road>(180)
  private junctions = new SpatialIndex<Junction>(180)
  readonly vehiclesByRoad = new VehicleLookup()
  private decks = new Map<Road, Road[]>()

  stopMotion() {
    this.coast = this.destination = this.targetZoom = undefined
  }

  zoomBy(factor: number, anchor?: Point) {
    this.coast = this.destination = undefined
    this.anchor = anchor
    this.targetZoom = Math.max(0.003, Math.min(16, (this.targetZoom ?? this.zoom) * factor))
  }

  panTo(point: Point) {
    this.coast = this.targetZoom = undefined
    this.destination = { x: point.x, y: point.y }
  }

  releasePan(shift: Point) {
    if (shift.x || shift.y) this.coast = { x: -shift.x / this.zoom, y: -shift.y / this.zoom }
  }

  private advanceCoast(seconds: number) {
    const remaining = this.coast!
    const finished = Math.hypot(remaining.x, remaining.y) * this.zoom < 0.05
    const fraction = finished ? 1 : 1 - Math.exp(-seconds / 0.105)
    const dx = remaining.x * fraction,
      dy = remaining.y * fraction
    this.x += dx
    this.y += dy
    // A final pointer sample may arrive between frames. Move its target
    // with the camera so the unfinished drag cannot undo the coast.
    if (this.destination) {
      this.destination.x += dx
      this.destination.y += dy
    }
    remaining.x -= dx
    remaining.y -= dy
    if (finished) this.coast = undefined
    this.dirty = true
  }

  animate(seconds: number) {
    const coasting = !!this.coast
    if (coasting) this.advanceCoast(seconds)
    if (this.targetZoom !== undefined) {
      const log = Math.log(this.targetZoom / this.zoom)
      const done = Math.abs(log) < 0.0005
      this.scale(Math.exp(log * (done ? 1 : 1 - Math.exp(-seconds / 0.047))), this.anchor)
      if (done) this.targetZoom = undefined
    } else if (this.destination) {
      const dx = this.destination.x - this.x,
        dy = this.destination.y - this.y
      const done = Math.hypot(dx, dy) * this.zoom < 0.05
      const amount = done ? 1 : 1 - Math.exp(-seconds / 0.021)
      this.x += dx * amount
      this.y += dy * amount
      if (done) this.destination = undefined
      this.dirty = true
    } else return coasting
    return true
  }

  world(p: Point): Point {
    return {
      x: this.x + (p.x - this.width / 2) / this.zoom,
      y: this.y + (p.y - this.height / 2) / this.zoom,
    }
  }

  screen(p: Point): Point {
    return {
      x: (p.x - this.x) * this.zoom + this.width / 2,
      y: (p.y - this.y) * this.zoom + this.height / 2,
    }
  }

  center(p: Point) {
    this.stopMotion()
    this.x = p.x
    this.y = p.y
    this.dirty = true
  }

  scale(factor: number, mouse?: Point) {
    const before = mouse && this.world(mouse)
    this.zoom = Math.max(0.003, Math.min(16, this.zoom * factor))
    if (before && mouse) {
      const after = this.world(mouse)
      this.x += before.x - after.x
      this.y += before.y - after.y
    }
    this.dirty = true
  }

  fit(game: Game) {
    let points: Point[] = game.city.nodes
    const bg = game.underlay
    const land = game.city.terrain
    if (!points.length && land)
      points = [land, { x: land.x + land.cols * land.cell, y: land.y + land.rows * land.cell }]
    if (!points.length && bg) points = [bg, { x: bg.x + bg.width, y: bg.y + bg.width }]
    if (!points.length)
      points = [
        { x: -1100, y: -750 },
        { x: 1100, y: 750 },
      ]
    this.fitPoints(points)
  }

  fitPoints(points: Point[]) {
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y)
    const left = Math.min(...xs),
      top = Math.min(...ys)
    const w = Math.max(...xs) - left,
      h = Math.max(...ys) - top
    this.zoom = Math.max(
      0.003,
      Math.min((this.width - 150) / Math.max(300, w), (this.height - 145) / Math.max(300, h)),
    )
    this.center({ x: left + w / 2 - 20 / this.zoom, y: top + h / 2 + 20 / this.zoom })
  }

  reset() {
    this.stopMotion()
    this.district = this.boundary = undefined
    this.demandSector = undefined
    this.stationWalk = undefined
    this.roadEdit = undefined
    this.laneEdit = undefined
    this.section = undefined
    this.catchment = undefined
    this.intent = 'off'
    this.freshName = false
    this.points = []
    this.comparison = undefined
    this.routeStart = this.routeEnd = this.approach = this.dragging = undefined
    this.tangent = undefined
    this.selection = this.snap = this.hover = undefined
    this.follow = this.calibrate = false
    this.dirty = true
  }

  preview() {
    const [a, b] = this.points,
      p = this.snap
    if (!a || !p) return this.points
    if (this.tool === 'road') {
      if (this.shape === 'curve' && b) return curve(a, b, p)
      if (this.shape === 'arc' && this.tangent !== undefined) return arc(a, this.tangent, p)
    }
    return [...this.points, p]
  }

  pose(game: Game, car: Car, fraction = this.fraction) {
    return vehiclePose(game.sim.graph, car, game.sim.time, fraction, this.zoom, this.lanesVisible)
  }

  locate(game: Game, car: Car, fraction = this.fraction): Point {
    const { x, y } = this.pose(game, car, fraction)
    return { x, y }
  }

  private index(city: City) {
    if (this.indexed !== city) {
      this.indexed = city
      this.decks.clear()
      this.roads = new SpatialIndex(180)
      this.junctions = new SpatialIndex(180)
      for (const n of city.nodes) this.junctions.insert(n, bounds([n]))
      for (const r of city.roads) this.roads.insert(r, bounds(r.points))
    }
  }

  underDeck(game: Game, road: Road, p: Point) {
    if (!this.onLevel(road)) return true
    if (road.tunnel || road.bridge || this.zoom < 1.25) return false
    this.index(game.city)
    let decks = this.decks.get(road)
    if (!decks) {
      decks = []
      for (const other of this.roads.within(bounds(road.points, 45))) {
        if (
          !other.bridge ||
          other.closed ||
          other.a === road.a ||
          other.a === road.b ||
          other.b === road.a ||
          other.b === road.b
        )
          continue
        decks.push(other)
      }
      this.decks.set(road, decks)
    }
    for (const deck of decks) {
      const covered = width(deck, this.zoom, this.lanesVisible) / (2 * this.zoom)
      if (project(pavement(game.sim.graph, deck), p).distance < covered) return true
    }
    return false
  }

  nearby(city: City, p: Point, margin: number) {
    this.index(city)
    const box = bounds([p], margin)
    return { roads: this.roads.within(box), nodes: this.junctions.within(box) }
  }

  pick(game: Game, p: Point, cars = true): Selection | undefined {
    const { city, sim } = game
    if (this.catchment) {
      const zone = city.zones.findLast((z) => inside(z.polygon, p))
      return zone ? { type: 'zone', id: zone.id } : undefined
    }
    if (
      !this.underground &&
      !this.roadEdit &&
      this.tool === 'inspect' &&
      (this.layer === 'growth' || this.layer === 'zones' || this.layer === 'mobility')
    ) {
      const district = city.zones.findLast((zone) => inside(zone.polygon, p))
      if (district) return { type: 'zone', id: district.id }
    }
    let hit: Selection | undefined
    let best = 10 / this.zoom
    const nearby = this.nearby(city, p, Math.max(24, (this.tool === 'zone' ? 45 : 20) / this.zoom))
    if (this.timeline === undefined && (!this.roadEdit || this.roadEdit.scope === 'stretch'))
      for (const n of nearby.nodes) {
        const d = distance(p, n)
        if (d < best && (!this.roadEdit || this.roadEdit.chain.nodes.includes(n.id))) {
          hit = { type: 'node', id: n.id }
          best = d
        }
      }
    if (this.tool === 'route' || (this.tool === 'road' && hit)) return hit
    if (
      this.timeline === undefined &&
      cars &&
      !this.hideOutputTraffic &&
      this.vehicles &&
      individual(this.zoom, this.detail) &&
      this.tool === 'inspect'
    ) {
      let gap = Math.min(best, Math.max(4 / this.zoom, 2.25))
      const candidates =
        sim.cars.size > 200 ? this.vehiclesByRoad.on(sim, nearby.roads) : sim.cars.values()
      for (const car of candidates) {
        const pos = this.locate(game, car)
        const d = distance(pos, p)
        if (d < gap && !this.underDeck(game, sim.graph.edges.get(car.path[0])!.road, pos)) {
          hit = { type: 'car', id: car.id }
          gap = d
        }
      }
    }
    if (hit && this.tool !== 'erase' && this.tool !== 'zone') return hit
    best = (this.tool === 'zone' ? 45 : 9) / this.zoom
    let fallback: Selection | undefined
    let gap = best
    for (const r of nearby.roads) {
      const d = project(this.tool === 'road' ? r.points : pavement(sim.graph, r), p).distance
      if (!this.onLevel(r)) {
        // A tunnel portal can snap to a street on either map.
        if (this.tool === 'road' && (this.tunnel || !r.tunnel) && d < gap) {
          fallback = { type: 'road', id: r.id }
          gap = d
        }
        continue
      }
      if (this.tool === 'road' && !this.tunnel && r.tunnel) continue
      const tolerance = Math.max(best, (width(r, this.zoom, this.lanesVisible) / 2 + 2) / this.zoom)
      if (d < (hit?.type === 'road' ? best : tolerance)) {
        hit = { type: 'road', id: r.id }
        best = d
      }
    }
    if (hit?.type === 'road' || this.timeline !== undefined) return hit
    if (fallback) return fallback
    if (this.underground) return
    for (let i = city.zones.length - 1; i >= 0; i--) {
      const z = city.zones[i]
      if (inside(z.polygon, p)) return { type: 'zone', id: z.id }
    }
  }

  aim(game: Game, p: Point, free: boolean, constrained: boolean) {
    this.pointer = p
    this.snap = p
    this.snapName = ''
    this.hover = undefined
    if (this.tool === 'districts') return districtAim(game.city, this, p, free)
    if (this.tool === 'walk' && this.stationWalk && !free) {
      const stop = game.sim.transit.network.stops.get(this.stationWalk.stop)!
      const entrance = stop.entrance ?? stop
      if (distance(entrance, p) < Math.min(35, 10 / this.zoom)) {
        this.snap = entrance
        this.snapName = stop.name + ' · Entrance'
      }
    }
    if (
      this.section ||
      this.laneEdit ||
      this.dragging ||
      this.tool === 'walk' ||
      this.tool === 'terrain' ||
      this.tool === 'transit' ||
      this.tool === 'trace' ||
      this.tool === 'measure'
    )
      return
    if (this.tool === 'zone' && this.zoneStyle === 'district') {
      if (this.points.length >= 3 && distance(p, this.points[0]) * this.zoom < 12) {
        this.snap = this.points[0]
        this.snapName = 'Close'
      }
      return
    }
    if (free && this.tool === 'road') return
    this.hover = this.pick(game, p, !this.roadEdit)
    if (this.tool !== 'road') return
    const origin = this.points.at(-1)
    if (origin && constrained) {
      const step = (this.angle * Math.PI) / 180
      const angle = Math.round(Math.atan2(p.y - origin.y, p.x - origin.x) / step) * step
      const d = distance(origin, p)
      this.snap = { x: origin.x + d * Math.cos(angle), y: origin.y + d * Math.sin(angle) }
      this.snapName = 'Angle'
      return
    }
    if (this.hover?.type === 'node') {
      const n = game.sim.graph.nodes.get(this.hover.id)!
      this.snap = { x: n.x, y: n.y }
      this.snapName = 'Junction'
    } else if (this.hover?.type === 'road') {
      const r = game.city.roads.find((r) => r.id === this.hover!.id)!
      const m = at(r.points, length(r.points) / 2)
      if (distance(m, p) * this.zoom < 7) {
        this.snap = m
        this.snapName = 'Midpoint'
      } else {
        this.snap = project(r.points, p).point
        this.snapName = 'Road'
      }
    } else if (origin && this.tangent !== undefined && this.shape !== 'arc') {
      const x = Math.cos(this.tangent),
        y = Math.sin(this.tangent)
      const d = (p.x - origin.x) * x + (p.y - origin.y) * y
      const q = { x: origin.x + d * x, y: origin.y + d * y }
      if (d > 0 && distance(p, q) * this.zoom < 7) {
        this.snap = q
        this.snapName = 'Tangent'
      }
    }
  }
}

// The centre lies on the normal at a and on the perpendicular bisector of ab.
export function arc(a: Point, heading: number, b: Point) {
  const nx = -Math.sin(heading),
    ny = Math.cos(heading)
  const span = 2 * ((b.x - a.x) * nx + (b.y - a.y) * ny)
  if (Math.abs(span) < 0.01) return [a, b]
  const radius = distance(a, b) ** 2 / span
  const c = { x: a.x + nx * radius, y: a.y + ny * radius }
  const start = Math.atan2(a.y - c.y, a.x - c.x),
    end = Math.atan2(b.y - c.y, b.x - c.x)
  let sweep = end - start
  if (sweep * radius < 0) sweep += Math.sign(radius) * 2 * Math.PI
  if (Math.abs(sweep) > Math.PI * 1.75) return [a, b]
  const steps = Math.max(4, Math.ceil(Math.abs(sweep) * Math.sqrt(Math.abs(radius))))
  const result = [a]
  for (let i = 1; i < steps; i++) {
    const theta = start + (sweep * i) / steps
    result.push({
      x: c.x + Math.abs(radius) * Math.cos(theta),
      y: c.y + Math.abs(radius) * Math.sin(theta),
    })
  }
  return [...result, b]
}
