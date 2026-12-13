import type { Junction } from '../core/model.ts'
import type { Edge } from '../core/routes.ts'
import { classes } from '../core/model.ts'
import { esc, row } from '../ui/html.ts'
import { minimumGreen, passage, type Phase } from './actuated.ts'
import { clearance, signalState } from './control.ts'

export function approaches(ins: Edge[], outs: Edge[]) {
  const roads = new Set([...ins, ...outs].map((e) => e.road))
  return [...roads]
    .map((road) => {
      const arrival = ins.find((e) => e.road === road)
      const exit = outs.find((e) => e.road === road)
      const angle = exit?.start ?? arrival!.end + Math.PI
      const degrees = ((angle * 180) / Math.PI + 450) % 360
      return {
        road,
        arrival,
        exit,
        angle,
        degrees,
        label: road.name || classes[road.kind].title + ' ' + road.id,
      }
    })
    .sort((a, b) => a.degrees - b.degrees)
    .map((arm, i) => ({ ...arm, key: String.fromCharCode(i + 65) }))
}

export type Arm = ReturnType<typeof approaches>[number]
const blue = '#155b94'
const gray = '#839099'
const red = '#ac3429'

function xy(arm: Arm, offset: number) {
  const d = arm.road.oneWay ? 0 : offset
  const c = Math.cos(arm.angle),
    s = Math.sin(arm.angle)
  return `${72 + 24 * c - d * s} ${72 + 24 * s + d * c}`
}

export function diagram(arms: Arm[], selected: Edge) {
  const from = arms.find((arm) => arm.arrival === selected)!
  const movements = arms
    .map((arm) => {
      if (!arm.exit || !selected.next.includes(arm.exit)) return ''
      if (arm === from)
        return `<path transform="translate(72 72) rotate(${arm.degrees - 90})" d="M24 -3H17a3 3 0 0 0 0 6H24" stroke="${blue}" stroke-width="2" fill="none"><title>U-turn · ${arm.key}</title></path>`
      return `<path d="M${xy(from, -3)} Q72 72 ${xy(arm, 3)}" stroke="${blue}" stroke-width="2" fill="none"/>`
    })
    .join('')
  const spokes = arms
    .map((arm) => {
      const { arrival, exit, label, key } = arm
      const active = arm === from
      const color = active ? blue : gray
      const offset = arm.road.oneWay ? 0 : 3
      const permitted = exit && selected.next.includes(exit)
      const blocked = !active && exit && !permitted
      const c = Math.cos(arm.angle),
        s = Math.sin(arm.angle)
      const action = arrival
        ? `data-action="junction/from-${arrival.id}" style="cursor:pointer"`
        : ''
      return `<g ${action}><title>${esc(label)}${arrival ? ' · Select approach' : ' · Exit only'}</title>
      <g transform="translate(72 72) rotate(${arm.degrees - 90})">
        <path d="M22 0H51" stroke="#e7ebed" stroke-width="${offset ? 14 : 8}"/>
        <path d="M18 0H58" stroke="transparent" stroke-width="17"/>
        ${
          arrival
            ? `<g transform="translate(0 -${offset})" fill="${color}">
          <path d="M23 0H51" stroke="${color}" stroke-width="${active ? 2.5 : 1.2}"/><path d="M25 0l7 -3v6z"/></g>`
            : ''
        }
        ${
          exit
            ? `<g transform="translate(0 ${offset})" fill="${permitted ? blue : gray}">
          <path d="M23 0H51" stroke="${permitted ? blue : gray}" stroke-width="${permitted ? 2 : 1.2}"/>
          ${blocked ? `<path d="M28 -3l6 6m-6 0l6 -6" stroke="${red}" stroke-width="2"/>` : '<path d="M49 0l-7 -3v6z"/>'}</g>`
            : ''
        }
      </g>
      <g transform="translate(${72 + c * 61} ${72 + s * 61})">
        <rect x="-8" y="-8" width="16" height="16" fill="${active ? blue : 'white'}" stroke="${active ? blue : '#bbc4ca'}"/>
        <text y="4" text-anchor="middle" fill="${active ? 'white' : '#36444e'}">${key}</text>
      </g></g>`
    })
    .join('')
  return `<svg viewBox="0 0 144 144" width="100%" role="group" aria-label="Select a lettered approach. North is up." style="font:11px var(--mono)">
    <path d="M72 0V144M0 72H144" stroke="#e3e7e9" stroke-dasharray="2 3"/>
    <circle cx="72" cy="72" r="44" stroke="#e3e7e9" fill="none"/>
    ${movements}${spokes}</svg>`
}

const seconds = (n: number) => Number(n.toFixed(1))
export function timing(node: Junction, time: number, arms: Arm[]) {
  const { phase, boundary, active, remaining } = signalState(node, time)
  const x = (s: number) => 46 + (222 * s) / node.cycle
  const delayed = arms.find((a) => a.arrival?.greenDelay)?.arrival
  const first = arms.find((a) => a.road.id === node.advanceGreen?.road)
  const delay = delayed?.greenDelay ?? 0
  const bands = [true, false].flatMap((main) => {
    const label = main ? 'Main' : 'Cross'
    const start = main ? 0 : boundary
    const end = (main ? boundary : node.cycle) - clearance
    if (!first || delayed?.primary !== main) return [{ label, start, end }]
    const later = arms
      .filter((a) => a.arrival?.greenDelay)
      .map((a) => a.key)
      .join(' ')
    return [
      { label: first.key, start, end },
      { label: later, start: start + delay, end },
    ]
  })
  const bars = bands.map(({ label, start, end }, i) => {
    const y = 5 + 14 * i
    const caption = label.length === 1 ? label + ' ' + seconds(end - start) + 's' : label
    return `<g><title>${label} green ${seconds(end - start)} s</title>
    <text x="0" y="${y + 9}">${caption}</text>
    <rect x="46" y="${y}" width="222" height="11" fill="#e8ebed"/>
    <rect x="${x(start)}" y="${y}" width="${x(end) - x(start)}" height="11" fill="#2b7468"/></g>`
  })
  const bottom = 5 + 14 * bands.length
  const elapsed = phase - (delayed?.primary ? 0 : boundary)
  const leading = elapsed >= 0 && elapsed < delay
  const name = { main: 'Main green', cross: 'Cross green', clear: 'Clearance' }[active]
  const title = delay ? 'Advance green · ' + first!.key + ' · ' + seconds(delay) + ' s. ' : ''
  const status = leading ? first!.key + ' only' : name
  const until = leading ? delay - elapsed : remaining
  const description = bands
    .map((b) => b.label + ' green ' + seconds(b.end - b.start) + ' s. ')
    .join('')
  return `${row(status, Math.ceil(until) + ' s left')}
    <svg width="100%" viewBox="0 0 274 ${bottom + 19}" style="font:10px var(--mono);fill:#313940"
      role="img" aria-label="${title}${description}Clearance ${clearance} seconds per change.">
      ${bars.join('')}
      ${[boundary, node.cycle].map((end) => `<rect x="${x(end - clearance)}" y="5" width="${x(clearance) - 46}" height="${bottom - 8}" fill="#dbad5e"/>`).join('')}
      <path d="M${x(phase)} 2V${bottom + 1}" stroke="white" stroke-width="3"/>
      <path d="M${x(phase)} 2V${bottom + 1}" stroke="#20272d" stroke-width="1.5"/>
      <path d="M46 ${bottom}v4M${x(boundary)} ${bottom}v4M268 ${bottom}v4" stroke="#667279"/>
      <text x="46" y="${bottom + 14}">0</text><text x="${x(boundary)}" y="${bottom + 14}" text-anchor="middle">${seconds(boundary)}</text>
      <text x="268" y="${bottom + 14}" text-anchor="end">${node.cycle} s</text>
    </svg>`
}

export function detectorTiming(node: Junction, phase: Phase, time: number) {
  const { main, since, opposed, clearing, last } = phase
  const axis = main ? 'Main' : 'Cross'
  const other = main ? 'Cross' : 'Main'
  const limit = main ? node.actuated!.main : node.actuated!.cross
  const elapsed = time - since
  const remaining = (end: number) => seconds(Math.max(0, end - time)) + ' s'
  const call = opposed === undefined ? 0 : Math.min(1, (time - opposed) / limit)
  const status =
    clearing !== undefined
      ? row('Clearance', remaining(clearing + clearance) + ' to ' + other)
      : row(axis + ' green', seconds(elapsed) + ' s elapsed')
  const demand =
    clearing !== undefined
      ? row('All approaches', 'Red')
      : opposed === undefined
        ? row('No opposing demand', 'Hold green')
        : row(other + ' waiting', remaining(opposed + limit) + ' to limit')
  const lastChange = last
    ? (last.main ? 'Main' : 'Cross') +
      ' · ' +
      seconds(last.seconds) +
      ' s · ' +
      (last.reason === 'gap' ? 'Gap' : 'Limit')
    : '—'
  return `<div class="detector-timing">${status}${demand}
    <svg width="100%" viewBox="0 0 280 8" style="display:block;margin:3px 0" role="img" aria-label="Opposing demand as a fraction of the active limit">
    <rect width="280" height="6" fill="currentColor" opacity="0.14"/>
    <rect width="${280 * call}" height="6" fill="#c18b36"/></svg>
    ${row('Last green', lastChange)}
    <p>Minimum green ${minimumGreen} s · Gap ${passage} s · Clearance ${clearance} s</p></div>`
}
