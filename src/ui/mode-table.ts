import type { DistrictMode } from '../core/district-trips.ts'
import type { RoadMode } from '../core/road-mix.ts'
import { num } from './html.ts'

export const modeLabels: Record<DistrictMode | RoadMode, string> = {
  car: 'Private car',
  taxi: 'Taxi',
  truck: 'Truck',
  service: 'Service',
  bus: 'Other bus',
  parking: 'Park & ride',
  walk: 'Walk only',
  scheduledBus: 'Line bus',
  metro: 'Metro',
  rail: 'Regional rail',
  mixed: 'Mixed',
  unknown: 'Unclassified',
}
type Column<M extends keyof typeof modeLabels> = { title: string; counts: Record<M, number> }

export function modeTable<M extends keyof typeof modeLabels>(columns: Column<M>[]) {
  const modes = Object.keys(columns[0].counts) as M[]
  const totals = columns.map(({ counts }) => modes.reduce((n, mode) => n + counts[mode], 0))
  const rows = modes
    .filter((mode) => columns.some(({ counts }) => counts[mode]))
    .map((mode) => {
      const cells = columns.map(({ counts }, i) => {
        const n = counts[mode]
        if (!n) return '<td>0</td>'
        const share = (100 * n) / totals[i]
        const percent =
          share < 1 ? '&lt;1' : share > 99 && share < 100 ? '&gt;99' : Math.round(share)
        return `<td style="--share:${share.toFixed(2)}%"><span>${num(n)}</span><small>${percent}%</small></td>`
      })
      return `<tr><td>${modeLabels[mode]}</td>${cells.join('')}</tr>`
    })
  return `<table class="mode-table"><thead><tr><th>Mode</th>${columns.map((c) => '<th>' + c.title + '</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody><tfoot><tr><td>Total</td>${totals.map((n) => '<td>' + num(n) + '</td>').join('')}</tr></tfoot></table>`
}
