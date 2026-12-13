import { modes } from '../transit/model.ts'
import { btn, esc, num } from '../ui/html.ts'
import type { City } from '../core/model.ts'
import type { TransitNetwork } from '../transit/network.ts'
import { linePlans, type LineComparison } from './lines.ts'

export function serviceChanges(a: City, b: City) {
  const edited = linePlans(a, b).filter((l) => l.changes.length)
  if (!edited.length) return ''
  const labels = edited.map(
    ({ before, after, changes }) =>
      '<strong>' + esc((after ?? before)!.name) + '</strong> · ' + changes.join(' · '),
  )
  return '<p>Service changes · ' + labels.join(' &nbsp; / &nbsp; ') + '</p>'
}

const decimal = (n: number) => n.toFixed(1)

// The first dispatch can be up to a headway after the start of warm-up.
function startupTime(network: TransitNetwork) {
  let longest = 0,
    name = ''
  for (const { line, offsets } of network.patterns.values()) {
    const delay = offsets.at(-2)! + line.headway
    if (delay > longest) {
      longest = delay
      name = line.name
    }
  }
  return { name, minutes: Math.ceil(longest / 60) }
}

export function suggestedWarmup(network: TransitNetwork) {
  return Math.min(60, 15 * Math.ceil(startupTime(network).minutes / 15))
}

export function startupGuide(network: TransitNetwork) {
  const { name, minutes } = startupTime(network)
  if (!minutes) return ''
  const warmup = suggestedWarmup(network)
  const action = btn(
    'trial/warmup',
    'Use ' + warmup + ' min warm-up',
    'ref',
    'Set warm-up to the next quarter hour, up to 60 minutes',
  )
  return `<span> For ${esc(name)} in B, allow about ${minutes} min for the first departure at every stop while service is running. ${action}</span>`
}

export function lineRows({ before: a, after: b }: LineComparison) {
  function row(label: string, x?: number | null, y?: number | null, format = num) {
    const delta = x == null || y == null ? undefined : Number((y - x).toFixed(1))
    return `<tr><td>${label}</td><td>${x == null ? '—' : format(x)}</td><td>${y == null ? '—' : format(y)}</td><td>${delta === undefined ? '—' : (delta > 0 ? '+' : '') + format(delta)}</td></tr>`
  }
  const service = (r: typeof a) => (r ? modes[r.mode] + ' · ' + r.status : '—')
  const heading =
    '<thead><tr><th>Both directions</th><th>A</th><th>B</th><th>B − A</th></tr></thead>'
  const load = (r: typeof a) => (r?.load == null ? null : r.load * 100)
  return `<div class="grid">
    <table>${heading}<tbody>
      <tr><td>Line at window end</td><td>${service(a)}</td><td>${service(b)}</td><td></td></tr>
      ${row('Headway (min)', a && a.headway / 60, b && b.headway / 60, decimal)}
      ${row('Capacity per vehicle', a?.capacity, b?.capacity)}
      ${row('Departures', a?.departures, b?.departures)}
      ${row('Stop departures', a?.calls, b?.calls)}
      ${row('Warm-up coverage (%)', a && 100 * a.coverage, b && 100 * b.coverage, decimal)}
    </tbody></table>
    <table>${heading}<tbody>
      ${row('Requests using line', a?.requests, b?.requests)}
      ${row('Boardings', a?.boarded, b?.boarded)}
      ${row('Denied boardings', a?.denied, b?.denied)}
      ${row('Mean wait (s)', a?.wait, b?.wait, decimal)}
      ${row('Mean load (%)', load(a), load(b), decimal)}
      ${row('Peak aboard', a?.peak, b?.peak)}
    </tbody></table>
  </div>
  ${[a, b].some((l) => l?.status === 'On' && l.coverage < 1) ? '<p class="bad">Warm-up ended before all boarding stops had a departure in each direction. Check operating hours and try a longer warm-up before comparing waits.</p>' : ''}`
}

export function lineResults(lines?: LineComparison[], selected?: number) {
  if (!lines?.length) return ''
  const line = lines.find((l) => l.id === selected) ?? lines[0]
  const options = lines.map((l) => {
    const name = esc((l.after ?? l.before)!.name)
    const changes = l.changes.length ? ' · ' + l.changes.join(' · ') : ''
    return `<option value="${l.id}" ${l.id === line.id ? 'selected' : ''}>${name}${changes}</option>`
  })
  return `<section class="trial-modes"><div class="row"><h3>Transit service · simulation period</h3>
    <select data-field="trial-line" aria-label="Line in comparison" title="Edited lines come first">${options.join('')}</select></div>
    <div id="trial-line-results">${lineRows(line)}</div>
    <p>Requests count journeys assigned to this line during the window, including transfers. Boardings count people who got on during the window, even if they started earlier. Mean wait covers those who boarded. Each time a full vehicle leaves someone behind counts as a denial.</p>
    <p>Departures count starts at terminals or stop 1 on a loop. Load is the share of capacity used across all stop departures. Warm-up coverage is the share of boarding stops served before the window, counted separately by direction. A dash means the line is absent or no observation was available.</p></section>`
}
