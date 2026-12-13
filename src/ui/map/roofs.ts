import type { Lot } from '../../core/frontage.ts'
import type { Zone } from '../../core/model.ts'
import { drawLot, roofColor } from '../landmarks.ts'
import type { View } from '../view.ts'
import { buildingProfile, lotOccupied, type BuildingProfile } from './buildings.ts'
import { colors, path, type Context, type Overlays } from './drawing.ts'

// Append oriented footprints directly in world coordinates, so a whole
// block needs only one fill and no per-lot canvas state changes.
function rectangle(ctx: Context, lot: Lot, scale: number) {
  const { x, y } = lot
  const c = Math.cos(lot.angle) * scale * 0.5
  const s = Math.sin(lot.angle) * scale * 0.5
  const dx = lot.width * c,
    dy = lot.width * s
  const nx = lot.depth * -s,
    ny = lot.depth * c
  ctx.moveTo(x - dx - nx, y - dy - ny)
  ctx.lineTo(x + dx - nx, y + dy - ny)
  ctx.lineTo(x + dx + nx, y + dy + ny)
  ctx.lineTo(x - dx + nx, y - dy + ny)
  ctx.closePath()
}

function block(ctx: Context, zone: Zone, zoom: number, profile: BuildingProfile) {
  const far = Math.max(0, Math.min(1, (0.45 - zoom) / 0.35))
  if (!far && !profile.abandoned && !profile.progress) return
  const density = Math.min(1, profile.height / 3)
  ctx.globalAlpha = profile.abandoned ? 0.11 : far * (0.03 + profile.fill * (0.11 + 0.22 * density))
  path(ctx, zone.polygon)
  ctx.closePath()
  ctx.fillStyle = profile.abandoned ? '#a68b80' : colors[zone.use]
  ctx.fill()
  ctx.globalAlpha = 1
  if (profile.abandoned || profile.progress) {
    ctx.lineWidth = 1 / zoom
    ctx.strokeStyle = profile.progress ? '#bc965b' : '#aa887b'
    ctx.setLineDash([4 / zoom, 4 / zoom])
    ctx.stroke()
    ctx.setLineDash([])
  }
}

export function drawRoofs(
  ctx: Context,
  v: View,
  zone: Zone,
  lots: Lot[],
  paint: string,
  selected: boolean,
  layers: Overlays,
) {
  const { navigating, muted, zoning, thematic } = layers
  const z = v.zoom
  const road = v.selection?.type === 'road' ? v.selection.id : undefined
  const network = !thematic && !muted && !zoning
  const profile = buildingProfile(zone)
  if (network && !selected) block(ctx, zone, z, profile)
  const overview = !selected && z < (navigating ? 0.3 : 0.095)
  if (overview && road === undefined) return
  const detail = z >= 0.68 && network && !navigating
  const tint = zoning ? paint + 'ac' : thematic || muted ? '#e7eaec' : roofColor(zone.use, profile)
  const focus = '#85b2c5'
  const width = (v.width * 0.7) / z + 60
  const height = (v.height * 0.7) / z + 60
  const visible = (lot: Lot) => Math.abs(lot.x - v.x) <= width && Math.abs(lot.y - v.y) <= height
  if (detail) {
    for (const lot of lots) {
      if (visible(lot))
        drawLot(ctx, lot, zone.use, z, profile, selected || lot.road === road ? focus : tint)
    }
    return
  }
  ctx.beginPath()
  const highlighted: Lot[] = []
  const vacant: Lot[] = []
  let used = 0
  for (const lot of lots) {
    if ((overview && lot.road !== road) || !visible(lot)) continue
    if (!lotOccupied(profile, lot.rank)) {
      if (network && !navigating && (z >= 0.28 || profile.abandoned)) vacant.push(lot)
    } else if (lot.road === road) highlighted.push(lot)
    else {
      rectangle(ctx, lot, profile.scale)
      used++
    }
  }
  if (used) {
    ctx.fillStyle = selected ? focus : tint
    ctx.fill()
  }
  if (highlighted.length) {
    ctx.beginPath()
    for (const lot of highlighted) rectangle(ctx, lot, profile.scale)
    ctx.fillStyle = focus
    ctx.fill()
  }
  if (vacant.length) {
    ctx.beginPath()
    for (const lot of vacant) rectangle(ctx, lot, profile.scale)
    ctx.strokeStyle = profile.abandoned ? '#ac9084' : '#c4cdcc'
    ctx.lineWidth = (profile.abandoned ? 0.85 : 0.52) / z
    ctx.stroke()
  }
}
