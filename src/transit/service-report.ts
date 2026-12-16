import type { Game } from '../city/game.ts'
import { btn, num } from '../ui/html.ts'
import { periods, type Period } from './activity.ts'
import { table, block } from './components.ts'
import { editing } from './editor.ts'
import type { Line, TransitFrame } from './model.ts'
import { counts } from './model.ts'

export type Selection = Period | 'now' | 'all'
export function duration(seconds: number) {
  if (seconds < 1) return '<1s'
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = Math.floor(seconds % 60)
  return [h ? h + 'h' : '', m ? m + 'm' : '', s && !h ? s + 's' : ''].filter(Boolean).join(' ')
}

export function periodButtons(when: Selection, live = false) {
  const choices: Selection[] = [...periods, 'all']
  if (live) choices.unshift('now')
  return (
    '<div class="tabs tx-period">' +
    choices
      .map((value) => {
        const label = value === 'now' ? 'Now' : value === 'all' ? 'All' : duration(value * 60)
        return btn(
          'tx/period/' + value,
          label,
          when === value ? 'on' : '',
          value === 'now'
            ? 'Current headways, queues and passengers aboard'
            : value === 'all'
              ? 'All available observations'
              : 'Use the last ' + value + ' minutes of service',
        )
      })
      .join('') +
    '</div>'
  )
}

export function serviceReport(
  game: Game,
  frame: TransitFrame,
  lineButton: (line: Line) => string,
  lines: Line[],
) {
  const { network } = game.sim.transit
  const period = editing(game).period ?? 'now'
  const aboard = new Map<number, number>()
  for (const run of frame.runs) aboard.set(run.line, (aboard.get(run.line) ?? 0) + run.load)
  const headings =
    period === 'now'
      ? ['Line', 'Headway', 'Waiting now', 'Aboard']
      : ['Line', 'Boardings', 'Denied', 'Mean wait']
  let boardings = 0,
    denials = 0,
    waitSeconds = 0,
    observed = 0
  const rows = lines.map((line) => {
    const { id } = line
    if (period === 'now') {
      const status = !line.enabled
        ? 'Off'
        : network.issues.has(id)
          ? '<span class="bad">Gap</span>'
          : network.railExceptions.has(id)
            ? '<span class="bad">Limits</span>'
            : line.headway / 60 + ' min'
      return [lineButton(line), status, num(frame.waiting[id] ?? 0), num(aboard.get(id) ?? 0)]
    }
    const reading = period === 'all' ? undefined : frame.activity[id]?.[period]
    const { boarded, denied, wait } = reading ?? frame.counts[id] ?? counts()
    if (period !== 'all' && (!reading || (!reading.seconds && !boarded && !denied)))
      return [lineButton(line), '—', '—', '—']
    boardings += boarded
    denials += denied
    waitSeconds += wait
    observed++
    const coverage =
      reading && typeof period === 'number' && reading.seconds < period * 60
        ? '<small class="tx-coverage">' + duration(reading.seconds) + '</small>'
        : ''
    return [
      lineButton(line),
      num(boarded) + coverage,
      num(denied),
      boarded ? (wait / boarded / 60).toFixed(1) + ' min' : '—',
    ]
  })
  if (observed && lines.length > 1)
    rows.push([
      '<b>Total</b>',
      num(boardings),
      num(denials),
      boardings ? (waitSeconds / boardings / 60).toFixed(1) + ' min' : '—',
    ])
  const note =
    period === 'now'
      ? 'Headway is the scheduled gap between departures in each direction. Waiting and aboard include both directions.'
      : period === 'all'
        ? 'Every boarding since the line opened counts, including transfers.'
        : 'Counts include transfers. Shorter coverage appears below boardings. A dash means no history for the period.'
  return block(
    'Services · both directions',
    periodButtons(period, true) +
      table(headings, rows) +
      '<p class="tx-note">' +
      note +
      (period === 'now'
        ? ''
        : ' Denied counts misses at full vehicles. Wait is averaged over riders who boarded.') +
      '</p>',
  )
}
