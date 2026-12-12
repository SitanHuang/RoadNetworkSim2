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
import { Vehicles } from './vehicles.ts'
import type { Game } from '../city/game.ts'
import type { View } from './view.ts'
import { el } from './html.ts'
import { overlays, type Context } from './map/drawing.ts'
import { drawZones, visibleRoads, drawRoads } from './map/network.ts'
import { drawLabels } from './map/labels.ts'
import { drawRulers, updateGuides, updateScale } from './map/guides.ts'
import { drawTraffic } from './map/traffic.ts'
import { drawPreview, drawSelection } from './map/interaction.ts'

export { colors } from './map/drawing.ts'
export { roadMetrics } from './map/network.ts'

export class MapRenderer {
  canvas = el('map') as HTMLCanvasElement
  traffic = el('traffic') as HTMLCanvasElement
  gpu?: Vehicles
  private highlighted?: string
  private cached?: { x: number; y: number; zoom: number; density: number }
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
  period = -1
  view: View
  constructor(view: View) {
    this.view = view
    const gl = this.traffic.getContext('webgl2', { antialias: false, depth: false })
    if (gl) this.gpu = new Vehicles(gl)
    this.traffic.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.gpu = undefined
    })
    this.traffic.addEventListener('webglcontextrestored', () => {
      this.gpu = new Vehicles(gl!)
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
    this.cached = { x: v.x, y: v.y, zoom: z, density }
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
    const roads = visibleRoads(city, v)
    drawZones(ctx, game, v, layers)
    drawRoads(ctx, game, v, roads, layers)
    if (v.tool === 'walk' && z > 1) drawCrossings(ctx, game.sim.transit.network.foot.crossings, z)
    drawPaths(ctx, city, z)
    if (layers.aggregate) drawQueues(ctx, game, v)
    if (!navigating) drawLabels(ctx, game, v, roads, layers)
    updateGuides(v, layers)
    v.dirty = navigating
  }

  // Reuse the larger background during a pan or short zoom. Refresh when
  // the visible extent or traffic detail no longer fits the cached drawing.
  private drawBackground(game: Game, dots: boolean) {
    const ctx = this.ctx,
      v = this.view,
      z = v.zoom,
      sim = game.sim
    const period = Math.floor(sim.time / 10)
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
      Math.abs(base.y - v.y) * z < v.height * margin &&
      individual(base.zoom, v.detail) === individual(z, v.detail)
    const refresh = period !== this.period && (!dots || v.layer !== 'network' || period % 30 === 0)
    if (!base || (!reusable && (v.dirty || refresh))) {
      this.renderBase(game, moving && !v.follow && game.city.roads.length > 500)
      this.period = period
    }
    ctx.resetTransform()
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    const saved = this.cached!,
      scale = z / saved.zoom
    ctx.drawImage(
      this.background,
      0,
      0,
      (this.background.width * saved.density) / this.ratio,
      (this.background.height * saved.density) / this.ratio,
      Math.round(this.canvas.width * (0.5 - 0.7 * scale) + (saved.x - v.x) * z * this.ratio),
      Math.round(this.canvas.height * (0.5 - 0.7 * scale) + (saved.y - v.y) * z * this.ratio),
      this.background.width * scale,
      this.background.height * scale,
    )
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
    if (v.follow && walker) v.center(pedestrianPoint(walker, sim.time + fraction))
    const target = selected?.type === 'car' ? sim.cars.get(selected.id) : undefined
    const highlighted = target
      ? target.id + '/' + target.changed + '/' + target.path.length
      : undefined
    if (this.highlighted !== highlighted) {
      this.highlighted = highlighted
      v.dirty = true
    }
    if (v.follow && target) v.center(v.locate(game, target, fraction))
    const { muted } = overlays(v)
    const dots = !muted && v.vehicles && individual(z, v.detail)
    this.drawBackground(game, dots)
    const gpu = dots && z < 1.25 ? this.gpu : undefined
    this.traffic.hidden = !gpu
    gpu?.draw(sim, v, fraction, this.ratio)
    if (!muted) drawTraffic(ctx, game, v, gpu ? 'gpu' : dots ? 'canvas' : 'none')
    drawSelection(ctx, game, v)
    if (!muted && v.vehicles) drawWalkers(ctx, sim.walk, sim.time + fraction, z)
    drawTransit(ctx, game, v, fraction)
    drawIntent(ctx, game, v)
    if (walker) traceWalk(ctx, walker, sim.time + fraction, z)
    if (target) transitHighlight(ctx, game, v, target)
    if (!muted) drawIncidents(ctx, game, z)
    drawJunction(ctx, game, v)
    drawPreview(ctx, game, v)
  }
}
