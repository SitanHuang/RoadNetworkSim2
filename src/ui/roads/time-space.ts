import { bandwidth, greenWindow, type Stage } from '../../junctions/progression.ts'

const left = 160,
  right = 950,
  top = 32,
  bottom = 205
const seconds = (n: number) => Number(n.toFixed(1)) + ' s'

// Labels need their own positions when two signals are only a few metres apart.
function labelRows(positions: number[]) {
  const step = 19
  const rows = [...positions]
  for (let i = 1; i < rows.length; i++) rows[i] = Math.max(rows[i], rows[i - 1] + step)
  rows[rows.length - 1] = bottom
  for (let i = rows.length - 2; i >= 0; i--) rows[i] = Math.min(rows[i], rows[i + 1] - step)
  return rows
}

export function timeSpace(route: Stage[], offsets: Map<number, number>) {
  const cycle = route[0].edge.to.cycle
  const last = route.at(-1)!
  const { origin, start, width } = bandwidth(route, offsets)
  const duration = last.seconds + 1.5 * cycle
  const x = (time: number) => left + ((right - left) * (time + cycle / 4)) / duration
  const ys = route.map((s) => top + ((bottom - top) * s.metres) / last.metres)
  const labels = labelRows(ys)
  const grid = []
  const rows = []
  const step =
    [5, 10, 15, 20, 30, 60, 90, 120, 180, 240, 300, 600].find((v) => v >= duration / 13) ??
    Math.ceil(duration / 10)
  for (let t = 0; t <= duration - cycle / 4; t += step) {
    grid.push(
      `<path d="M${x(t)} 22V216" stroke="var(--line)"/><text x="${x(t)}" y="13" text-anchor="middle">${t}</text>`,
    )
  }
  const launch = width ? start + width / 2 : greenWindow(route[0].edge).duration / 2
  for (const [i, s] of route.entries()) {
    const y = ys[i]
    const window = greenWindow(s.edge, offsets)
    const green = []
    const phase = window.start - origin
    const arrival = launch + s.seconds
    const passes = (((arrival - phase) % cycle) + cycle) % cycle < window.duration
    for (let t = phase - 2 * cycle; t < duration; t += cycle) {
      const a = Math.max(left, x(t)),
        b = Math.min(right, x(t + window.duration))
      if (b > a) green.push(`M${a} ${y}H${b}`)
    }
    rows.push(`<g>
      <text x="0" y="${labels[i] + 4}">J${s.edge.to.id}</text>
      <text x="116" text-anchor="end" y="${labels[i] + 4}">${Math.round(s.metres)} m</text>
      <path d="M122 ${labels[i]}L${left} ${y}" stroke="var(--rule)"/>
      <path d="M${left} ${y}H${right}" stroke="var(--timing-red)" stroke-width="5"/>
      <path d="${green.join(' ')}" stroke="var(--timing-green)" stroke-width="6"/>
      <circle cx="${x(arrival)}" cy="${y}" r="4.2" stroke="var(--paper)" stroke-width="1.5" fill="${passes ? 'var(--accent)' : 'var(--alert)'}"><title>J${s.edge.to.id} · ${seconds(arrival)} · ${passes ? 'Green' : 'Stop'}</title></circle>
    </g>`)
  }
  const trace = (d: number) => route.map((s, i) => x(s.seconds + d) + ',' + ys[i])
  const band = width
    ? `<polygon points="${trace(start)
        .concat(trace(start + width).reverse())
        .join(' ')}" fill="var(--accent)" opacity=".18"/>`
    : ''
  return `<svg class="time-space" viewBox="0 0 970 223" role="img" aria-label="Signal phases by distance and seconds from first green">
    <text y="13">Travel ↓</text>${grid.join('')}${band}
    <polyline points="${trace(launch).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2" ${width ? '' : 'stroke-dasharray="5 3"'}/>
    ${rows.join('')}</svg>`
}

export function windowLabel(route: Stage[] | undefined, offsets: Map<number, number>) {
  if (!route) return 'Unavailable'
  const before = bandwidth(route),
    after = bandwidth(route, offsets)
  return seconds(before.width) + ' → ' + seconds(after.width)
}
