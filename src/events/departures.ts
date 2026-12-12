import { clock, num, row, select } from '../ui/html.ts'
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
    const label = `${clock(start)}–${clock(start + step)} · ${num(now[i])} expected starts · ${num(base[i])} standard`
    marks += `<g><title>${label}</title><rect x="${x + 1}" y="${y(now[i])}" width="${pitch - 2}" height="${66 - y(now[i])}" fill="var(--accent)"/><rect x="${x}" y="1" width="${pitch}" height="65" class="release-cursor"/></g>`
  }
  return `<svg viewBox="0 0 460 86" class="release-chart" role="img" aria-label="Expected departures per five minutes">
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
    <div class="row"><b>${date} · ${num(wave.volume)} expected trips</b><span>Mean extra stay · ${stay} min</span></div>
    <div class="row"><span>Expected starts per 5 min</span>${wave.groups === 1 ? '' : '<span class="standard-key">Standard</span>'}</div>
    ${bars(wave)}
    ${row('Peak rate', num(peak.rate) + '/h at ' + clock(peak.time))}
    ${row('Last departures', clock(wave.start + wave.duration))}
    <p>${description}${frozen ? ' The change applies to the next match.' : ''}</p>
  </div>`
}
