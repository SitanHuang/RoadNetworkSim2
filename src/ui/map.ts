import { drawFreight } from '../freight/render.ts'
import { passengerPosition } from '../transit/position.ts'
import { separateDirections } from './map/directions.ts'
import { drawAccess } from '../transit/access-map.ts'
import { constrainPeriod } from './roads/timeline.ts'
import { drawDemand } from './map/demand.ts'
import { traceWalk, pedestrianPoint } from '../walk/inspect.ts'
import { drawCrossings, drawPaths, drawWalkers } from '../walk/render.ts'
import { drawIncidents } from './incidents.ts'
import { transitHighlight } from '../transit/inspect.ts'
import { drawIntent } from './intent.ts'
import { drawTransit } from '../transit/ui.ts'
import { drawTerrain } from '../terrain/render.ts'
import { drawJunction } from '../junctions/ui.ts'
import { individual } from './scale.ts'
import { drawQueues } from './queues.ts'
import { vehicleLayer, type Vehicles } from './vehicles.ts'
import type { Game } from '../city/game.ts'
import type { View } from './view.ts'
import { el } from './html.ts'
import { overlays, type Context } from './map/drawing.ts'
import { roadContext } from './map/tunnels.ts'
import { drawExport } from './map/exports.ts'
import { drawZones, visibleRoads, drawRoads } from './map/network.ts'
import { drawCatchment } from './map/catchment.ts'
import { drawLabels } from './map/labels.ts'
import { drawRulers, updateGuides, updateScale } from './map/guides.ts'
import { drawMovement } from './map/movement.ts'
import { drawTraffic } from './map/traffic.ts'
import { drawPreview, drawSelection } from './map/interaction.ts'
import { drawPlacePreview } from './preview.ts'
import { drawBoundary } from './districts/overlay.ts'

export { colors } from './map/drawing.ts'
export { roadMetrics } from './map/network.ts'

// Camera movement alone permits reuse. Layer switches, display settings and
// selection changes must be visible even when the camera follows a vehicle.
export function backgroundSettings(v: View, highlighted?: string, sim?: Game['sim']) {
  return [
    v.layer,
    v.growthMetric,
    v.mobilityMetric,
    v.mobilityDirection,
    v.mobilityMeasure,
    v.catchment?.mode,
    v.catchment?.minutes,
    v.catchment?.origin,
    v.stationWalk?.stop,
    v.timeline,
    v.mapMinutes,
    v.trafficMetric,
    v.byDirection,
    separateDirections(v),
    v.tool,
    v.district,
    !!v.boundary,
    v.muteRoads,
    v.labels,
    v.lots,
    v.nodes,
    v.lanesVisible,
    v.underground,
    v.vehicles,
    v.detail,
    individual(v.zoom, v.detail),
    v.follow,
    !!v.roadEdit,
    v.comparison?.mode,
    v.routeStart,
    v.routeEnd,
    v.selection?.type,
    v.selection?.id,
    highlighted,
    sim?.hubs.length ? sim.hubs.map((hub) => sim.dispatch.report(hub.id).queued).join(',') : '',
  ].join('/')
}

type Background = {
  x: number
  y: number
  zoom: number
  density: number
  settings: string
  city: Game['city']
  period: number
  drawn: number
}

export class MapRenderer {
  canvas = el('map') as HTMLCanvasElement
  traffic = el('traffic') as HTMLCanvasElement
  gpu?: Vehicles
  private cached?: Background
  private moving = 0
  private lastX = 0
  private lastY = 0
  private lastZoom = 0
  ctx = this.canvas.getContext('2d')!
  background = document.createElement('canvas')
  base = this.background.getContext('2d')!
  image = new Image()
  source = ''
  ratio = 1
  view: View
  constructor(view: View) {
    this.view = view
    this.background.id = 'scenery'
    this.canvas.before(this.background)
    this.gpu = vehicleLayer(this.traffic)
    this.traffic.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.gpu = undefined
    })
    this.traffic.addEventListener('webglcontextrestored', () => {
      this.gpu = vehicleLayer(this.traffic)
    })
    this.image.onload = () => (view.dirty = true)
    this.image.onerror = () => {
      throw new Error('The reference image could not be decoded.')
    }
    this.resize()
  }

  resize() {
    const v = this.view
    this.ratio = devicePixelRatio
    const rect = this.canvas.getBoundingClientRect()
    v.width = rect.width
    v.height = rect.height
    this.traffic.width = this.canvas.width = v.width * this.ratio
    this.traffic.height = this.canvas.height = v.height * this.ratio
    this.background.width = this.canvas.width * 1.4
    this.background.height = this.canvas.height * 1.4
    this.cached = undefined
    v.dirty = true
  }

  private transform(ctx: Context, r = this.ratio) {
    const { width, height, x, y, zoom } = this.view
    ctx.setTransform(
      r * zoom,
      0,
      0,
      r * zoom,
      (width / 2 - x * zoom) * r,
      (height / 2 - y * zoom) * r,
    )
    ctx.lineCap = ctx.lineJoin = 'round'
  }

  private renderBase(game: Game, navigating: boolean) {
    const ctx = this.base,
      v = this.view,
      z = v.zoom,
      city = game.city
    ctx.resetTransform()
    ctx.clearRect(0, 0, this.background.width, this.background.height)
    const density = navigating ? Math.min(1, this.ratio) : this.ratio
    this.transform(ctx, density)
    ctx.translate((v.width * 0.2) / z, (v.height * 0.2) / z)
    drawTerrain(ctx, city.terrain, navigating)
    const bg = game.underlay
    if (bg) {
      if (bg.src !== this.source) {
        this.source = bg.src
        this.image.src = bg.src
      }
      if (this.image.naturalWidth) {
        ctx.globalAlpha = bg.opacity
        ctx.drawImage(
          this.image,
          bg.x,
          bg.y,
          bg.width,
          (bg.width * this.image.naturalHeight) / this.image.naturalWidth,
        )
        ctx.globalAlpha = 1
      }
    }
    const layers = overlays(v, navigating)
    if (!v.catchment && !v.underground) drawZones(ctx, game, v, layers)
    const roads = roadContext(ctx, v, visibleRoads(city, v))
    drawRoads(ctx, game, v, roads, layers)
    if (v.tool === 'walk' && z > 1) drawCrossings(ctx, game.sim.transit.network.foot.crossings, z)
    if (!v.underground) drawPaths(ctx, city, z)
    drawExport(ctx, game, v)
    if (layers.aggregate) drawQueues(ctx, game, v)
    if (v.catchment) drawCatchment(ctx, game, v, v.catchment)
    else if (!navigating) drawLabels(ctx, game, v, roads, layers)
    updateGuides(game, v, layers)
    v.dirty = navigating
    return density
  }

  // Reuse the larger background during a pan or short zoom. Refresh when
  // the visible extent or traffic detail no longer fits the cached drawing.
  private drawBackground(game: Game, trafficLayer: boolean, highlighted?: string) {
    const ctx = this.ctx,
      v = this.view,
      z = v.zoom,
      sim = game.sim
    if (v.timeline !== undefined) v.timeline = constrainPeriod(game, v.timeline)
    const averaging =
      (v.timeline !== undefined || v.mapMinutes) && (v.layer === 'speed' || v.layer === 'flow')
    const period = Math.floor(sim.time / (averaging ? 60 : trafficLayer ? 10 : 300))
    const settings = backgroundSettings(v, highlighted, sim)
    const now = performance.now()
    if (this.lastX !== v.x || this.lastY !== v.y || this.lastZoom !== z) this.moving = now
    if (!this.cached || this.lastZoom !== z) updateScale(v)
    this.lastX = v.x
    this.lastY = v.y
    this.lastZoom = z
    const base = this.cached
    const moving = now - this.moving < 90
    const scaleRatio = base ? z / base.zoom : 1
    // The padded canvas must still cover the viewport after scaling. A
    // simultaneous pan and zoom out can expose a corner before either
    // component reaches its individual limit.
    const margin = 0.7 * scaleRatio - 0.5
    const reusable =
      base &&
      moving &&
      scaleRatio < 1.65 &&
      Math.abs(base.x - v.x) * z < v.width * margin &&
      Math.abs(base.y - v.y) * z < v.height * margin
    // A long drag can span several queue samples. Bound the cost of
    // refreshing them during accelerated playback without freezing the layer.
    if (
      !base ||
      base.settings !== settings ||
      base.city !== game.city ||
      (!reusable && v.dirty) ||
      (period !== base.period && (!reusable || now - base.drawn >= 250))
    ) {
      const density = this.renderBase(game, moving && !v.follow && game.city.roads.length > 500)
      this.cached = {
        x: v.x,
        y: v.y,
        zoom: z,
        density,
        settings,
        city: game.city,
        period,
        drawn: now,
      }
    }
    ctx.resetTransform()
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    const saved = this.cached!,
      scale = z / saved.zoom
    // Leave static scenery on its own surface so panning does not copy
    // the entire background into the moving vehicle layer on every frame.
    const dx = v.width * (0.5 - 0.7 * scale) + (saved.x - v.x) * z
    const dy = v.height * (0.5 - 0.7 * scale) + (saved.y - v.y) * z
    const magnification = (scale * this.ratio) / saved.density
    this.background.style.transform = `matrix(${magnification},0,0,${magnification},${dx},${dy})`
    drawRulers(ctx, v, this.ratio)
    this.transform(ctx)
  }

  draw(game: Game, fraction: number) {
    const ctx = this.ctx,
      v = this.view,
      z = v.zoom,
      sim = game.sim
    v.fraction = fraction
    const selected = v.selection
    const walker =
      selected?.type === 'walker' ? sim.walk.walkers.find((w) => w.id === selected.id) : undefined
    if (v.follow && v.tool === 'transit' && sim.transit.watching) {
      const passenger = passengerPosition(game, v, sim.transit.frame())
      if (passenger) v.center(passenger)
    }
    if (v.follow && walker) v.center(pedestrianPoint(walker, sim.time + fraction))
    const target = selected?.type === 'car' ? sim.cars.get(selected.id) : undefined
    const highlighted = target
      ? target.id + '/' + target.changed + '/' + target.path.length
      : undefined
    if (v.follow && target) v.center(v.locate(game, target, fraction))
    const { muted, aggregate, thematic, movement } = overlays(v)
    const dots = !muted && v.vehicles && individual(z, v.detail)
    this.drawBackground(game, aggregate || thematic || v.layer === 'mobility', highlighted)
    if (v.stationWalk) {
      this.traffic.hidden = true
      drawAccess(ctx, game, v)
      if (v.tool === 'walk') drawPreview(ctx, game, v)
      drawPlacePreview(ctx, game, v)
      return
    }
    if (v.timeline !== undefined && thematic) {
      this.traffic.hidden = true
      drawSelection(ctx, game, v)
      drawPlacePreview(ctx, game, v)
      return
    }
    const gpu = dots && z < 1.25 ? this.gpu : undefined
    this.traffic.hidden = !gpu
    gpu?.draw(sim, v, fraction, this.ratio)
    if (movement) drawMovement(ctx, game, v)
    if (!muted) drawTraffic(ctx, game, v, gpu ? 'gpu' : dots ? 'canvas' : 'none')
    drawSelection(ctx, game, v)
    if (!muted && !v.underground && v.vehicles) drawWalkers(ctx, sim.walk, sim.time + fraction, z)
    if (!v.catchment && !v.underground) {
      drawTransit(ctx, game, v, fraction)
      if (sim.hubs.length && v.vehicles) drawFreight(ctx, sim.dispatch, v, sim.time + fraction)
    }
    drawIntent(ctx, game, v)
    drawDemand(ctx, game, v)
    if (walker) traceWalk(ctx, walker, sim.time + fraction, z)
    if (target) transitHighlight(ctx, game, v, target)
    if (!muted) drawIncidents(ctx, game, z, v.underground)
    drawJunction(ctx, game, v)
    drawPreview(ctx, game, v)
    if (v.boundary) drawBoundary(ctx, v, v.boundary)
    drawPlacePreview(ctx, game, v)
  }
}
