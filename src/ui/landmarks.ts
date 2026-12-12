import type { Use, Zone } from '../core/model.ts'
import type { Lot } from '../core/frontage.ts'
import { area, center, distance, inside } from '../core/geometry.ts'

type Context = CanvasRenderingContext2D

const roofs: Record<Use, string> = {
  housing: '#d9dddb',
  office: '#b9c9d4',
  retail: '#decfb7',
  industry: '#cac5c7',
  airport: '#bdccd5',
  hospital: '#e1c3c1',
  leisure: '#c2d7c3',
  school: '#d9cfb1',
  stadium: '#bdcfcf',
}
export const labels: Partial<Record<Use, string>> = {
  airport: '#385d79',
  hospital: '#954944',
  leisure: '#3d6d4d',
  school: '#766031',
  stadium: '#316666',
}

export function drawLot(ctx: Context, lot: Lot, use: Use, zoom: number, emphasis?: string) {
  const w = lot.width,
    h = lot.depth
  ctx.save()
  ctx.translate(lot.x, lot.y)
  ctx.rotate(lot.angle)
  if (lot.side === -1) ctx.rotate(Math.PI)
  ctx.fillStyle = emphasis ?? roofs[use]
  if (use === 'housing') {
    ctx.fillRect(-w * 0.47, -h * 0.5, w * 0.71, h)
    ctx.fillRect(w * 0.2, -h * 0.33, w * 0.29, h * 0.47)
  } else {
    ctx.fillRect(-w / 2, -h / 2, w, h)
    if (zoom > 0.65) {
      ctx.fillStyle = '#ffffff66'
      if (use === 'industry')
        for (let i = -1; i <= 1; i++)
          ctx.fillRect(i * w * 0.28 - w * 0.055, -0.39 * h, 0.11 * w, 0.78 * h)
      if (use === 'retail') ctx.fillRect(-w / 2, -0.44 * h, w, 1.6)
      if (use === 'office') ctx.fillRect(-0.34 * w, -0.32 * h, 0.46 * w, 0.62 * h)
    }
  }
  ctx.restore()
}

function frame(zone: Zone) {
  const xy = zone.polygon
  let heading = 0,
    longest = 0
  for (const [i, b] of xy.entries()) {
    const a = xy.at(i - 1)!,
      d = distance(a, b)
    if (d > longest) {
      heading = Math.atan2(b.y - a.y, b.x - a.x)
      longest = d
    }
  }
  const p = center(xy)
  if (!inside(xy, p)) return
  const cos = Math.cos(heading),
    sin = Math.sin(heading)
  let w = 0,
    h = 0
  for (const q of xy) {
    const dx = q.x - p.x,
      dy = q.y - p.y
    w = Math.max(w, Math.abs(dx * cos + dy * sin))
    h = Math.max(h, Math.abs(dy * cos - dx * sin))
  }
  const fit = Math.min(1, Math.sqrt(area(xy) / (4 * w * h)))
  if (h > w) {
    ;[w, h] = [h, w]
    heading += Math.PI / 2
  }
  if (Math.cos(heading) < 0) heading += Math.PI
  return { p, w: w * fit, h: h * fit, heading }
}

export function drawLandmark(ctx: Context, zone: Zone, zoom: number) {
  const use = zone.use
  if (!labels[use] || zone.frontage) return false
  const site = frame(zone)
  if (!site || site.h < 24) return false
  const { p, w, h, heading } = site
  ctx.save()
  ctx.beginPath()
  for (const q of zone.polygon) ctx.lineTo(q.x, q.y)
  ctx.closePath()
  ctx.clip()
  ctx.fillStyle = roofs[use] + '36'
  ctx.fill()
  ctx.translate(p.x, p.y)
  ctx.rotate(heading)
  const detail = h * zoom > 42
  const rect = (x: number, y: number, width: number, height: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(x * w, y * h, width * w, height * h)
  }
  const roof = roofs[use]
  if (use === 'airport') {
    rect(-0.94, -0.78, 1.88, 0.12, '#a5b3bc')
    rect(-0.85, -0.49, 1.7, 0.045, '#c6d0d4')
    for (const x of [-0.84, -0.44, 0.42, 0.8]) rect(x, -0.68, 0.035, 0.21, '#b8c5cb')
    rect(-0.69, -0.27, 1.38, 0.99, '#d9e0e3')
    rect(-0.48, 0.48, 0.96, 0.17, '#95acba')
    for (const x of [-0.4, 0, 0.4]) {
      rect(x - 0.045, -0.13, 0.09, 0.64, '#95acba')
      if (detail)
        for (let i = 0; i < 4; i++) rect(x - 0.105, -0.13 + i * 0.14, 0.21, 0.04, '#95acba')
    }
    if (detail) {
      for (let i = -14; i <= 14; i++) rect(i * 0.06, -0.73, 0.026, 0.013, '#fff')
      for (const x of [-0.921, 0.869])
        for (let i = 0; i < 4; i++) rect(x, -0.76 + i * 0.023, 0.046, 0.013, '#fff')
    }
  } else if (use === 'stadium') {
    const ring = (rx: number, ry: number, color: string) => {
      ctx.beginPath()
      ctx.ellipse(0, 0, w * rx, h * ry, 0, 0, 2 * Math.PI)
      ctx.fillStyle = color
      ctx.fill()
    }
    ring(0.84, 0.85, '#abc1c3')
    ring(0.73, 0.73, '#dae3e3')
    ring(0.63, 0.61, '#c1d4c6')
    if (detail) {
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = Math.min(w, h) * 0.015
      ctx.strokeRect(-w * 0.47, -h * 0.34, w * 0.94, h * 0.68)
      ctx.strokeRect(0, -h * 0.34, 0, h * 0.68)
      ctx.beginPath()
      ctx.arc(0, 0, h * 0.1, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else if (use === 'school') {
    rect(-0.8, -0.72, 1.6, 0.29, roof)
    rect(-0.8, -0.46, 0.29, 1.04, roof)
    rect(-0.3, -0.16, 0.98, 0.82, '#c9d9c6')
    if (detail) rect(-0.17, 0.23, 0.72, 0.025, '#f9faf9')
  } else if (use === 'hospital') {
    rect(-0.7, -0.56, 0.28, 1.12, roof)
    rect(0.42, -0.56, 0.28, 1.12, roof)
    rect(-0.49, -0.16, 0.98, 0.32, roof)
    rect(-0.16, -0.81, 0.32, 0.35, '#bc746f')
    rect(-0.032, -0.78, 0.064, 0.29, '#fff')
    rect(-0.13, -0.67, 0.26, 0.075, '#fff')
  } else {
    ctx.fillStyle = '#dae6d8'
    ctx.fillRect(-w, -h, w * 2, h * 2)
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.044)
    ctx.strokeStyle = '#f7f8f3'
    ctx.beginPath()
    ctx.moveTo(-w, h * 0.9)
    ctx.bezierCurveTo(-w * 0.3, -h * 1.2, w * 0.1, h * 0.93, w, -h * 0.8)
    ctx.stroke()
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = i % 2 ? '#b9d2bb' : '#c4d9c3'
      ctx.beginPath()
      ctx.arc(
        w * 0.79 * Math.sin(i * 2.36),
        h * 0.79 * Math.cos(i * 3.51),
        h * (0.07 + 0.022 * (i % 4)),
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
  }
  ctx.restore()
  return true
}
