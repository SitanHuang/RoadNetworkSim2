import type { Context } from './drawing.ts'

// The work apron, warehouse and container stacks share the parcel's long axis.
// The queue is drawn in separate rows from the permanent equipment.
export function drawYard(
  ctx: Context,
  rail: boolean,
  w: number,
  h: number,
  zoom: number,
  waiting: number,
) {
  const rect = (x: number, y: number, width: number, depth: number, ink: string) => {
    ctx.fillStyle = ink
    ctx.fillRect(x * w, y * h, width * w, depth * h)
  }
  rect(-1, -1, 2, 2, '#c2cacf')
  rect(-0.94, -0.86, 0.61, 1.68, '#74828a')
  rect(-0.94, -0.86, 0.57, 1.62, '#e6eaec')
  rect(-0.7, -0.86, 0.06, 1.62, '#aab7bc')
  const tracks = rail ? 3 : 1
  for (let i = 0; i < tracks; i++) {
    rect(-0.23, -0.84 + i * 0.18, 1.16, 0.06, '#506572')
    rect(-0.23, -0.815 + i * 0.18, 1.16, 0.01, '#eef2f0')
  }
  for (const x of [-0.18, 0.72]) {
    rect(x, -0.9, 0.05, rail ? 0.74 : 1.55, '#ad753e')
    rect(x - 0.04, -0.6, 0.13, 0.12, '#ecc284')
  }
  const palette = ['#8f5140', '#457281', '#9c844d', '#65786d']
  for (let i = 0; i < Math.min(waiting, 40); i++) {
    const column = i % 8
    rect(
      -0.26 + column * 0.15,
      -0.1 + Math.floor(i / 8) * 0.2,
      0.13,
      0.14,
      palette[(i + Math.floor(i / 8)) % 4],
    )
  }
  if (zoom * h >= 16) for (let i = 0; i < 6; i++) rect(-0.4, -0.8 + i * 0.26, 0.08, 0.12, '#5a6b74')
}
