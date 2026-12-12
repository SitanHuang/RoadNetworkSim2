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
  all: 'All district and gateway pairs',
  internal: 'District → district',
  inbound: 'Gateway → district',
  outbound: 'District → gateway',
  through: 'Gateway → gateway',
}

const inks: Record<DistrictMode, string> = {
  car: '#54789a',
  taxi: '#d69d3d',
  truck: '#a76a51',
  service: '#9da8ae',
  bus: '#798645',
  walk: '#62aa90',
  scheduledBus: '#d67360',
  metro: '#458fa4',
  rail: '#8475a3',
  mixed: '#b86a89',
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
      return `<button data-action="journey-mode/${mode}" aria-pressed="${mode === selected}" title="Plot ${label} journeys">
      <span><i style="background:${inks[mode]}"></i>${label}</span>${cells(counts[mode])}</button>`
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
      segments += `<rect class="journey-segment" x="${x + (width - barWidth) / 2}" y="${edge}" width="${barWidth}" height="${base - edge}" fill="${inks[mode]}"/>`
    }
    svg += `<g data-counts="${districtModes.map((mode) => counts[mode]).join(' ')}" data-span="${clock(since)}–${clock(until)}">
      <rect class="journey-cursor" x="${x}" y="${top}" width="${width}" height="${bottom - top}"/>${segments}</g>`
    if (i % skip === 0 && bins.length - i >= skip)
      svg += `<text x="${x}" y="222" text-anchor="middle">${clock(since)}</text>`
  }
  return `<svg class="plot journey-plot" viewBox="0 0 670 228" role="img" aria-label="Completed journeys by arrival time">
    ${svg}<text x="${right}" y="222" text-anchor="middle">${clock(bins.at(-1)!.until)}</text></svg>`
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
    <p>Select a mode to plot it alone. Hover over a bar for that interval’s totals. Each journey counts once on arrival. Mixed includes park and ride and transfers between modes.</p>
  </section>`
}
