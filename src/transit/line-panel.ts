import type { Game } from '../city/game.ts'
import { btn, clock, esc, num, row, tabs } from '../ui/html.ts'
import { colour } from './colour.ts'
import { block, ell, paragraph, section, table, values } from './components.ts'
import { interchanges, serviceIntent } from './connections.ts'
import { railControls } from './forms.ts'
import { editing } from './editor.ts'
import { manifest } from './inspect.ts'
import type { Line, TransitFrame } from './model.ts'
import { counts, modes } from './model.ts'
import { minimumRuns, recentRuns, reliabilityWeight } from './reliability.ts'
import { accessBands, periodSurvey, type LineSample, type Survey } from './survey.ts'
import { duration, periodButtons } from './service-report.ts'

const minutes = (seconds: number) => `${(seconds / 60).toFixed(1)} min`
function percent(n: number) {
  if (n > 0 && n < 0.0005) return '<0.1%'
  return (n * 100).toFixed(n > 0 && n < 0.1 ? 1 : 0) + '%'
}

export function lineButton(line: Line) {
  const swatch = `<i class="tx-key" style="background:${colour(line)}"></i>`
  return btn(
    'tx/line/' + line.id,
    swatch + ell(line.name) + (line.loop ? ' ↻' : ''),
    'flat',
    modes[line.mode] + ' · ' + line.name,
  )
}

export function lineHeader(game: Game, line: Line, editor = editing(game)) {
  const { network } = game.sim.transit
  const issue = network.issues.get(line.id)
  const limits = network.railExceptions.get(line.id)
  const status = !line.enabled ? 'Off' : issue ? 'Suspended' : 'every ' + line.headway / 60 + ' min'
  const name = (id: number) => {
    const label = esc(network.stops.get(id)!.name)
    return `<span data-preview="tx/stop/${id}" title="${label}">${label}</span>`
  }
  const external = (game.city.markets ?? []).flatMap((m) =>
    m.links
      .filter(
        (l) =>
          l.ref === line.id &&
          l.kind === line.mode &&
          l.stop &&
          !line.loop &&
          (line.stops[0] === l.stop || line.stops.at(-1) === l.stop),
      )
      .map((l) =>
        row(name(l.stop!), btn('region/' + m.id, esc(m.name), 'ref', 'Open regional market')),
      ),
  )
  const route = line.loop
    ? 'Loop via ' + name(line.stops[0])
    : name(line.stops[0]) + ' ↔ ' + name(line.stops.at(-1)!)
  return (
    `<div class="tx-heading"><div data-preview="tx/line/${line.id}" style="--route:${colour(line)}">${ell(line.name)}<span>${modes[line.mode]} · ${status}</span></div>
    <span class="ell">${route}</span></div>` +
    (external.length ? section(external.join('')) : '') +
    (issue
      ? section(esc(issue))
      : limits && editor.section !== 'edit'
        ? section(railControls(limits, true))
        : '') +
    tabs(
      'tx/section',
      { route: 'Route', riders: 'Riders', demand: 'Demand', runs: 'Runs', edit: 'Edit' },
      editor.section ?? 'route',
    )
  )
}

function load(sample: LineSample | undefined, key: number) {
  const data = sample?.sections[key]
  if (!data) return '<span title="No recorded departure">—</span>'
  const share = data.passengers / data.capacity
  const tip = `${num(data.departures)} departures · ${(data.passengers / data.departures).toFixed(1)} mean on board · peak ${num(data.peak)}`
  return `<span class="tx-load" title="${tip}">${esc(percent(share))}<i style="width:${Math.min(100, 100 * share)}%"></i></span>`
}

function report(game: Game, line: Line, frame: TransitFrame, editor = editing(game)) {
  const selection = editor.period
  const period = typeof selection === 'number' ? selection : undefined
  const survey = period
    ? periodSurvey(game.sim.transit.state, line.id, frame.time, period)
    : frame.survey
  const range =
    period && survey
      ? 'From ' + clock(survey.start) + ' to now, including earlier layouts.'
      : 'Route choices and loads since the last network edit.'
  return {
    period,
    survey,
    controls: periodButtons(period ?? 'all') + '<p class="tx-note">' + range + '</p>',
  }
}

export function diagram(game: Game, line: Line, frame: TransitFrame, editor = editing(game)) {
  const { network } = game.sim.transit
  const { survey, controls } = report(game, line, frame, editor)
  const sample = survey?.lines[line.id]
  const rows = line.stops
    .map((id, index) => {
      const stop = network.stops.get(id)!
      const changes = interchanges(network, line, id)
      const links = changes
        .map((change) => {
          const target = network.stops.get(change.stop)!
          const via = change.walk ? 'Walk to ' + target.name : 'Same station'
          const label = change.line.name.replace(/ Line$/, '')
          const hint = `${change.line.name} · ${via} · ${num(change.seconds)} s before waiting`
          const mark = `<i class="tx-key" style="background:${colour(change.line)}"></i>`
          return btn(
            'tx/line/' + change.line.id,
            mark + ell(label) + (change.walk ? ' ' + Math.ceil(change.seconds / 60) + ' min' : ''),
            'flat',
            hint,
          )
        })
        .join('')
      const last = index === line.stops.length - 1
      const terminal = !line.loop && (index === 0 || last)
      const state = terminal ? (last ? 'end' : 'start') : ''
      const dot = `<i class="tx-node ${state} ${changes.length ? 'hub' : ''}"></i>`
      return `<div class="tx-station">${dot}
      ${btn('tx/stop/' + id, ell(stop.name), 'flat', 'Inspect ' + stop.name)}
      <span>${num(frame.lineQueues?.[line.id]?.[id] ?? 0)}</span>
      ${terminal && last ? '<span></span>' : load(sample, id)}
      ${terminal && !last ? '<span></span>' : load(sample, -id)}
      ${links ? '<div class="tx-changes">' + links + '</div>' : ''}</div>`
    })
    .join('')
  const circuit = line.loop ? 'Both directions return to stop 1. ' : ''
  return (
    controls +
    `<div class="tx-route" style="--route:${colour(line)}">
    <div class="tx-station tx-columns"><span></span><span>Station</span><span title="Waiting now for this service in either direction">Queue</span><span>↓ Load</span><span>↑ Load</span></div>
    ${rows}</div>` +
    section(
      paragraph(
        circuit +
          'Queue counts riders waiting now for this line. Load is the occupied share of capacity across recorded departures. ↓ follows stop order and ↑ runs in reverse. Transfer times include walking and a 45 s change.',
      ),
    )
  )
}

function ranked(game: Game, title: string, data: Record<number, number>) {
  const rows = Object.entries(data)
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => {
      const line = game.sim.transit.network.lines.get(+id)
      return [line ? lineButton(line) : 'Removed', num(n)]
    })
  return rows.length ? block(title, table(['Service', 'Trips'], rows)) : ''
}

export function riders(game: Game, line: Line, frame: TransitFrame, editor = editing(game)) {
  return manifest(game, serviceIntent(game, frame, 'line', line.id, editor), 'line', editor)
}

function accessTable(counts?: number[]) {
  if (!counts) return ''
  const total = counts.reduce((sum, n, i) => (i % 2 ? sum + n : sum), 0)
  const rows = accessBands.map((end, i) => {
    const n = counts[2 * i],
      chosen = counts[2 * i + 1]
    const start = accessBands[i - 1]
    const label = i === 0 ? '≤' + end : end === Infinity ? '>' + start : start + '–' + end
    return [
      label,
      num(n),
      num(chosen),
      n ? percent(chosen / n) : '—',
      total ? percent(chosen / total) : '—',
    ]
  })
  return block(
    'Walk to first stop',
    section(
      table(['Walk · m', 'Offered', 'Chose', 'Rate', 'Share'], rows),
      paragraph(
        'Offered counts proposals that start with a walk to this line. Rate is the fraction that chose it. Share is the fraction of all chosen walks in this band. Each trip counts on its first line only.',
      ),
    ),
  )
}

function evidence(game: Game, line: Line, survey: Survey | undefined) {
  if (!line.enabled && !survey?.requests)
    return section('Service is off. Open Edit to put the line in service.')
  if (!survey?.requests && game.sim.transit.network.issues.has(line.id))
    return section('Repair the route before checking demand.')
  if (!survey?.requests) return section('No eligible trip requests in the recorded period.')
  const sample = survey.lines[line.id]
  const total = row('Eligible requests · network', num(survey.requests))
  if (!sample?.examined)
    return section(
      total,
      paragraph(
        'No boarding was reached in a trip search. Check operating hours, station access and connections to destinations.',
      ),
    )
  const { examined, best, chosen, changes, paired } = sample
  function bar(label: string, n: number) {
    return `<div class="tx-choice">${row(label, num(n))}<i style="width:${(100 * n) / examined}%"></i></div>`
  }
  const stages = section(
    total,
    bar('Boarding considered', examined),
    bar('Transit proposal uses line', best),
    bar('Chose that route', chosen),
    row('Chose another mode', num(best - chosen)),
    paragraph(
      num(changes) +
        ' of the ' +
        num(best) +
        ' proposals required a transfer. A trip can appear on several lines.',
    ),
  )
  const comparison = paired
    ? block(
        'Mean cost · ' + num(paired) + ' with a driving option',
        section(
          row('Drive + parking', minutes(sample.driving / paired)),
          sample.entryDelayed
            ? row(
                'Estimated driveway wait · ' +
                  num(sample.entryDelayed) +
                  (sample.entryDelayed === 1 ? ' trip' : ' trips'),
                num(sample.entrySeconds! / sample.entryDelayed) + ' s',
              )
            : '',
          row('Transit · weighted', minutes(sample.transit / paired)),
          row('Access, transfers & exit', minutes(sample.walking / paired)),
          paragraph(
            (sample.entryDelayed
              ? 'Driving costs include the estimated driveway wait. The mean wait covers trips with a queue, including people who chose transit. '
              : '') +
              'For the same trips, transit cost includes extra weight for walking and waiting. The last row gives unweighted access time, including transfers and station parking.',
          ),
        ),
      )
    : section(
        best
          ? 'No comparable driving time was available.'
          : 'No transit proposal included this service. Check where the other routes stop.',
      )
  return (
    block('Route choices · since ' + clock(survey.start), stages) +
    comparison +
    accessTable(sample.accessWalks) +
    ranked(game, 'Other proposals · first line', sample.other)
  )
}

function runningTime(game: Game, line: Line, frame: TransitFrame) {
  if (!game.city.mobility) return ''
  const { network } = game.sim.transit
  const variance = frame.counts[line.id]?.variance
  const weight = reliabilityWeight(game.city)
  const rows: string[][] = []
  const peaks: string[][] = []
  function stop(id: number) {
    const name = network.stops.get(id)!.name
    return btn('tx/stop/' + id, ell(name), 'ref', 'Inspect ' + name)
  }
  for (const direction of [1, -1]) {
    const pattern = network.patterns.get(line.id * direction)
    if (!pattern) continue
    const sections = pattern.duration.length
    let total = 0,
      measured = 0,
      peak = 0,
      at = 0
    for (let i = 1; i <= sections; i++) {
      const value = variance?.[direction * i]
      if (value === undefined) continue
      measured++
      total += value
      if (value > peak) {
        peak = value
        at = i
      }
    }
    rows.push([
      direction === 1 ? '↓ Forward' : '↑ Reverse',
      measured + ' / ' + sections,
      measured ? Math.sqrt(total).toFixed(1) + ' s' : '—',
      measured ? (weight * Math.sqrt(total)).toFixed(1) + ' s' : '—',
    ])
    if (peak >= 1)
      peaks.push([
        direction === 1 ? '↓' : '↑',
        stop(pattern.stops[at - 1]),
        stop(pattern.stops[at]),
        Math.sqrt(peak).toFixed(1) + ' s',
      ])
  }
  if (!rows.length) return ''
  return block(
    'Running time · last ' + recentRuns + ' runs',
    table(['Direction', 'Sections', 'Std. dev.', 'Cost'], rows) +
      `<p class="tx-note">Sections with at least ${minimumRuns} runs are included in the estimate for the full ${line.loop ? 'circuit' : 'line'}. Cost is the standard deviation of arrival errors multiplied by ${weight}. For shorter trips only the sections travelled count.</p>` +
      (peaks.length
        ? '<p class="tx-note">Most variable section in each direction (at least 1 s)</p>' +
          table(['', 'From', 'To', 'Std. dev.'], peaks)
        : ''),
  )
}

export function demand(game: Game, line: Line, frame: TransitFrame, editor = editing(game)) {
  const { period, controls, survey } = report(game, line, frame, editor)
  const pending = frame.approaching[line.id]
  const lifetime = frame.counts[line.id] ?? counts()
  const recent = period ? frame.activity[line.id]?.[period] : undefined
  const stats = period ? recent : lifetime
  const coverage = period
    ? duration(recent?.seconds ?? 0) + ' recorded · both directions'
    : 'Since opening · both directions'
  const records =
    !stats || (recent && !recent.seconds && !recent.boarded && !recent.denied)
      ? section('No service history for this period yet.')
      : values([
          ['Boardings', num(stats.boarded)],
          ['Denied', num(stats.denied)],
          ['Mean wait', stats.boarded ? minutes(stats.wait / stats.boarded) : '—'],
        ])
  const totals: [string, string][] = [
    ['Departures', num(lifetime.departures)],
    ['Peak aboard', num(lifetime.peak)],
  ]
  if (period) totals.push(['Boardings', num(lifetime.boarded)], ['Denied', num(lifetime.denied)])
  return (
    controls +
    block(
      coverage,
      records +
        '<p class="tx-note">Wait is averaged over passengers who boarded. Each missed boarding at a full vehicle counts as a denial.</p>',
    ) +
    block(
      'Before boarding · now',
      values([
        ['On foot', num(pending?.onFoot ?? 0)],
        ['Driving', num(pending?.driving ?? 0)],
        ['Earlier legs', num(pending?.transfer ?? 0)],
        ['Waiting', num(frame.waiting[line.id] ?? 0)],
      ]) +
        '<p class="tx-note">These passengers chose this line and have yet to board. They can arrive in a later period.</p>',
    ) +
    runningTime(game, line, frame) +
    evidence(game, line, survey) +
    block(
      'Service totals · since opening',
      values(totals) +
        '<p class="tx-note">Departures count starts at terminals or stop 1 on a loop.</p>',
    )
  )
}
