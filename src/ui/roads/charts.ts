import type { Game } from '../../city/game.ts'
import { clock } from '../html.ts'
import { series, type Reading } from './history.ts'

const fields = { exits: 'Exits per minute', queue: 'Queued vehicles', kmh: 'Mean speed (km/h)' }
type DirectionSeries = { label: string; samples: (Reading | undefined)[] }

function chart(rows: DirectionSeries[], field: keyof typeof fields, last: number) {
  const count = rows[0].samples.length
  let max = 2
  for (const row of rows) for (const point of row.samples) max = Math.max(max, point?.[field] ?? 0)
  const step = 10 ** Math.floor(Math.log10(max / 2))
  const middle = Math.ceil(max / (2 * step)) * step
  const x = (i: number) => 30 + (250 * i) / Math.max(1, count - 1)
  const y = (n: number) => 55 - (25 * n) / middle
  const horizontal = [0, middle, 2 * middle].map(
    (n) => `<path d="M30 ${y(n)}H280"/><text x="25" y="${y(n) + 3}" text-anchor="end">${n}</text>`,
  )
  const ticks = [0]
  if (count > 4) ticks.push(Math.floor(count / 2))
  if (count > 1) ticks.push(count - 1)
  const vertical = ticks.map(
    (i) =>
      `<path d="M${x(i)} 5V55"/><text x="${x(i)}" y="69" text-anchor="middle">${clock(last - (count - 1 - i) * 60)}</text>`,
  )
  const paths = rows.map(({ label, samples }, index) => {
    let path = '',
      join = false
    const dots = []
    for (const [i, p] of samples.entries()) {
      const value = p?.[field]
      if (!p || value === undefined) {
        join = false
        continue
      }
      path += (join ? 'L' : 'M') + x(i) + ' ' + y(value)
      join = true
      dots.push(
        `<circle cx="${x(i)}" cy="${y(value)}" r="2"><title>${label} · ${clock(p.time)} · ${value}</title></circle>`,
      )
    }
    return `<g class="trace-${index}"><path d="${path}"/>${dots.join('')}</g>`
  })
  const title = fields[field]
  return `<div class="road-chart">${title}
    <svg viewBox="0 0 300 73" role="img" aria-label="${title} since load">
      <g class="grid">${horizontal.join('')}${vertical.join('')}</g>${paths.join('')}
    </svg></div>`
}

export function historyCharts(game: Game, directions: { id: number; label: string }[]) {
  const rows = directions.map(({ id, label }) => ({ label, samples: series(game, id) }))
  const last = rows.flatMap((r) => r.samples).findLast((s) => !!s)
  if (!last)
    return '<p>History starts at the first full minute after loading. Resume the simulation to record a sample.</p>'
  const labels = rows.map(({ label }, i) => `<span class="trace-${i}">${label}</span>`)
  return `<div class="road-legend">${labels.join('')}<span>Since load · 30 min max</span></div>
    ${chart(rows, 'queue', last.time)}${chart(rows, 'exits', last.time)}${chart(rows, 'kmh', last.time)}`
}
