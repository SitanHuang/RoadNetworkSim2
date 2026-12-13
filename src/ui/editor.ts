import { freightHit } from '../freight/render.ts'
import { exportExtent, tradeMap } from './map/exports.ts'
import { selectEntrance, accessHint } from '../transit/access-map.ts'
import { applyRoadEdit, corridorFor, disband } from '../city/road-corridors.ts'
import { RouteComparison } from './route-panel.ts'
import { RoadDraft } from './roads/road-draft.ts'
import { laneMarkerAt } from '../junctions/lane-overlay.ts'
import { laneAction } from '../junctions/lane-editor.ts'
import { SectionDraft } from './roads/section.ts'
import { growthHint } from './development-overview.ts'
import { mobilityHint } from './mobility/overview.ts'
import { districtAction, districtClick } from './districts/editor.ts'
import { controls, Flick, wheelFactor } from './navigation.ts'
import { roadHint } from './map/network.ts'
import { walkerHit } from '../walk/inspect.ts'
import { transitWalkerHit, inspectPassenger, transitInspect } from '../transit/inspect.ts'
import { transitClick } from '../transit/ui.ts'
import { buildRoad } from '../terrain/crossing.ts'
import { terrainReadout, roadReadout } from '../terrain/ui.ts'
import { editPolicy } from './policies.ts'
import { area, at, center, distance, inside, length } from '../core/geometry.ts'
import { classes } from '../core/model.ts'
import type { Kind, Point, Road, Use } from '../core/model.ts'
import { changeRoadLevel, moveNode, removeRoad, reverseRoad } from '../core/network.ts'
import { clearBuilding, resizeBuilding, setBuilding, type Building } from '../city/buildings.ts'
import { setDensity, type Density } from '../city/density.ts'
import { develops } from '../city/development.ts'
import { densityHint } from './density.ts'
import { develop, district, zoneStreetSide } from '../city/growth.ts'
import { nameNew } from '../city/names.ts'
import { corridorIds } from '../city/game.ts'
import type { Game } from '../city/game.ts'
import type { Tool, Selection, View } from './view.ts'
import { el, metres, notify, report } from './html.ts'

export const field = (key: string) =>
  document.querySelector<HTMLInputElement>(`[data-field="${key}"]`)!
function setStructure(
  road: Pick<Road, 'bridge' | 'tunnel'>,
  key: 'bridge' | 'tunnel',
  enabled: boolean,
) {
  road[key] = enabled
  if (enabled) road[key === 'bridge' ? 'tunnel' : 'bridge'] = false
}

export class Editor {
  trail: {
    selection: Selection
    x: number
    y: number
    zoom: number
    revision: number
    scroll: number
    approach?: number
    intent: View['intent']
  }[] = []
  chainName = ''
  game: Game
  v: View
  render: () => void

  constructor(game: Game, v: View, render: () => void) {
    this.game = game
    this.v = v
    this.render = render
    this.bind()
  }

  tool(key: Tool, study?: View['stationWalk']) {
    if (key !== 'transit') this.game.sim.transit.watch()
    this.trail = []
    const v = this.v
    v.reset()
    if (key !== 'inspect' && key !== 'search') v.timeline = undefined
    v.tool = key
    if (!v.canViewTunnels) v.underground = false
    if (study && this.game.sim.transit.network.stops.has(study.stop)) {
      v.stationWalk = { ...study, entrance: undefined }
    }
    el('tip').textContent = ''
    el('map').style.cursor = key === 'inspect' ? 'default' : 'crosshair'
    this.render()
    if (key === 'search') el('query').focus()
  }

  back() {
    const prev = this.trail.pop()
    if (!prev) return
    const { revision, scroll, ...view } = prev
    if (revision !== this.game.revision) {
      this.tool('inspect')
      return
    }
    this.v.reset()
    Object.assign(this.v, view)
    this.render()
    el('panel').scrollTop = scroll
  }

  inspect(hit?: Selection, focus = false) {
    const v = this.v,
      c = this.game.city
    if (focus && v.selection) {
      const { selection, x, y, zoom, approach, intent } = v
      this.trail.push({
        selection,
        x,
        y,
        zoom,
        approach,
        intent,
        revision: this.game.revision,
        scroll: el('panel').scrollTop,
      })
      if (this.trail.length > 32) this.trail.shift()
    } else this.trail = []
    v.reset()
    v.tool = 'inspect'
    if (hit && hit.type !== 'road') v.timeline = undefined
    v.selection = hit
    el('panel').scrollTop = 0
    el('map').style.cursor = 'default'
    if (hit && focus) {
      let p
      if (hit.type === 'car') p = v.locate(this.game, this.game.sim.cars.get(hit.id)!)
      else if (hit.type === 'road') {
        const r = c.roads.find((r) => r.id === hit.id)!
        p = at(r.points, length(r.points) / 2)
      } else if (hit.type === 'zone') {
        const zone = c.zones.find((z) => z.id === hit.id)!
        const places = tradeMap(v) ? exportExtent(this.game, zone) : []
        if (places.length) v.fitPoints(places)
        else p = center(zone.polygon)
      } else if (hit.type === 'node') p = this.game.sim.graph.nodes.get(hit.id)
      if (p) {
        v.center(p)
        v.zoom = Math.max(0.8, v.zoom)
      }
    }
    this.render()
  }

  remove(hit?: Selection) {
    if (!hit || hit.type === 'car' || hit.type === 'walker' || hit.type === 'node') return
    this.game.edit((c) => {
      if (hit.type === 'zone') c.zones = c.zones.filter((z) => z.id !== hit.id)
      else {
        c.zones = c.zones.filter((z) => !z.automatic || z.frontage !== hit.id)
        removeRoad(c, hit.id)
      }
    })
    this.v.reset()
    this.render()
  }

  finish() {
    const v = this.v
    if (v.tool === 'zone' && v.zoneStyle === 'district') {
      if (v.points.length < 3 || area(v.points) < 25)
        throw new Error('Choose at least three corners around an area of 25 m² or more.')
      let id = 0
      this.game.edit((c) => {
        c.zones = c.zones.filter((z) => !z.automatic || !inside(v.points, center(z.polygon)))
        id = district(c, v.points, v.use, v.density).id
      })
      this.inspect({ type: 'zone', id })
    } else this.tool(v.tool)
  }

  private road(p: Point) {
    const { v, game } = this
    if (!v.points.length) {
      this.chainName = ''
      v.points = [p]
      if (v.shape === 'arc') {
        const n = v.hover
        const edge = n?.type === 'node' ? game.sim.graph.incoming.get(n.id)?.[0] : undefined
        v.tangent = edge?.end
      }
      return
    }
    if (v.shape === 'curve' && v.points.length === 1) {
      v.points.push(p)
      return
    }
    v.snap = p
    const line = v.preview()
    let bridge = v.bridge
    let end = p
    game.edit((c) => {
      const segments = buildRoad(c, line, v.kind, {
        name: v.roadName,
        speed: v.speed,
        lanes: v.lanes,
        oneWay: v.oneWay,
        pedestrians: v.pedestrians,
        bridge,
        tunnel: v.tunnel,
      })
      bridge = segments.some((r) => r.bridge)
      this.chainName = nameNew(c, segments, this.chainName)
      if (game.policy.auto) develop(c, segments)
      end = segments.at(-1)!.points.at(-1)!
    })
    if (bridge && !v.bridge) notify('Overpass added across water.')
    const prev = line.at(-2)!
    v.tangent = Math.atan2(end.y - prev.y, end.x - prev.x)
    v.points = [end]
    v.dirty = true
  }

  extend() {
    const p = this.v.points[0]
    if (!p) throw new Error('Choose a start point on the map.')
    const d = Number(field('length').value),
      a = (Number(field('bearing').value) * Math.PI) / 180
    if (d < 6) throw new Error('Enter a length of at least 6 m.')
    this.v.points = [p]
    this.v.shape = 'line'
    this.road({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d })
    this.render()
  }

  plan(fit = false) {
    const v = this.v
    if (v.routeStart && v.routeEnd) {
      v.comparison = new RouteComparison(this.game, v.routeStart, v.routeEnd, v.comparison?.mode)
      if (fit && v.comparison.current) v.comparison.action(v, 'fit', 0)
      v.dirty = true
      this.render()
    }
  }

  private click(p: Point, shift: boolean) {
    const { game, v } = this
    const hit = v.hover
    if (v.laneEdit) {
      const marker = laneMarkerAt(game.sim.graph, v, p)
      if (marker) {
        laneAction(marker.action, game, v)
        v.dirty = true
        this.render()
      }
      return
    }
    if (v.roadEdit) {
      const d = v.roadEdit
      if (hit?.type === 'road') d.pick(hit.id, shift)
      else if (hit?.type === 'node') d.setEnd(d.endpoint, hit.id)
      else return
      v.dirty = true
      this.render()
      return
    }
    if (v.section) {
      if (v.section.pick(p, v)) this.render()
      return
    }
    if (v.catchment) {
      if (hit?.type === 'zone' && hit.id !== v.catchment.target) {
        v.catchment.origin = hit.id
        v.dirty = true
        this.render()
      }
      return
    }
    switch (v.tool) {
      case 'districts':
        districtClick(game, v, p)
        el('panel').scrollTop = 0
        break
      case 'road':
        this.road(p)
        break
      case 'zone':
        if (v.zoneStyle === 'district') {
          if (v.points.length >= 3 && v.snapName === 'Close') this.finish()
          else v.points.push(p)
        } else if (hit?.type === 'road') {
          game.edit((c) => {
            const r = c.roads.find((r) => r.id === hit.id)!
            zoneStreetSide(c, r, v.use, v.density, p)
          })
          v.dirty = true
        } else notify('Choose a side of a road.')
        break
      case 'trace':
        if (v.calibrate) {
          if (v.points.length === 2) v.points = []
          v.points.push(p)
        }
        return
      case 'transit':
        if (v.stationWalk) selectEntrance(game, v, p)
        else transitClick(game, v, p)
        break
      case 'walk':
      case 'terrain':
      case 'measure':
        v.points.push(p)
        break
      case 'route':
        if (hit?.type !== 'node') {
          notify('Choose a junction.')
          return
        }
        if (v.routeEnd || !v.routeStart) {
          v.reset()
          v.routeStart = hit.id
        } else {
          v.routeEnd = hit.id
          this.plan()
        }
        break
      case 'erase':
        this.remove(hit)
        return
      default: {
        if (v.timeline !== undefined || v.underground) return this.inspect(hit)
        const terminal =
          game.sim.hubs.length && freightHit(game.sim.dispatch, v, game.sim.time + v.fraction, p)
        if (terminal) return this.inspect({ type: 'zone', id: terminal })
        const walker = walkerHit(game, v, p)
        const rider = transitWalkerHit(game, v, p)
        if (rider && (!walker || rider.distance <= walker.distance))
          inspectPassenger(game, v, rider.id)
        else if (walker) return this.inspect({ type: 'walker', id: walker.id })
        else if (!transitInspect(game, v, p)) return this.inspect(hit)
        this.render()
        return
      }
    }
    this.render()
  }

  applyScale() {
    const v = this.v,
      bg = this.game.underlay!,
      [a, b] = v.points
    if (!a || !b || distance(a, b) < 1) throw new Error('Mark two points on the reference image.')
    const ratio = Number(field('real').value) / distance(a, b)
    if (!(ratio > 0)) throw new Error('Enter the measured distance.')
    bg.width *= ratio
    bg.x = a.x + (bg.x - a.x) * ratio
    bg.y = a.y + (bg.y - a.y) * ratio
    this.tool('trace')
    notify('Scale calibrated. The first point stayed fixed.')
  }

  editRoads(action: string, id: number) {
    const { v, game } = this
    if (action === 'find') this.inspect({ type: 'road', id }, true)
    const anchor = v.selection!.id
    const d = v.roadEdit
    if (action === 'open' || action === 'find') {
      v.intent = 'off'
      v.roadEdit = new RoadDraft(
        game.city,
        game.city.roads.find((r) => r.id === anchor)!,
      )
      v.roadEdit.fit(v)
    } else if (action === 'reset') {
      const group = corridorFor(game.city, anchor)!
      game.edit((c) => applyRoadEdit(c, new Set([anchor]), group.defaults))
    } else if (d) {
      if (action === 'fit') d.fit(v)
      if (action === 'queue') {
        d.focus = id
        const edge = game.sim.graph.edges.get(id)!
        v.center(at(edge.road.points, edge.length / 2))
        v.zoom = Math.max(0.5, Math.min(3, (Math.min(v.width, v.height) * 0.75) / edge.length))
        return
      }
      if (action === 'from' || action === 'to') d.endpoint = action
      if (action === 'swap') {
        ;[d.from, d.to] = [d.to, d.from]
        d.choose('stretch')
      }
      if (action === 'apply') {
        for (const input of el('panel').querySelectorAll('input'))
          if (!input.reportValidity()) return
        d.apply(game)
        notify('Applied to ' + d.ids.size + ' sections. Ctrl+Z undoes the change.')
        this.inspect({ type: 'road', id: d.ids.has(anchor) ? anchor : d.roads[0].id })
        return
      }
      if (action === 'disband') game.edit((c) => disband(c, d.group!.id))
      if (action === 'cancel' || action === 'disband') v.roadEdit = undefined
    }
    v.dirty = true
    this.render()
    el('panel').scrollTop = 0
  }

  sectionAction(action: string) {
    const { v, game } = this
    if (action === 'open') {
      v.section = new SectionDraft(
        game,
        game.city.roads.find((r) => r.id === v.selection!.id)!,
      )
      v.section.frame(v)
      v.intent = 'off'
      el('panel').scrollTop = 0
    } else if (action === 'cancel') v.section = undefined
    else if (action === 'apply') {
      if (!v.section?.update(game)) return
      const id = v.section.apply(game)
      this.inspect({ type: 'road', id })
      notify('Section ' + id + ' selected. Ctrl+Z restores the original road.')
      return
    } else if (v.section && (action === 'a' || action === 'b')) v.section.from = action
    v.dirty = true
    this.render()
  }

  roadAction(action: string) {
    const hit = this.v.selection!
    if (action === 'reverse') {
      this.game.edit((city) => reverseRoad(city.roads.find((r) => r.id === hit.id)!))
    } else {
      const city = this.game.city
      const road = city.roads.find((r) => r.id === hit.id)!
      const sections = corridorIds(city, road.id)
      this.game.metadata(
        ...Array.from(sections, (id) => ({
          type: 'road' as const,
          id,
          name: road.name,
          generated: road.generated,
        })),
      )
    }
    this.v.dirty = true
    this.render()
  }

  change(key: string, value: string | number | boolean) {
    const { game, v } = this
    const hit = v.selection
    if (['edge', 'lane', 'clearance', 'percent'].includes(key)) return
    if (key === 'auto') game.policy.auto = Boolean(value)
    else if (key === 'approach') v.approach = Number(value)
    else if (v.tool === 'road') {
      if (key === 'kind') {
        const kind = value as Kind
        const { speed, lanes, oneWay } = classes[kind]
        Object.assign(v, { kind, speed, lanes, oneWay })
      } else if (key === 'angle') v.angle = Number(value)
      else if (key === 'bridge' || key === 'tunnel') setStructure(v, key, !!value)
      else if (['roadName', 'speed', 'lanes', 'oneWay', 'pedestrians'].includes(key))
        Object.assign(v, { [key]: value })
      else return
    } else if (v.tool === 'zone') {
      if (key === 'use') v.use = value as Use
      else v.density = Number(value)
    } else if (v.tool === 'trace') {
      const bg = game.underlay!
      if (key === 'opacity') bg.opacity = Number(value) / 100
      else if (key === 'bgwidth') bg.width = Number(value)
      else if (key === 'bgx') bg.x = Number(value)
      else if (key === 'bgy') bg.y = Number(value)
      else return
    } else if (key === 'name' && hit && (hit.type === 'road' || hit.type === 'node')) {
      game.metadata({ type: hit.type, id: hit.id, name: String(value) })
    } else if (key === 'name' && hit?.type === 'zone') {
      game.metadata({ type: 'zone', id: hit.id, name: String(value), automatic: false })
    } else if (key === 'gateway/name' && hit?.type === 'node') {
      game.metadata({ type: 'gateway', id: hit.id, name: String(value), automatic: false })
    } else if (hit) {
      game.edit((c) => {
        if (hit.type === 'node') {
          const node = c.nodes.find((n) => n.id === hit.id)!
          if (key === 'external') {
            node.localOnly = !value
            node.gateway = value
              ? { name: 'Gateway ' + node.id, inbound: 250, outbound: 120, through: 80 }
              : undefined
          } else if (key.startsWith('gateway/'))
            Object.assign(node.gateway!, { automatic: false, [key.split('/')[1]]: value })
          else if (key.startsWith('turn/')) {
            const [, a, b] = key.split('/').map(Number)
            if (value) node.banned = node.banned.filter(([x, y]) => x !== a || y !== b)
            else node.banned.push([a, b])
          } else if (key === 'priority') node.priority = Number(value) || undefined
          else if (key === 'split') node.split = Number(value) / 100
          else Object.assign(node, { [key]: value })
        }
        if (hit.type === 'zone') {
          const zone = c.zones.find((z) => z.id === hit.id)!
          if (key.startsWith('allow/')) return editPolicy(zone, key.slice(6), value)
          if (key === 'carAvailability' || key === 'parkingSpaces' || key === 'parkingFee') {
            if (value === '') delete zone[key]
            else zone[key] = Number(value)
            return
          }
          if (key === 'zoneDensity') return setDensity(zone, value as Density | 'inherit')
          if (key === 'building') {
            if (value === 'block') return clearBuilding(c, zone, zone.use)
            return setBuilding(zone, value as Building['kind'])
          }
          if (key === 'floors') return resizeBuilding(zone, { floors: Number(value) })
          if (key === 'coverage') return resizeBuilding(zone, { coverage: Number(value) })
          if (key === 'use') {
            if (value !== 'industry') delete zone.hub
            if (zone.building) return clearBuilding(c, zone, value as Use)
            if (!develops(value as Use)) delete zone.density
          }
          if (key === 'parkingSeconds') {
            zone.parkingSeconds = Number(value)
            return
          }
          if (key === 'capacity') {
            zone.occupied = (Number(value) * zone.occupied) / zone.capacity
            zone.capacityLocked = true
          }
          if (key === 'occupied' || key === 'use') {
            delete zone.vacancyTime
            if (zone.abandoned) delete zone.construction
            delete zone.abandoned
          }
          if (key === 'capacity' || key === 'use') {
            delete zone.construction
            delete zone.floorRatio
          }
          Object.assign(zone, { [key]: value, automatic: false })
        }
        if (hit.type === 'road') {
          const r = c.roads.find((r) => r.id === hit.id)!
          if (key === 'bridge' || key === 'tunnel')
            return changeRoadLevel(c, r, !value ? 0 : key === 'bridge' ? 1 : -1)
          if (key.startsWith('allow/')) return editPolicy(r, key.slice(6), value)
          if (key === 'kind') {
            const { speed, oneWay, lanes } = classes[value as Kind]
            Object.assign(r, { speed, oneWay, lanes })
          }
          Object.assign(r, { [key]: value })
        }
      })
    }
    v.dirty = true
    this.render()
  }

  refreshPointer?: () => void

  animate(delta: number) {
    if (this.v.animate(delta)) this.refreshPointer?.()
  }

  private bind() {
    const v = this.v,
      map = el('map')
    let down: Point | undefined,
      start: Point | undefined,
      button = 0,
      dragging = false
    const flick = new Flick()
    let cursor: PointerEvent | WheelEvent | undefined
    const point = (e: MouseEvent) => {
      const rect = map.getBoundingClientRect()
      return {
        x: ((e.clientX - rect.left) * v.width) / rect.width,
        y: ((e.clientY - rect.top) * v.height) / rect.height,
      }
    }
    this.refreshPointer = () => {
      if (cursor && !down) aim(cursor)
    }
    map.addEventListener('contextmenu', (e) => e.preventDefault())
    map.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        v.follow = false
        const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? v.height : 1)
        cursor = e
        v.zoomBy(wheelFactor(delta, e.ctrlKey, controls.sensitivity), point(e))
      },
      { passive: false },
    )
    map.addEventListener('pointerleave', () => {
      cursor = undefined
      v.hover = v.snap = undefined
      el('tip').textContent = ''
    })
    map.addEventListener('pointerdown', (e) => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      map.setPointerCapture(e.pointerId)
      v.stopMotion()
      down = point(e)
      flick.start(down, e.timeStamp)
      start = v.world(down)
      v.aim(this.game, start, e.altKey, e.shiftKey)
      button = e.button
      dragging = false
    })
    const aim = (e: PointerEvent | WheelEvent) => {
      const q = point(e),
        p = v.world(q)
      el('position').textContent = 'X ' + p.x.toFixed(1) + '   Y ' + p.y.toFixed(1) + ' m'
      const tip = el('tip')
      tip.textContent = ''
      if (down && start && (dragging || distance(q, down) > 4)) {
        if (!dragging && !button) v.boundary?.beginMove(start, v.zoom)
        if (
          !v.roadEdit &&
          !v.laneEdit &&
          !dragging &&
          !button &&
          v.tool === 'inspect' &&
          v.hover?.type === 'node'
        )
          v.dragging = v.hover.id
        dragging = true
        if (v.boundary?.moving !== undefined) {
          v.aim(this.game, p, e.altKey, e.shiftKey)
          v.boundary.points[v.boundary.moving] = v.snap!
        } else if (v.dragging) v.pointer = p
        else if (v.tool === 'trace' && !button && !v.calibrate && this.game.underlay) {
          this.game.underlay.x += p.x - start.x
          this.game.underlay.y += p.y - start.y
          start = p
          v.dirty = true
        } else {
          v.follow = false
          v.hover = v.snap = undefined
          flick.move(q, e.timeStamp)
          v.panTo({ x: v.x + start.x - p.x, y: v.y + start.y - p.y })
        }
        return
      }
      v.aim(this.game, p, e.altKey, e.shiftKey)
      const a = v.points.at(-1)
      if (a && v.snap) {
        const angle = (Math.atan2(v.snap.y - a.y, v.snap.x - a.x) * 180) / Math.PI
        tip.textContent = metres(length(v.preview())) + '  ' + angle.toFixed(1) + '°  ' + v.snapName
      } else if (v.laneEdit) {
        const marker = laneMarkerAt(this.game.sim.graph, v, p)
        if (marker)
          tip.textContent = marker.incoming
            ? 'Select incoming lane ' + marker.label
            : 'Toggle exit ' + marker.label
      } else if (v.stationWalk && v.tool === 'transit')
        tip.textContent = accessHint(this.game, v, p)
      else if (v.catchment) {
        tip.textContent = v.hover?.type === 'zone' ? v.catchment.hint(v.hover.id) : ''
        return
      } else if (v.tool === 'road' || v.tool === 'walk' || v.tool === 'districts')
        tip.textContent = v.snapName
      else if (v.hover?.type === 'road') {
        const road = this.game.city.roads.find((r) => r.id === v.hover!.id)!
        tip.textContent = roadHint(this.game, road, v)
      } else if (v.hover?.type === 'car') tip.textContent = 'Vehicle ' + v.hover.id
      else if (v.hover?.type === 'zone' && v.layer === 'zones')
        tip.textContent = densityHint(this.game.city, v.hover.id)
      else if (v.hover?.type === 'zone' && v.layer === 'growth')
        tip.textContent = growthHint(this.game, v.hover.id, v.growthMetric)
      else if (v.hover?.type === 'zone' && v.layer === 'mobility')
        tip.textContent = mobilityHint(
          this.game,
          v.hover.id,
          v.mobilityMetric,
          v.mobilityDirection,
          v.mobilityMeasure,
        )
      else tip.textContent = ''
      if (
        !v.roadEdit &&
        !v.laneEdit &&
        v.timeline === undefined &&
        !v.underground &&
        v.tool === 'inspect' &&
        v.zoom >= 0.2 &&
        v.vehicles
      ) {
        const walker = walkerHit(this.game, v, p)
        const rider = transitWalkerHit(this.game, v, p)
        if (rider && (!walker || rider.distance <= walker.distance))
          tip.textContent = 'Passenger ' + rider.id
        else if (walker) tip.textContent = 'Pedestrian ' + walker.id
      }
      if (this.game.city.terrain) {
        const info =
          v.tool === 'road' && v.points.length
            ? roadReadout(this.game.city.terrain, v.preview(), v.bridge, v.tunnel)
            : v.tool === 'terrain' ||
                v.tool === 'measure' ||
                v.tool === 'trace' ||
                v.tool === 'road'
              ? terrainReadout(this.game.city.terrain, v.snap ?? p)
              : ''
        if (info) tip.textContent = [tip.textContent, info].filter(Boolean).join(' · ')
      }
      tip.style.left = Math.min(q.x + 16, v.width - tip.offsetWidth - 8) + 'px'
      const above = q.y - tip.offsetHeight - 12
      tip.style.top = (above < 5 ? q.y + 16 : above) + 'px'
    }
    map.addEventListener('pointermove', (e) => {
      cursor = e
      aim(e)
    })
    map.addEventListener('pointercancel', () => {
      v.boundary?.cancelMove()
      down = start = v.dragging = undefined
      dragging = false
    })
    map.addEventListener('pointerup', (e) => {
      if (!down) return
      cursor = e
      if (dragging || distance(point(e), down) > 4) aim(e)
      down = undefined
      try {
        const p = v.world(point(e))
        if (v.boundary?.moving !== undefined) {
          v.boundary.moving = undefined
          this.render()
        } else if (v.dragging) {
          const id = v.dragging
          v.dragging = undefined
          this.game.edit((c) => moveNode(c, id, p))
          this.inspect({ type: 'node', id })
        } else if (dragging) {
          if (v.tool === 'trace') this.render()
          else v.releasePan(flick.shift(e.timeStamp, controls.momentum))
        } else if (button === 2 && v.tool === 'districts' && (v.boundary || v.district)) {
          districtAction(this.game, v, v.boundary ? 'cancel' : 'list')
          this.render()
        } else if (button === 2 && v.laneEdit) {
          laneAction('lane-cancel', this.game, v)
          this.render()
        } else if (button === 2 && v.roadEdit) this.editRoads('cancel', 0)
        else if (button === 2 && v.section) this.sectionAction('cancel')
        else if (button === 2 && v.stationWalk && v.tool === 'walk') {
          v.points = []
          this.render()
        } else if (button === 2) this.tool(v.points.length ? v.tool : 'inspect')
        else if (button === 0) {
          v.aim(this.game, p, e.altKey, e.shiftKey)
          this.click(v.snap!, e.shiftKey)
        }
      } catch (error) {
        report(error)
      }
    })
  }
}
