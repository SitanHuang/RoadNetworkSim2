import { esc, num } from '../ui/html.ts'
import type { DistrictImpact } from './districts.ts'

export function districtRows(area: DistrictImpact) {
  const { before, after, trips, matchedResidents, matchedJobs } = area
  function row(label: string, key: keyof typeof before, scale = 1, decimals = 0, hint = '') {
    const x = before[key],
      y = after[key]
    function cell(n: number | null, delta = false) {
      if (n === null) return '—'
      const value = Number((n * scale).toFixed(decimals))
      if (value === 0) return (0).toFixed(decimals)
      return (delta && value > 0 ? '+' : '') + (decimals ? value.toFixed(decimals) : num(value))
    }
    return `<tr><td title="${esc(hint)}">${label}</td><td>${cell(x)}</td><td>${cell(y)}</td><td>${cell(x === null || y === null ? null : y - x, true)}</td></tr>`
  }
  const header = (label: string) => `<tr><th>${label}</th><th>A</th><th>B</th><th>B − A</th></tr>`
  return `<div class="grid">
  <table><tbody>
    ${header('Access at period end')}
    ${row('Jobs in 30 min', 'jobs30', 1, 0, 'Estimated jobs within 30 weighted minutes, adjusted for car availability')}
    ${row('Weighted jobs', 'weightedJobs', 1, 0, 'Jobs with longer travel times count less')}
    ${row('Weighted jobs without a car', 'carFreeJobs', 1, 0, 'Weighted jobs reachable on foot or by transit')}
    ${row('Car dependence (%)', 'carDependence', 100, 1, 'Share of weighted access lost without a car, averaged across residents')}
    ${row('Road noise (0–100)', 'noise', 100, 1, 'Relative exposure near homes')}
    ${row('Severance (0–100)', 'severance', 100, 1, 'Walking detours to neighbouring zones')}
    ${row('Land index at homes', 'value', 1, 1, 'Mean relative residential land value. Each plan has its own citywide baseline of 100.')}
    ${row('Workers in 45 min', 'workers45', 1, 0, 'Estimated workers within 45 weighted minutes, averaged across jobs')}
  </tbody></table>
  <table><tbody>
    ${header(num(trips) + ' trips from here')}
    ${row('Capped mean (s)', 'capped', 1, 1)}
    ${row('Unserved', 'unserved')}
    ${header('Existing use')}
    ${row('Residents', 'residents')}
    ${row('Jobs', 'jobs')}
    ${row('Land index by area', 'landValue', 1, 1, 'Mean value of residential, office, commercial and industrial land, weighted by area')}
    ${header('Expansion potential')}
    ${row('Demand pressure (%)', 'pressure', 100, 1, 'Share of capacity in demand if district holds were lifted, averaged by land area')}
    ${row('Extra residents', 'extraResidents')}
    ${row('Extra jobs', 'extraJobs')}
  </tbody></table></div>
  <p>Access at homes is averaged over ${num(matchedResidents)} residents in A whose zones remain residential. Workforce access is averaged over ${num(matchedJobs)} jobs in A whose sites retain their use. Each plan’s land index is relative to its own city average of 100.</p>`
}

export function districtResults(
  impacts?: DistrictImpact[],
  selected?: number,
  accessTime?: string,
) {
  if (!impacts?.length) return ''
  const area = impacts.find((d) => d.id === selected) ?? impacts[0]
  const choices = impacts.map(
    (d) => `<option value="${d.id}" ${area === d ? 'selected' : ''}>${esc(d.name)}</option>`,
  )
  return `<section class="trial-modes"><div class="row"><h3>District impacts</h3>
  <select data-field="trial-district" aria-label="District in comparison" title="Boundaries in plan B are used for both plans">${choices.join('')}</select></div>
  ${accessTime ? `<p>District access is measured at ${esc(accessTime)}. Trip totals cover the full measured period.</p>` : ''}
  <div id="trial-district-results">${districtRows(area)}</div>
  <p>${impacts.length > 1 ? 'Both plans use B’s district boundaries.' : 'Draw a district before running the comparison to see local effects.'} Growth is off during the trial. Expansion estimates assume construction is enabled and reflect demand, access and building limits.</p></section>`
}
