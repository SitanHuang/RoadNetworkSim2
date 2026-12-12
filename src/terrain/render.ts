import type { TerrainData } from './model.ts'
import { grid } from './model.ts'

type Path = Pick<Path2D, 'moveTo' | 'lineTo' | 'closePath'>

// Follow the outer edges of each connected patch with water on the right.
// Joining edge midpoints also cuts the sharp corners of the source pixels.
export function shoreline(path: Path, water: Uint8Array, w: number, h: number) {
  const dx = [1, 0, -1, 0],
    dy = [0, 1, 0, -1]
  const visited = new Uint8Array(w * h)
  const wet = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && water[y * w + x]
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (!water[j * w + i]) continue
      for (let start = 0; start < 4; start++) {
        if (visited[j * w + i] & (1 << start) || wet(i + dy[start], j - dx[start])) continue
        let x = i,
          y = j,
          d = start,
          first = true
        do {
          visited[y * w + x] |= 1 << d
          const a = dx[d],
            b = dy[d],
            u = x + (1 + b) / 2,
            v = y + (1 - a) / 2
          if (first) path.moveTo(u, v)
          else path.lineTo(u, v)
          first = false
          if (!wet(x + a, y + b)) d = (d + 1) % 4
          else if (wet(x + a + b, y + b - a)) {
            x += a + b
            y += b - a
            d = (d + 3) % 4
          } else {
            x += a
            y += b
          }
        } while (x !== i || y !== j || d !== start)
        path.closePath()
      }
    }
}

// Marching squares in cell units. A saddle is split at the mean level.
export function contours(
  path: Path,
  heights: Float32Array,
  w: number,
  h: number,
  interval: number,
  x0 = 0,
  y0 = 0,
  span = Math.max(w, h),
) {
  const xs = new Float64Array(4),
    ys = new Float64Array(4)
  const x1 = Math.min(w - 1, x0 + span),
    y1 = Math.min(h - 1, y0 + span)
  for (let j = y0; j < y1; j++)
    for (let i = x0; i < x1; i++) {
      const k = j * w + i,
        a = heights[k],
        b = heights[k + 1],
        c = heights[k + w + 1],
        d = heights[k + w]
      const min = Math.min(a, b, c, d),
        max = Math.max(a, b, c, d)
      // Omit cliffs with more than four lines inside a single source cell.
      if (max - min > 4 * interval) continue
      const x = i + 0.5,
        y = j + 0.5
      for (let z = Math.ceil(min / interval) * interval; z < max; z += interval) {
        let n = 0
        if (a > z !== b > z) {
          xs[n] = x + (z - a) / (b - a)
          ys[n++] = y
        }
        if (b > z !== c > z) {
          xs[n] = x + 1
          ys[n++] = y + (z - b) / (c - b)
        }
        if (d > z !== c > z) {
          xs[n] = x + (z - d) / (c - d)
          ys[n++] = y + 1
        }
        if (a > z !== d > z) {
          xs[n] = x
          ys[n++] = y + (z - a) / (d - a)
        }
        const flip = n === 4 && a > z !== (a + b + c + d) / 4 > z
        path.moveTo(xs[0], ys[0])
        path.lineTo(xs[flip ? 3 : 1], ys[flip ? 3 : 1])
        if (n === 4) {
          path.moveTo(xs[2], ys[2])
          path.lineTo(xs[flip ? 1 : 3], ys[flip ? 1 : 3])
        }
      }
    }
}

function smooth(raw: Float32Array, w: number, h: number) {
  const temp = new Float32Array(raw.length),
    out = new Float32Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    const left = i % w ? i - 1 : i,
      right = i % w === w - 1 ? i : i + 1
    temp[i] = (raw[left] + 2 * raw[i] + raw[right]) / 4
  }
  for (let i = 0; i < raw.length; i++) {
    const top = i < w ? i : i - w,
      bottom = i + w < raw.length ? i + w : i
    out[i] = (temp[top] + 2 * temp[i] + temp[bottom]) / 4
  }
  return out
}

function hillshade(land: Float32Array, w: number, h: number, cell: number) {
  const shade = document.createElement('canvas')
  shade.width = w
  shade.height = h
  const ctx = shade.getContext('2d')!
  const pixels = ctx.createImageData(w, h)
  for (let i = 0; i < land.length; i++) {
    // Oblique light from the northwest. Limit the contrast on steep ground.
    const dx = land[i % w === w - 1 ? i : i + 1] - land[i % w ? i - 1 : i]
    const dy = land[i + w < land.length ? i + w : i] - land[i < w ? i : i - w]
    const tone = 246 + Math.min(9, 40 * Math.tanh((dx + dy) / cell))
    pixels.data[4 * i] = tone
    pixels.data[4 * i + 1] = tone + 1
    pixels.data[4 * i + 2] = tone - 2
    pixels.data[4 * i + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  return shade
}

const chunk = 96

function prepare(map: TerrainData) {
  const { cols: w, rows: h, cell } = map
  const { heights, water } = grid(map)
  const land = smooth(heights, w, h)
  const shade = hillshade(land, w, h, cell)
  const coast = new Path2D(),
    lines = []
  shoreline(coast, water, w, h)
  if (map.contour > 0)
    for (let j = 0; j < h; j += chunk)
      for (let i = 0; i < w; i += chunk) {
        const path = new Path2D()
        contours(path, land, w, h, map.contour, i, j, chunk)
        lines.push({ i, j, path })
      }
  const overview = document.createElement('canvas')
  overview.width = w * 2
  overview.height = h * 2
  const layer = overview.getContext('2d')!
  layer.scale(2, 2)
  layer.strokeStyle = '#7780704a'
  for (const part of lines) layer.stroke(part.path)
  layer.fillStyle = '#cfdfeb'
  layer.fill(coast, 'evenodd')
  layer.strokeStyle = '#83a5bc'
  layer.lineWidth = 0.5
  layer.stroke(coast)
  return { map, shade, coast, lines, overview }
}

// Cache only the current view. Undo history can retain dozens of past rasters.
let cached: ReturnType<typeof prepare> | undefined

export function drawTerrain(ctx: CanvasRenderingContext2D, map?: TerrainData, navigating = false) {
  if (!map) {
    cached = undefined
    return
  }
  if (cached?.map !== map) cached = prepare(map)
  const { shade, coast, lines, overview } = cached
  ctx.save()
  ctx.translate(map.x, map.y)
  ctx.scale(map.cell, map.cell)
  const { a: scale, e, f } = ctx.getTransform()
  ctx.globalAlpha = map.relief
  ctx.drawImage(shade, 0, 0)
  ctx.globalAlpha = 1
  ctx.lineWidth = 1 / scale
  ctx.lineCap = 'butt'
  if (scale <= 2 || (navigating && scale <= 6)) ctx.drawImage(overview, 0, 0, map.cols, map.rows)
  else {
    ctx.strokeStyle = '#7780704a'
    for (const { i, j, path } of lines) {
      if ((i + chunk + 1) * scale + e < 0 || (j + chunk + 1) * scale + f < 0) continue
      if (i * scale + e > ctx.canvas.width || j * scale + f > ctx.canvas.height) continue
      ctx.stroke(path)
    }
    ctx.fillStyle = '#cfdfeb'
    ctx.fill(coast, 'evenodd')
    ctx.strokeStyle = '#83a5bc'
    ctx.stroke(coast)
  }
  ctx.lineWidth = 0.75 / scale
  ctx.strokeStyle = '#959e9d75'
  ctx.strokeRect(0, 0, map.cols, map.rows)
  ctx.restore()
}
