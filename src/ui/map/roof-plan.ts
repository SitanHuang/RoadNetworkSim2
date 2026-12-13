import type { Zone } from '../../core/model.ts'

// The caller has already clipped the site and aligned x with the long side.
// Dimensions here are fractions of the half-width and half-depth of the roof.
export function drawRoofPlan(
  ctx: CanvasRenderingContext2D,
  zone: Zone,
  w: number,
  h: number,
  zoom: number,
) {
  const { kind, floors, coverage } = zone.building!
  const fraction = coverage / 100
  const courtyard = kind === 'courtyard'
  // Scale the outside of the block to allow for the garden in the centre.
  const garden = courtyard ? Math.min(0.48, Math.sqrt(1 - fraction / 0.9)) : 0
  const scale = Math.sqrt(fraction / (1 - garden * garden))
  const x = w * scale,
    y = h * scale
  const detail = y * zoom > 15
  const rect = (left: number, top: number, width: number, height: number, colour: string) => {
    ctx.fillStyle = colour
    ctx.fillRect(left * x, top * y, width * x, height * y)
  }
  const tree = (left: number, top: number) => {
    ctx.fillStyle = '#93b49a'
    ctx.beginPath()
    ctx.arc(left * x, top * y, Math.min(2.6, y * 0.13), 0, 2 * Math.PI)
    ctx.fill()
  }

  const offset = Math.min(h * 0.25, 0.65 + 0.45 * floors)
  ctx.fillStyle = '#45556733'
  ctx.fillRect(-x + offset, -y + offset, 2 * x, 2 * y)
  ctx.globalAlpha = 0.55 + 0.45 * (zone.occupied / zone.capacity)

  if (kind === 'tower') {
    rect(-1, -1, 2, 2, '#6b8ca3')
    rect(-0.94, -0.94, 1.88, 1.8, '#d2dfe4')
    rect(-0.72, -0.72, 1.44, 1.38, '#91afbf')
    rect(-0.51, -0.5, 1.02, 0.93, '#f3f6f7')
    rect(-0.4, -0.38, 0.8, 0.7, '#b6cbd6')
    if (detail) {
      for (const i of [-0.28, 0.02]) rect(i, -0.24, 0.24, 0.4, '#7897a9')
      for (const i of [-0.72, 0, 0.72]) tree(i, -1.25)
      rect(-0.32, 1, 0.64, 0.16, '#90a3ad')
    }
  } else if (kind === 'arcade') {
    rect(-1, -1, 2, 2, '#bd9569')
    rect(-0.97, -0.95, 1.94, 1.83, '#e2cfab')
    rect(-1, -0.3, 2, 0.6, '#fff8ea')
    rect(-1, -0.23, 2, 0.46, '#9dbfc6')
    if (detail) {
      for (let i = -4; i <= 4; i++) {
        rect(i * 0.21, -0.23, 0.024, 0.46, '#e8f1ef')
        for (const edge of [-1, 0.85]) rect(i * 0.21, edge, 0.12, 0.15, '#fcf0d7')
      }
    }
  } else {
    rect(-1, -1, 2, 2, '#87a199')
    rect(-0.94, -0.94, 1.88, 1.82, '#d7e2db')
    rect(-garden, -garden, 2 * garden, 2 * garden, '#b8d1aa')
    if (detail) {
      rect(-0.06, -garden, 0.12, garden + 1, '#edece4')
      rect(-garden, -0.06, 2 * garden, 0.12, '#edece4')
      for (const i of [-1, 1]) {
        rect(i * 0.68 - 0.12, -0.82, 0.24, 1.54, '#adc2bc')
        for (const j of [-1, 1]) tree(i * garden * 0.56, j * garden * 0.56)
      }
    }
  }
}
