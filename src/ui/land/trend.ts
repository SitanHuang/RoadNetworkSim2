import { clock, num, row } from '../html.ts'
import { signed } from '../growth.ts'

export function trend(
  title: string,
  samples: { time: number; value: number }[],
  colour: string,
  decimal = false,
) {
  const format = (n: number) => (decimal ? n.toFixed(1) : num(n))
  const change = samples.at(-1)!.value - samples[0].value
  const delta = decimal ? (change > 0 ? '+' : '') + format(change) : signed(change)
  const first = samples[0],
    last = samples.at(-1)!
  const values = samples.map((d) => d.value)
  const max = Math.max(...values),
    min = Math.min(...values)
  const x = (time: number) => 62 + (244 * (time - first.time)) / (last.time - first.time)
  const points = samples.map(
    (d) =>
      x(d.time).toFixed(1) +
      ',' +
      (min === max ? 29 : 51 - (44 * (d.value - min)) / (max - min)).toFixed(1),
  )
  const targets = samples.map((d, i) => {
    const start = i ? (x(samples[i - 1].time) + x(d.time)) / 2 : 62
    const end = i + 1 < samples.length ? (x(samples[i + 1].time) + x(d.time)) / 2 : 306
    return `<rect x="${start}" width="${end - start}" y="0" height="56"><title>${clock(d.time)} · ${format(d.value)} ${title.toLowerCase()}</title></rect>`
  })
  const axis =
    min === max
      ? `<text x="56" y="32">${format(min)}</text>`
      : `<text x="56" y="11">${format(max)}</text><text x="56" y="54">${format(min)}</text>`
  return `<div class="growth-trend">${row(title, delta + ' · ' + (last.time - first.time >= 86340 ? '24 h to ' : clock(first.time) + '–') + clock(last.time))}
    <svg viewBox="0 0 316 59" role="img" aria-label="${title}, ${format(first.value)} to ${format(last.value)}">
      ${axis}<path stroke="var(--line)" d="M62 7H306M62 29H306M62 51H306M62 7V51M184 7V51M306 7V51"/>
      <polyline fill="none" stroke="${colour}" stroke-width="1.6" points="${points.join(' ')}"/>
      ${targets.join('')}
    </svg></div>`
}
