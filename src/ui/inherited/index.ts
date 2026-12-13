import type { City, Point } from '../../core/model.ts'
import { bounds } from '../../core/space.ts'
import { origins, surveyTown } from '../../inherited/index.ts'
import { grid } from '../../terrain/model.ts'
import { btn, esc, head, num } from '../html.ts'

const path = (points: Point[]) =>
  'M' + points.map((p) => Math.round(p.x) + ' ' + Math.round(p.y)).join('L')

function preview(city: City, crossing: string) {
  const frame = bounds(city.nodes, 180)
  const width = frame.right - frame.left,
    height = frame.bottom - frame.top
  const map = city.terrain!
  const { water } = grid(map)
  let shore = ''
  for (let j = 0; j < map.rows; j++) {
    const y = map.y + j * map.cell
    if (y + map.cell < frame.top || y > frame.bottom) continue
    for (let i = 0; i < map.cols;) {
      if (!water[j * map.cols + i]) {
        i++
        continue
      }
      const start = i
      while (i < map.cols && water[j * map.cols + i]) i++
      shore +=
        'M' +
        (map.x + start * map.cell) +
        ' ' +
        y +
        'h' +
        (i - start) * map.cell +
        'v' +
        map.cell +
        'H' +
        (map.x + start * map.cell) +
        'z'
    }
  }
  function roads(arterial: boolean) {
    return city.roads
      .filter((r) => (r.kind !== 'street') === arterial)
      .map((r) => path(r.points))
      .join('')
  }
  const rail = city.transit?.lines.some((l) => l.mode === 'rail') ? city.transit.stops : []
  return `<svg role="img" aria-label="${esc(city.name)} street plan with ${esc(crossing)} highlighted" style="display:block;width:100%;height:200px;background:var(--surface);border:1px solid var(--line)" viewBox="${frame.left} ${frame.top} ${width} ${height}">
  <path fill="var(--tool-selection)" d="${shore}"/>
  <path fill="var(--line)" d="${city.zones.map((z) => path(z.polygon) + 'z').join('')}"/>
  <g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
  <path stroke-width="10" d="${roads(false)}"/>
  <path stroke-width="22" d="${roads(true)}"/>
  ${rail.length ? `<path fill="none" stroke="var(--accent)" stroke-width="18" d="${path(rail)}"/>${rail.map((stop) => `<circle cx="${stop.x}" cy="${stop.y}" r="30" fill="var(--accent)"/>`).join('')}` : ''}
  <path stroke-width="40" stroke="var(--alert)" d="${city.roads
    .filter((r) => r.name === crossing)
    .map((r) => path(r.points))
    .join('')}"/>
  </g>
 </svg>`
}

export function inheritance(kind = 'river', number?: string) {
  const seed = number
    ? Math.min(999999, Math.max(1, Math.round(Number(number))))
    : 1 + Math.floor(Math.random() * 999999)
  const { city, history, question, crossing } = surveyTown(kind, seed)
  const people = city.zones.reduce((n, z) => n + (z.use === 'housing' ? z.occupied : 0), 0)
  return `${head('Inherited cities', 'close')}
 <section>
 <div class="tabs">${Object.entries(origins)
   .map(([key, entry]) => btn('inherit/' + key + '/' + seed, entry.title, kind === key ? 'on' : ''))
   .join('')}</div>
 <div class="row"><h3>${esc(city.name)}</h3><span>${num(people)} residents at 07:15</span></div>
 ${preview(city, crossing)}
 <p><strong style="color:var(--alert)">${esc(crossing)}</strong> · ${esc(history)}</p>
 <p>${esc(question)}</p>
 <div class="buttons">${btn('new/inherit-' + kind + '-' + seed, 'Start at 07:45', 'solid', 'Save the current city and simulate the first half hour')}${btn('inherit/' + kind, 'Another layout')}${btn('files', 'Back')}</div>
 </section>
 <section>
 <label class="row"><span>Layout number</span><input id="inherit-seed" type="number" min="1" max="999999" value="${seed}" title="Enter a number from 1 to 999999 to recreate a street plan">${btn('inherit/' + kind + '/enter', 'Preview')}</label>
 <p>Use the same city type and number to replay the layout. Morning traffic varies on each run.</p>
 </section>`
}
