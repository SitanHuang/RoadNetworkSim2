import {
  districtModes,
  type DistrictMode,
  type DistrictTrips,
  type JourneyScope,
} from '../core/district-trips.ts'
import { clock, esc, num, tabs } from './html.ts'
import { modeLabels } from './mode-table.ts'

export type JourneyMode = DistrictMode | 'all' | 'share'
type Series = ReturnType<DistrictTrips['citywide']>
type Counts = Series['totals']

const scopes: Record<JourneyScope, string> = {
  all: 'All',
  internal: 'Internal',
  inbound: 'Inbound',
  outbound: 'Outbound',
  through: 'Through',
}
const endpoints: Record<JourneyScope, string> = {
  all: 'All zone and gateway pairs',
  internal: 'Zone → zone',
  inbound: 'Gateway → zone',
  outbound: 'Zone → gateway',
  through: 'Gateway → gateway',
}

const inks: Record<DistrictMode, string> = {
  car: '#365b80',
  taxi: '#eeb633',
  truck: '#914626',
  service: '#929ba5',
  bus: '#717d21',
  walk: '#37a478',
  scheduledBus: '#e75d38',
  metro: '#29accb',
  rail: '#594798',
  mixed: '#ad4381',
}

const markings: Partial<Record<DistrictMode, string>> = {
  truck: 'M0 3H6',
  bus: 'M3 0V6',
  rail: 'M-1 -1L7 7',
  mixed: 'M-1 7L7 -1',
}

function paint(mode: DistrictMode) {
  return markings[mode] ? 'url(#journey-' + mode + ')' : inks[mode]
}

function patterns() {
  return Object.entries(markings)
    .map(
      ([
        mode,
        path,
      ]) => `<pattern id="journey-${mode}" width="6" height="6" patternUnits="userSpaceOnUse">
 <rect width="6" height="6" fill="${inks[mode as DistrictMode]}"/>
 <path d="${path}" stroke="white" stroke-opacity=".48" stroke-width="1.2"/></pattern>`,
    )
    .join('')
}

// The legend and the plot share one mode identifier. Only the active
// series is outlined, so a thin segment keeps its area in the stack.
export function bindJourneyHighlight(root: HTMLElement) {
  function highlight(event: Event) {
    const target = event.target as Element
    const layout = target.closest<HTMLElement>('.journey-layout')
    if (!layout) return
    const source =
      layout.querySelector<HTMLElement>('[data-journey]:hover') ??
      layout.querySelector<HTMLElement>('button[data-journey]:focus-visible')
    const mode = source?.dataset.journey
    if (mode === layout.dataset.highlight) return
    if (mode) layout.dataset.highlight = mode
    else delete layout.dataset.highlight
    for (const item of layout.querySelectorAll<HTMLElement>('[data-journey]')) {
      item.classList.toggle('highlight', item.dataset.journey === mode)
    }
  }
  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout'])
    root.addEventListener(event, highlight)
}

function total(counts: Counts) {
  return districtModes.reduce((sum, mode) => sum + counts[mode], 0)
}

function percent(n: number, sum: number) {
  if (!sum) return '—'
  const share = (100 * n) / sum
  if (share > 0 && share < 0.1) return '<0.1%'
  if (share < 100 && share > 99.9) return '>99.9%'
  return share.toFixed(1) + '%'
}

function legend(counts: Counts, selected: JourneyMode) {
  const sum = total(counts)
  const value = (text: string) =>
    `<span><span data-period>${esc(text)}</span><span data-interval></span></span>`
  const cells = (n: number) => value(num(n)) + value(percent(n, sum))
  const rows = districtModes
    .map((mode) => {
      const label = modeLabels[mode]
      return `<button data-journey="${mode}" data-action="journey-mode/${mode}" aria-pressed="${mode === selected}" title="Plot ${label} journeys">
      <span><svg width="16" height="12" aria-hidden="true"><rect width="16" height="12" fill="${paint(mode)}"/></svg>${label}</span>${cells(counts[mode])}</button>`
    })
    .join('')
  return `<div class="journey-key">
    <div>${value('Full period')}<span>Journeys</span><span>Share</span></div>
    ${rows}
    <div><span>Total</span>${cells(sum)}</div>
  </div>`
}

function ticks(peak: number) {
  const power = 10 ** Math.max(0, Math.floor(Math.log10(peak / 4)))
  return [1, 2, 5, 10].find((n) => n * power >= peak / 4)! * power
}

function bars({ bins }: Series, selection: JourneyMode) {
  const share = selection === 'share'
  const modes: readonly DistrictMode[] = share || selection === 'all' ? districtModes : [selection]
  const peak = Math.max(
    1,
    ...bins.map(({ counts }) => modes.reduce((sum, m) => sum + counts[m], 0)),
  )
  const step = share ? 25 : ticks(peak)
  const high = share ? 100 : Math.max(step * 2, Math.ceil(peak / step) * step)
  const left = 56,
    right = 644,
    top = 10,
    bottom = 204
  const width = (right - left) / bins.length
  const y = (n: number) => bottom - (n / high) * (bottom - top)
  let svg = ''
  for (let n = 0; n <= high; n += step) {
    svg += `<path d="M${left} ${y(n)}H${right}" stroke="var(--line)"/>
      <text x="${left - 7}" y="${y(n) + 4}" text-anchor="end">${num(n)}${share ? '%' : ''}</text>`
  }
  const skip = Math.ceil(bins.length / 8)
  const barWidth = Math.min(48, width * 0.84)
  for (const [i, { since, until, counts }] of bins.entries()) {
    const x = left + i * width
    const sum = total(counts)
    let stack = 0
    let segments = ''
    for (const mode of modes) {
      if (!counts[mode]) continue
      const base = y(stack)
      stack += share ? (100 * counts[mode]) / sum : counts[mode]
      const edge = y(stack)
      segments += `<rect class="journey-segment" data-journey="${mode}" x="${x + (width - barWidth) / 2}" y="${edge}" width="${barWidth}" height="${base - edge}" fill="${paint(mode)}"><title>${modeLabels[mode]} · ${num(counts[mode])} · ${esc(percent(counts[mode], sum))}</title></rect>`
    }
    svg += `<g data-counts="${districtModes.map((mode) => counts[mode]).join(' ')}" data-span="${clock(since)}–${clock(until)}">
      <rect class="journey-cursor" x="${x}" y="${top}" width="${width}" height="${bottom - top}"/>${segments}</g>`
    if (i % skip === 0 && bins.length - i >= skip)
      svg += `<text x="${x}" y="222" text-anchor="middle">${clock(since)}</text>`
  }
  return `<svg class="plot journey-plot" viewBox="0 0 670 228" role="img" aria-label="Completed journeys by arrival time">
    <defs>${patterns()}</defs>${svg}<text x="${right}" y="222" text-anchor="middle">${clock(bins.at(-1)!.until)}</text></svg>`
}

export function trackJourney(plot: SVGSVGElement) {
  const bar = plot.querySelector<SVGGElement>('g[data-counts]:hover')
  if (!bar || plot.dataset.span === bar.dataset.span) return
  plot.dataset.span = bar.dataset.span
  const counts = bar.dataset.counts!.split(' ').map(Number)
  const sum = counts.reduce((n, count) => n + count, 0)
  const fields = plot.closest('.journey-panel')!.querySelectorAll('[data-interval]')
  fields[0].textContent = bar.dataset.span!
  const values = [
    bar.dataset.span!,
    ...counts.concat(sum).flatMap((n) => [num(n), percent(n, sum)]),
  ]
  fields.forEach((field, i) => (field.textContent = values[i]))
}

export function journeyPlot(
  trips: DistrictTrips,
  minutes: number,
  selected: JourneyMode,
  scope: JourneyScope = 'all',
) {
  const heading = '<h3>Completed journeys by mode</h3>'
  const duration = Math.min(minutes, trips.minutesFor(scope))
  const filter = `<div class="row journey-scope">${tabs('journey-scope', scopes, scope)}
    <span>${endpoints[scope]}</span></div>`
  const missing =
    duration < Math.min(minutes, trips.recordedMinutes)
      ? '<p>Earlier gateway counts in this save lack paired endpoints. Select All to include those minutes.</p>'
      : ''
  if (!duration)
    return `<section class="journey-panel"><div class="row">${heading}</div>${filter}${missing || '<p>Journey counts start at the next full minute.</p>'}</section>`
  const interval = duration <= 60 ? 1 : duration <= 180 ? 5 : duration <= 720 ? 15 : 60
  const series = trips.citywide(minutes, interval, scope)
  const { since, until, bins, totals } = series
  const first = bins[0].until - since
  const measured = duration < 1 ? '&lt;1' : +duration.toFixed(1)
  const coverage = `${duration < minutes ? measured + ' of ' : ''}${minutes} min recorded`
  const partial = first < interval * 60 ? ' · partial first interval' : ''
  const title =
    selected === 'all' ? 'All modes' : selected === 'share' ? 'Mode share' : modeLabels[selected]
  return `<section class="journey-panel">
    <div class="row">${heading}<span class="mono">${clock(since)}–${clock(until)} · ${coverage}</span></div>
    ${filter}${missing}
    <div class="journey-layout"><div>
      <div class="row">${tabs('journey-mode', { all: 'All modes', share: 'Share' }, selected)}
        <span>${title} · ${interval} min bars${partial}</span></div>
      <div class="plots">${bars(series, selected)}</div>
    </div>${legend(totals, selected)}</div>
    <p>Hover over a mode to trace it across intervals or select it to plot it alone. Hover over a bar for interval totals. Each journey counts once on arrival. Mixed includes park and ride and transfers between modes.</p>
  </section>`
}
