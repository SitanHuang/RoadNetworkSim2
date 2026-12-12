import { uses, type Use } from '../../core/model.ts'
import { el, metres } from '../html.ts'
import type { View } from '../view.ts'
import { colors, flows, speeds, type Context, type Overlays } from './drawing.ts'

function scaleInterval(z: number) {
  const step = 10 ** Math.floor(Math.log10(110 / z))
  return [5, 2, 1].find((n) => n * step * z <= 110)! * step
}

function legend(
  layer: View['layer'],
  { aggregate, zoning }: Overlays,
): readonly (readonly [string, string])[] {
  if (layer === 'speed') return speeds
  if (layer === 'flow') return flows
  if (aggregate)
    return [
      ['#d9a540', 'Queued ≥4%'],
      ['#da7027', '>18%'],
      ['#bd3a20', '>40% of directional storage'],
    ]
  if (zoning) return Object.entries(uses).map(([k, l]) => [colors[k as Use], l])
  return []
}

export function updateScale(v: View) {
  const z = v.zoom,
    d = scaleInterval(z)
  const scale = el('scale')
  const caption = metres(d)
  if (scale.textContent !== caption) {
    const label = document.createElement('span')
    label.textContent = caption
    scale.replaceChildren(label)
  }
  scale.style.width = d * z + 'px'
  el('extent').textContent =
    (v.width / z / 1000).toFixed(2) + ' × ' + (v.height / z / 1000).toFixed(2) + ' km'
}

export function updateGuides(v: View, layers: Overlays) {
  el('legend').replaceChildren(
    ...legend(v.layer, layers).map(([color, title]) => {
      const entry = document.createElement('span')
      const dot = document.createElement('i')
      dot.className = 'dot'
      dot.style.background = color
      entry.append(dot, title)
      return entry
    }),
  )
}

export function drawRulers(ctx: Context, v: View, ratio: number) {
  const z = v.zoom,
    d = scaleInterval(z)
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f1f3f5'
  ctx.fillRect(0, 0, v.width, 17)
  ctx.fillRect(0, 0, 20, v.height)
  ctx.strokeStyle = '#b8c1c6'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(20.5, v.height)
  ctx.lineTo(20.5, 16.5)
  ctx.lineTo(v.width, 16.5)
  ctx.stroke()
  ctx.font = '10px monospace'
  ctx.fillStyle = '#606b71'
  const start = v.world({ x: 0, y: 0 })
  const tick = d * z < 65 ? d * 2 : d
  for (const vertical of [false, true]) {
    const origin = vertical ? start.y : start.x
    const max = vertical ? v.height : v.width
    ctx.save()
    for (let j = Math.floor((origin * 5) / tick); (j * tick) / 5 < origin + max / z; j++) {
      const pos = Math.round(((j * tick) / 5 - origin) * z)
      if (pos < 24) continue
      const major = j % 5 === 0
      if (vertical) ctx.fillRect(major ? 14 : 17, pos, major ? 6 : 3, 1)
      else ctx.fillRect(pos, major ? 11 : 14, 1, major ? 5 : 2)
      if (!major) continue
      ctx.save()
      if (vertical) {
        ctx.translate(8, pos)
        ctx.rotate(-Math.PI / 2)
      } else ctx.translate(pos, 6)
      ctx.fillText(String(Math.round((j * tick) / 5)), 0, 0)
      ctx.restore()
    }
    ctx.restore()
  }
  ctx.fillText('m', 9, 7)
}
