import type { Game } from '../../city/game.ts'
import { firstRoadMinute, history } from '../../city/road-history.ts'
import { arrivalProfile } from '../../junctions/arrival-profile.ts'
import type { Edge } from '../../core/routes.ts'
import { esc, num } from '../html.ts'
import { bearing } from './direction.ts'

const left = 124
const width = 670
const height = 54
const percentage = (n: number, total: number) =>
  total ? ((100 * n) / total).toFixed(1) + '%' : '—'

export function arrivalPlot(
  game: Game,
  edges: Edge[],
  minutes: number,
  offsets: ReadonlyMap<number, number>,
  junction = false,
) {
  const log = history(game)
  const first = firstRoadMinute(game, minutes)
  const cycle = edges[0].to.cycle
  const lead = Math.floor(cycle / 4)
  const x = (t: number) => left + (t * width) / cycle
  const bottom = 26 + edges.length * height
  const step = cycle > 150 ? 20 : cycle > 75 ? 10 : 5
  const grid = []
  for (let t = -Math.floor(lead / step) * step; t < cycle - lead; t += step) {
    const at = x(t + lead)
    grid.push(
      `<path d="M${at} 22V${bottom}" stroke="${t === 0 ? 'var(--rule)' : 'var(--line)'}"/><text x="${at}" y="14" text-anchor="middle">${t}</text>`,
    )
  }
  const rows = edges.map((edge, i) => {
    const name = edge.road.name || 'Road ' + edge.road.id
    const title = junction ? bearing(edge) + ' · ' + name : 'J' + edge.to.id
    const label = title.length > 16 ? title.slice(0, 15) + '…' : title
    const start = Math.max(first, log.directions.get(edge.id)?.first ?? first)
    const times = log.constraints.arrivalTimes(edge.id, start, log.minute)
    const { bins, currentStart, draftStart, current, draft, duration } = arrivalProfile(
      edge,
      times,
      offsets,
    )
    const peak = Math.max(1, ...bins)
    const bars = []
    for (const [t, n] of bins.entries()) {
      if (!n) continue
      const h = (30 * n) / peak
      const label = t - lead
      bars.push(
        `<rect x="${x(t)}" y="${30 - h}" width="${width / cycle - 0.8}" height="${h}" fill="var(--accent)"><title>J${edge.to.id} · ${label} to ${label + 1} s · ${num(n)} arrivals</title></rect>`,
      )
    }
    function strip(at: number, y: number) {
      const end = at + duration
      const wrap = end > cycle ? 'M' + left + ' ' + y + 'H' + x(end - cycle) : ''
      return `<path d="M${left} ${y}h${width}" stroke="var(--timing-red)" stroke-width="4"/><path d="M${x(at)} ${y}H${x(Math.min(cycle, end))}${wrap}" stroke="var(--timing-green)" stroke-width="5"/>`
    }
    return `<g transform="translate(0,${26 + i * height})">
      <text y="17">${esc(label)}<title>${esc(title)} from J${edge.from.id}</title></text><text y="38">${num(times.length)} arrivals</text>
      ${bars.join('')}${strip(currentStart, 35)}${strip(draftStart, 43)}
      <text x="880" y="27" text-anchor="end">${percentage(current, times.length)}</text>
      <text x="960" y="27" text-anchor="end" fill="var(--accent)">${percentage(draft, times.length)}</text>
    </g>`
  })
  return `<svg class="time-space arrival-plot" viewBox="0 0 970 ${bottom + 2}" role="img" aria-label="Arrivals per second relative to the current green at each junction">
    <text y="14">Seconds</text><text x="880" y="14" text-anchor="end">Current</text><text x="960" y="14" text-anchor="end">Draft</text>
    ${grid.join('')}${rows.join('')}</svg>
    <div class="timing-key"><span>0 s · current green begins</span><span class="go">Green</span><span class="stop">Red or clearance</span><span>Upper strip · current</span><span>Lower strip · draft</span></div>
    <p>Each row has its own scale. Hover for counts per second. The plot replays the same arrivals rounded to 0.2 s under current and draft timings. The table uses unrounded times and the settings in effect at detection.</p>`
}
