import type { Graph } from '../core/routes.ts'
import { junction } from '../ui/roads/direction.ts'
import type { MatchCounts } from './visits.ts'
import { btn, esc, clock, num, row, select } from '../ui/html.ts'
import { day, weekday, type Wave } from './calendar.ts'
import { fraction, peakRate, releaseMinutes, type ReleaseGroups } from './profile.ts'

const patterns = {
  1: 'Standard · 60 min',
  2: 'Two groups · 80 min',
  3: 'Three groups · 100 min',
}

export function departureSetting(groups: ReleaseGroups) {
  return select('cal/groups', 'Departure pattern', groups, patterns)
}

function bars(wave: Wave) {
  const width = 400,
    height = 64,
    left = 38
  const step = 5 * 60
  const count = (releaseMinutes(3) * 60) / step
  const pitch = width / count
  const standard = { ...wave, groups: 1 as const, duration: 3600 }
  const values = (plan: Wave) =>
    Array.from(
      { length: count },
      (_, i) => wave.volume * fraction(plan, wave.start + i * step, step),
    )
  const now = values(wave)
  const base = values(standard)
  const scale = Math.max(1, Math.ceil(Math.max(...base, ...now) / 2) * 2)
  const y = (n: number) => +(height * (1 - n / scale) + 2).toFixed(2)
  let marks = '',
    reference = '',
    axis = ''
  for (let i = 0; i < count; i++) {
    const x = left + i * pitch
    const start = wave.start + i * step
    if (i % 4 === 0) axis += `<text x="${x}" y="81">${clock(start)}</text>`
    if (base[i] > 0) reference += `${i ? 'V' : 'M' + x + ' '}${y(base[i])}h${pitch}`
    if (now[i] === 0 && base[i] === 0) continue
    const label = `${clock(start)}–${clock(start + step)} · ${num(now[i])} planned starts · ${num(base[i])} standard`
    marks += `<g><title>${label}</title><rect x="${x + 1}" y="${y(now[i])}" width="${pitch - 2}" height="${66 - y(now[i])}" fill="var(--accent)"/><rect x="${x}" y="1" width="${pitch}" height="65" class="release-cursor"/></g>`
  }
  return `<svg viewBox="0 0 460 86" class="release-chart" role="img" aria-label="Planned departures per five minutes">
  <path d="M${left} 2h${width}M${left} 34h${width}M${left} 66h${width}" stroke="var(--line)"/>
  <g text-anchor="end"><text x="32" y="10">${num(scale)}</text><text x="32" y="38">${num(scale / 2)}</text><text x="32" y="66">0</text></g>
  <g text-anchor="middle">${axis}<text x="${left + width}" y="81">${clock(wave.start + count * step)}</text></g>
  ${marks}${wave.groups === 1 ? '' : `<path d="${reference}" fill="none" stroke="var(--alert)" stroke-width="1.6" stroke-dasharray="4 2" pointer-events="none"/>`}</svg>`
}

export function departureForecast(wave: Wave, selected: ReleaseGroups, time: number) {
  const peak = peakRate(wave)
  const active = time >= wave.start
  const date = weekday(wave.start) + ' · D' + (1 + Math.floor(wave.start / day))
  const frozen = wave.groups !== selected
  const stay = (wave.duration - 3600) / 120
  const description =
    wave.groups === 1
      ? 'Departures start at the final whistle.'
      : wave.groups === 2
        ? 'Half the crowd stays for another 20 minutes.'
        : 'One third stays for 20 minutes and another third for 40.'
  return `<div class="release-forecast">
    ${active ? `<div class="row"><b>In progress</b><span>${patterns[wave.groups!]}</span></div>` : ''}
    <div class="row"><b>${date} · ${num(wave.volume)} planned trips</b><span>Mean extra stay · ${stay} min</span></div>
    <div class="row"><span>Planned starts per 5 min</span>${wave.groups === 1 ? '' : '<span class="standard-key">Standard</span>'}</div>
    ${bars(wave)}
    ${row('Peak rate', num(peak.rate) + '/h at ' + clock(peak.time))}
    ${row('Last departures', clock(wave.start + wave.duration))}
    <p>${description}${frozen ? ' The change applies to the next match.' : ''}</p>
  </div>`
}

const travel = {
  car: 'Car',
  taxi: 'Taxi',
  walk: 'Walk',
  transit: 'Transit',
  park: 'Park & ride',
} as const

function parkingTable(counts: MatchCounts, graph: Graph) {
  if (!counts.parking?.length) return ''
  const rows = counts.parking.map(({ edge, gate, unavailable, count }) => {
    const link = edge && graph.edges.get(edge)
    let name = 'Unknown entrance'
    let direction = '—'
    if (unavailable) name = 'No road access'
    else if (link) {
      const road = link.road
      name = btn(
        'focus/' + road.id,
        esc(road.name || 'Road ' + road.id),
        'ref',
        'Inspect the road used to leave the stadium',
      )
      direction = junction(link)
    } else if (gate) {
      name = 'Junction gate'
      direction = btn('node-id/' + gate, String(gate), 'ref', 'Inspect the gate')
    }
    return `<tr><td>${name}</td><td>${direction}</td><td>${num(count)}</td></tr>`
  })
  return `<details class="match-parking"><summary>Parked at venue · ${num(counts.byMode.car - counts.leaving.car)}</summary>
   <table><thead><tr><th>Exit</th><th>Towards</th><th>Cars</th></tr></thead><tbody>${rows.join('')}</tbody></table>
   <p>Cars awaiting a trip request. Select a street to inspect its queues.</p></details>`
}

export function matchReport(counts: MatchCounts, graph: Graph) {
  const { whistle, byMode, leaving, arrived, requested, returned, estimated, missing, active } =
    counts
  const date = weekday(whistle) + ' · D' + (1 + Math.floor(whistle / day))
  const modes = Object.keys(travel) as (keyof typeof travel)[]
  const rows = modes
    .map(
      (mode) =>
        `<tr><td>${travel[mode]}</td><td>${num(byMode[mode])}</td><td>${num(byMode[mode] - leaving[mode])}</td><td>${num(leaving[mode])}</td></tr>`,
    )
    .join('')
  return `<div class="match-report">
    <div class="row"><b>Recorded visits · ${date}</b><span>Whistle · ${clock(whistle)}</span></div>
    <table><thead><tr><th>Arrival mode</th><th>Arrived</th><th>At venue</th><th title="Requests to travel home, including failed trips and people still waiting">Requested return</th></tr></thead>
    <tbody>${rows}</tbody><tfoot><tr><td>All modes</td><td>${num(arrived)}</td><td>${num(arrived - requested)}</td><td>${num(requested)}</td></tr></tfoot></table>
    ${row('Reached home', num(returned) + ' / ' + num(requested))}
    ${active !== undefined && requested ? row('Other returns', num(active) + ' travelling · ' + num(requested - returned - active) + ' failed') : ''}
    ${parkingTable(counts, graph)}
    ${missing ? `<p>Recording began after ${Math.round(missing * 100)}% of scheduled arrivals. Estimated departures (${num(estimated)}) are excluded from the table.</p>` : ''}
  </div>`
}
