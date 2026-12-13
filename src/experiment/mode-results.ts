import type { TravelMode } from '../core/demand.ts'
import { esc, num } from '../ui/html.ts'
import type { Comparison, ModeChange } from './outcomes.ts'

const label: Record<TravelMode, string> = {
  road: 'Road',
  car: 'Private car',
  taxi: 'Taxi',
  unserved: 'No usable mode',
  unavailable: 'No endpoint',
  walk: 'Walk',
  scheduledBus: 'Bus',
  metro: 'Metro',
  rail: 'Regional rail',
  mixed: 'Mixed transit',
  parkRide: 'Park and ride',
}

function changes(rows: ModeChange[]) {
  let changed = 0,
    missing = 0
  for (const { from, to, trips } of rows) {
    if (from === 'unavailable' || to === 'unavailable') missing += trips
    else if (from !== to) changed += trips
  }
  return { changed, missing }
}

export function modeRows(result: Comparison, selected?: number) {
  const area = result.origins.find((o) => o.id === selected) ?? result
  const groups = area.modes!
  const { changed, missing } = changes(groups)
  const rows = groups.map(({ from, to, trips, before, after }) => {
    const change = after.capped! - before.capped!
    const value = Math.abs(change) < 0.05 ? '0.0' : (change > 0 ? '+' : '') + change.toFixed(1)
    const outcome = value === '0.0' ? '' : change > 0 ? 'bad' : 'good'
    return `<tr><td>${label[from]}</td><td>${label[to]}</td><td>${num(trips)}</td>
      <td>${num(before.completed)} / ${num(after.completed)}</td>
      <td>${before.capped!.toFixed(1)}</td><td>${after.capped!.toFixed(1)}</td>
      <td class="${outcome}">${value}</td></tr>`
  })
  const modes = new Set(groups.flatMap((m) => [m.from, m.to]))
  const bars = Array.from(modes, (mode) => {
    let a = 0,
      b = 0
    for (const g of groups) {
      if (g.from === mode) a += g.trips
      if (g.to === mode) b += g.trips
    }
    const bar = (count: number) => `<i style="width:${(100 * count) / area.trips}%"></i>`
    return `<tr><td>${label[mode]}</td><td>${num(a)}</td><td>${num(b)}</td><td>${b > a ? '+' : ''}${num(b - a)}</td>
    <td class="trial-share">${bar(a)}${bar(b)}</td></tr>`
  })
  return `<div class="row"><h3>${num(changed)} of ${num(area.trips)} requests changed mode${missing ? ' · ' + num(missing) + ' missing an endpoint' : ''}</h3></div>
    <table><thead><tr><th>Mode</th><th>Plan A</th><th>Plan B</th><th>B − A</th><th>Share of departures · A above B</th></tr></thead><tbody>${bars.join('')}</tbody></table>
    <h3>Journey outcomes by choice</h3>
    <table><thead><tr><th>Plan A</th><th>Plan B</th><th>Trips</th><th>Arrived A / B</th><th>Capped A (s)</th><th>Capped B (s)</th><th>Δ s</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
}

export function modeResults(result: Comparison, selected?: number) {
  if (!result.modes) return ''
  const origins = result.origins.map((o) => ({ ...o, ...changes(o.modes!) }))
  origins.sort(
    (a, b) => b.changed - a.changed || b.missing - a.missing || a.name.localeCompare(b.name),
  )
  const options = origins.map(
    (o) =>
      `<option value="${o.id}" ${o.id === selected ? 'selected' : ''}>${esc(o.name)} · ${num(o.changed)} changed / ${num(o.trips)}${o.missing ? ' · ' + num(o.missing) + ' missing' : ''}</option>`,
  )
  return `<section class="trial-modes"><div class="row"><h3>Mode choice by origin</h3>
    <select data-field="trial-origin" aria-label="Origin in comparison" title="Origins with the most switches come first"><option value="">All origins</option>${options.join('')}</select></div>
    <div id="trial-mode-results">${modeRows(result, selected)}</div>
    <p>Each request counts once, even after a missed deadline. Bus covers scheduled services. Road covers freight and any road trips outside the local choice model. No usable mode means that all options were unavailable at departure. Transit times include access, waiting, transfers and the final walk. An unserved trip counts as ${result.limit} minutes.</p></section>`
}
