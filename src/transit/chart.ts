import { clock } from '../ui/html.ts'
import { block } from './components.ts'
import { modes, type Mode, type TransitFrame } from './model.ts'

export function chart(frame: TransitFrame, mode?: Mode) {
  const history = mode
    ? frame.history.flatMap(({ time, byMode }) => (byMode ? [{ time, ...byMode[mode] }] : []))
    : frame.history
  if (mode && !history.length)
    return block(
      modes[mode] + ' · 5 min intervals',
      '<section>Mode counts start with the next recorded interval.</section>',
    )
  if (!history.length) return ''
  const maximum = Math.max(10, ...history.flatMap((b) => [b.boarded, b.waiting, b.denied]))
  const scale = Math.ceil(maximum / 10) * 10
  const y = (value: number) => 85 - (74 * value) / scale
  const bins = history.length <= 6 ? 6 : history.length <= 12 ? 12 : history.length <= 24 ? 24 : 36
  const step = 252 / bins,
    width = Math.min(20, step * 0.72)
  const x = (i: number) => 33 + (bins - history.length + i + 0.5) * step
  const grid = [0, 0.5, 1]
    .map(
      (f) => `<path stroke="#d9dfe2" d="M33 ${y(scale * f)}H288"/>
    <text x="29" y="${y(scale * f) + 3}" text-anchor="end">${scale * f}</text>`,
    )
    .join('')
  const bars = history
    .map(
      (
        b,
        i,
      ) => `<g><title>${clock(b.time)} · ${b.boarded} boardings · ${b.waiting} waiting at start · ${b.denied} denied boardings</title>
    <rect x="${x(i) - width / 2}" y="${y(b.boarded)}" width="${width}" height="${85 - y(b.boarded)}" fill="#4a758b"/>
    <rect x="${x(i) - step / 2}" y="11" width="${step}" height="74" fill="transparent"/>
    ${b.denied ? `<circle cx="${x(i)}" cy="${y(b.denied)}" r="1.9" fill="#b94c27"/>` : ''}</g>`,
    )
    .join('')
  const points = history.map((b, i) => x(i) + ',' + y(b.waiting)).join(' ')
  const line =
    history.length === 1
      ? `<circle cx="${x(0)}" cy="${y(history[0].waiting)}" r="1.9" fill="#15242c"/>`
      : `<polyline points="${points}" fill="none" stroke="#15242c" stroke-width="1.3"/>`
  const axis = [0, bins / 3, (2 * bins) / 3, bins - 1]
    .map(
      (i) =>
        `<text x="${33 + (i + 0.5) * step}" y="99" text-anchor="middle">${clock(history.at(-1)!.time + 86400 - (bins - 1 - i) * 300)}</text>`,
    )
    .join('')
  return block(
    (mode ? modes[mode] : 'All lines') + ' · 5 min intervals',
    `<div class="plots">
    <svg class="tx-plot" style="font:10.5px var(--mono);fill:#3c4448;display:block;filter:var(--drawing,none)" viewBox="0 0 302 104" width="100%" role="img" aria-label="Boardings, passengers waiting at the start of the interval and denied boardings">
      ${grid}${bars}<g pointer-events="none">${line}</g>${axis}
    </svg><div class="line" style="font-size:11px;justify-content:space-around"><span>▮ Boardings</span><span>— Waiting at start</span><span class="bad">● Denied</span></div>
    </div>`,
  )
}
