import { dischargeHint, dischargeShare } from '../ui/roads/discharge.ts'
import { arrivalCell, arrivalDefinition } from '../ui/roads/arrivals.ts'
import type { Game } from '../city/game.ts'
import { btn, esc, num } from '../ui/html.ts'
import type { ArmComparison, JunctionComparison, Observation } from './approaches.ts'

const units = (r?: Observation) => (r ? (r.queue / 6).toFixed(1) : '—')

function misses(row?: Observation) {
  if (!row) return '—'
  if (row.control !== 'signal') return 'No signal'
  if (!row.greens) return '0 / 0'
  const counts = num(row.missed) + ' / ' + num(row.greens)
  if (!row.trackedGreens) return counts
  return counts + `<br><span title="${dischargeHint(row)}">${dischargeShare(row)} through</span>`
}

function difference({ before, after }: Pick<ArmComparison, 'before' | 'after'>) {
  if (before && after) return (after.queue - before.queue) / 6
}

function change(value: number | undefined, scale: number) {
  if (value === undefined) return '<td>—</td><td></td>'
  const w = (60 * Math.abs(value)) / scale
  const colour = value > 0 ? 'bad' : 'good'
  const mark = value
    ? `<rect x="${value > 0 ? 60 : 60 - w}" width="${w}" height="9" fill="currentColor" class="${colour}"/>`
    : ''
  const label = (value > 0 ? '+' : '') + value.toFixed(1)
  return `<td class="${value ? colour : ''}">${label}</td><td><svg width="120" height="9" aria-hidden="true">${mark}<path d="M60 0v9" stroke="currentColor"/></svg></td>`
}

function total(arms: ArmComparison[], plan: 'before' | 'after') {
  let sum: Observation | undefined
  for (const arm of arms) {
    const row = arm[plan]
    if (!row) continue
    sum ??= {
      control: row.control,
      arrivals: 0,
      onGreen: 0,
      expectedGreen: 0,
      greens: 0,
      missed: 0,
      trackedGreens: 0,
      queueAtGreen: 0,
      stillWaiting: 0,
      queue: 0,
    }
    if (row.control === 'signal') sum.control = row.control
    sum.greens += row.greens
    sum.missed += row.missed
    sum.trackedGreens += row.trackedGreens
    sum.queueAtGreen += row.queueAtGreen
    sum.stillWaiting += row.stillWaiting
    sum.arrivals += row.arrivals
    sum.onGreen += row.onGreen
    sum.expectedGreen += row.expectedGreen
    sum.queue += row.queue
  }
  return sum
}

export function junctionRows(game: Game | undefined, junction: JunctionComparison) {
  const { arms, id } = junction
  const node = game?.sim.graph.nodes.has(id)
    ? btn('node-id/' + id, 'Inspect junction ' + id, 'ref')
    : (game ? 'Former junction ' : 'Junction ') + id
  const before = total(arms, 'before'),
    after = total(arms, 'after')
  const delta = difference({ before, after })
  const scale = Math.max(
    1,
    Math.abs(delta ?? 0),
    ...arms.map((arm) => Math.abs(difference(arm) ?? 0)),
  )
  const rows = arms.map((arm) => {
    const { edge, name, from, before, after } = arm
    const road = game?.sim.graph.edges.get(edge)
    const present = road?.from.id === from && road.to.id === id
    const label = present
      ? btn(
          'focus/' + Math.abs(edge),
          esc(name),
          'ref',
          'Inspect ' + name + ' from junction ' + from,
        )
      : esc(name)
    return `<tr><td>${label}</td><td>${from}</td><td>${misses(before)}</td><td>${misses(after)}</td>
    ${arrivalCell(before)}${arrivalCell(after)}<td>${units(before)}</td><td>${units(after)}</td>${change(difference(arm), scale)}</tr>`
  })
  return `<div class="row">${node}<span>Queue change · ±${scale.toFixed(1)} veh·min</span></div>
    <table><thead><tr><th>Approach</th><th>From</th><th>Missed A</th><th>Missed B</th><th title="${arrivalDefinition}">Green A</th><th title="${arrivalDefinition}">Green B</th><th>Veh·min A</th><th>Veh·min B</th><th>B − A</th><th>Less ← → More</th></tr></thead><tbody>${rows.join('')}</tbody>
    <tfoot><tr><td colspan="2">All approaches</td><td>${misses(before)}</td><td>${misses(after)}</td>
    ${arrivalCell(before)}${arrivalCell(after)}<td>${units(before)}</td><td>${units(after)}</td>${change(delta, scale)}</tr></tfoot></table>`
}

export function junctionResults(
  game: Game | undefined,
  junctions: JunctionComparison[],
  selected?: number,
) {
  if (!junctions.length) return ''
  const current = junctions.find((j) => j.id === selected) ?? junctions[0]
  const options = junctions.map(
    (j) =>
      `<option value="${j.id}" ${j === current ? 'selected' : ''}>${j.id} · ${esc(j.name)}${j.edited ? ' · Edited' : ''}</option>`,
  )
  return `<section class="trial-signals"><div class="row"><h3>Signal approaches</h3>
    <select aria-label="Junction in comparison" title="Changes in signal timing, control, main axis or incoming connections appear first. Other junctions are ranked by change in queue time." data-field="trial-junction">${options.join('')}</select></div>
    <div id="trial-junction-results">${junctionRows(game, current)}</div>
    <p>Under Missed, 2 / 5 means a vehicle from the initial queue was still behind the line after two of five greens. Through is the share of the initial queues that crossed the line. Only greens that began with a queue and ended during the measured period count. Queue time is estimated from ten-second readings in that window, including warm-up traffic. Green A and B estimate arrivals on green at fixed signals. Hover for counts and green time. A dash means no observation.</p></section>`
}
