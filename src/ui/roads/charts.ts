import type { Game } from '../../city/game.ts'
import { btn, clock } from '../html.ts'
import { series, type Reading } from './history.ts'

const fields = { exits: 'Exits per minute', queue: 'Queued vehicles', kmh: 'Mean speed (km/h)' }
type DirectionSeries = { label: string; samples: (Reading | undefined)[] }

function chart(
  rows: DirectionSeries[],
  field: keyof typeof fields,
  last: number,
  interval: number,
) {
  const count = rows[0].samples.length
  let max = 2
  for (const row of rows) for (const point of row.samples) max = Math.max(max, point?.[field] ?? 0)
  const step = 10 ** Math.floor(Math.log10(max / 2))
  const middle = Math.ceil(max / (2 * step)) * step
  const x = (i: number) => (30 + (250 * i) / Math.max(1, count - 1)).toFixed(1)
  const y = (n: number) => Math.round((55 - (25 * n) / middle) * 10) / 10
  const horizontal = [0, middle, 2 * middle].map(
    (n) => `<path d="M30 ${y(n)}H280"/><text x="25" y="${y(n) + 3}" text-anchor="end">${n}</text>`,
  )
  const ticks = [0]
  if (count > 4) ticks.push(Math.floor(count / 2))
  if (count > 1) ticks.push(count - 1)
  const end = Math.ceil(last / interval) * interval
  const vertical = ticks.map(
    (i) =>
      `<path d="M${x(i)} 5V55"/><text x="${x(i)}" y="69" text-anchor="middle">${clock(i === count - 1 ? last : end - (count - 1 - i) * interval)}</text>`,
  )
  const paths = rows.map(({ samples }, index) => {
    let path = '',
      join = false
    const dots = []
    for (const [i, p] of samples.entries()) {
      const value = p?.[field]
      if (!p || value === undefined) {
        join = false
        continue
      }
      if (count <= 30 || (!join && samples[i + 1]?.[field] === undefined))
        dots.push(`<circle cx="${x(i)}" cy="${y(value)}" r="1.7"/>`)
      path += (join ? 'L' : 'M') + x(i) + ' ' + y(value)
      join = true
    }
    return `<g class="trace-${index}"><path d="${path}"/>${dots.join('')}</g>`
  })
  const width = 250 / Math.max(1, count - 1)
  const values = rows[0].samples.map((_, i) => {
    const lines = rows.flatMap(({ label, samples }) => {
      const point = samples[i],
        value = point?.[field]
      return point && value !== undefined
        ? [label + ' · ' + clock(point.time) + ' · ' + Math.round(value * 10) / 10]
        : []
    })
    if (!lines.length) return ''
    const left = count === 1 ? 30 : Number(x(i)) - width / 2
    return `<rect x="${left.toFixed(1)}" y="5" width="${width.toFixed(2)}" height="50" fill="transparent"><title>${lines.join('\n')}</title></rect>`
  })
  const title = fields[field]
  return `<div class="road-chart">${title}
    <svg viewBox="0 0 300 73" role="img" aria-label="${title} over the selected period">
      <g class="grid">${horizontal.join('')}${vertical.join('')}</g>${paths.join('')}${values.join('')}
    </svg></div>`
}

export function roadWindowButtons(minutes: number) {
  const buttons = [15, 30, 60, 180, 360, 720, 1440].map((n) =>
    btn(
      'road-window/' + n,
      n < 60 ? n + 'm' : n / 60 + 'h',
      minutes === n ? 'on' : '',
      'Show up to ' + n + ' minutes of road measurements',
    ),
  )
  return `<div class="road-windows" role="group" aria-label="Road history period">${buttons.join('')}</div>`
}

export function historyCharts(
  game: Game,
  directions: { id: number; label: string }[],
  minutes: number,
) {
  const buttons = roadWindowButtons(minutes)
  const rows = directions.map(({ id, label }) => ({ label, samples: series(game, id, minutes) }))
  const last = rows.flatMap((r) => r.samples).findLast((s) => !!s)
  if (!last)
    return (
      buttons +
      '<p>No readings for this section yet. Resume the simulation until the next minute.</p>'
    )
  const step = minutes > 180 ? 15 : 1
  const labels = rows.map(({ label }, i) => `<span class="trace-${i}">${label}</span>`)
  return `${buttons}<div class="road-legend">${labels.join('')}<span>${step} min ${step === 1 ? 'samples' : 'means'}</span></div>
    ${chart(rows, 'queue', last.time, step * 60)}${chart(rows, 'exits', last.time, step * 60)}${chart(rows, 'kmh', last.time, step * 60)}`
}
