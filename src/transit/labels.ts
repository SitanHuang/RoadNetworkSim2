import type { View } from '../ui/view.ts'

export type LabelBox = { x: number; y: number; half: number }

export interface StationLabel {
  x: number
  y: number
  text: string
  queue: number
  priority: number
}

// Coordinates are in pixels relative to the centre of the viewport. Place
// interchanges and termini before local names and keep the station dots clear.
export function stationLabels(
  ctx: CanvasRenderingContext2D,
  v: View,
  stations: StationLabel[],
  reserved?: LabelBox[],
) {
  const occupied = stations.map((s) => ({ x: s.x, y: s.y, half: 6 }))
  if (reserved) occupied.push(...reserved)
  const overview = v.zoom < 0.065 && stations.length > 30
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 3
  ctx.strokeStyle = '#fffffff0'
  for (const station of stations.sort((a, b) => b.priority - a.priority)) {
    const { x, y, text, queue, priority } = station
    if (priority < 0) continue
    ctx.font =
      priority > 0 ? '600 11px "Segoe UI",Arial,sans-serif' : '11px "Segoe UI",Arial,sans-serif'
    const half = ctx.measureText(text).width / 2 + 3
    const dx = half + 6
    const options = [
      [x + dx, y],
      [x - dx, y],
      [x, y - 15],
      [x, y + 15],
      [x + dx, y - 14],
      [x - dx, y - 14],
    ]
    for (const [cx, cy] of options) {
      if (Math.abs(cx) + half > v.width / 2 - 16 || Math.abs(cy) > v.height / 2 - 24) continue
      if (occupied.some((b) => Math.abs(b.x - cx) < b.half + half && Math.abs(b.y - cy) < 14))
        continue
      ctx.fillStyle = queue >= 100 ? '#a03e15' : '#132833'
      ctx.strokeText(text, cx, cy)
      ctx.fillText(text, cx, cy)
      occupied.push({ x: cx, y: cy, half: half + (overview ? 15 : 4) })
      break
    }
  }
}
