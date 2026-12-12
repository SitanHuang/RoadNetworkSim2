import type { Game } from '../city/game.ts'
import type { Point } from '../core/model.ts'
import { btn, clock, esc, icon, input, metres, num, row } from '../ui/html.ts'
import { block, buttons, ell, heading, paragraph, section, table } from './components.ts'
import type { Draft } from './draft.ts'
import { editing } from './editor.ts'
import { modes } from './model.ts'
import { colour } from './colour.ts'
import type { Line, Stop } from './model.ts'
import type { TransitNetwork } from './network.ts'
import {
  alignment,
  platform,
  railIssues,
  railMetres,
  stopAngle,
  tightRadius,
  timing,
  type RailIssue,
} from './rail.ts'

const field = (key: string, label: string, value: number, min: number, max: number) =>
  input('tx/' + key, label, value, `min="${min}" max="${max}" step="1"`)
const time = (
  key: string,
  label: string,
  value: number,
) => `<label class="row"><span>${label}</span>
  <input data-field="tx/${key}" type="time" value="${clock(value)}" required></label>`

export function railControls(issues: RailIssue[], saved = false) {
  if (!issues.length) return ''
  const list = issues
    .map(
      ({ index, message }) =>
        '<p class="bad">' +
        esc(message) +
        ' ' +
        btn(
          'tx/repair/' + index,
          'Show section',
          'flat',
          'Centre this section and edit its track points',
        ) +
        '</p>',
    )
    .join('')
  const help = saved
    ? paragraph(
        'Older layout. Repair these sections before saving track changes or restarting service.',
      )
    : ''
  return help + '<div style="max-height:142px;overflow:auto">' + list + '</div>'
}

function shape(draft: Draft, tracks: Point[][], problems: RailIssue[]) {
  const { guide, stops, mode } = draft
  if (guide === undefined) return ''
  const track = tracks[guide]
  const detail = timing(mode, track)
  const warning = detail.radius < tightRadius(mode)
  const radius = Number.isFinite(detail.radius) ? railMetres(detail.radius) : 'Straight'
  const title = stops[guide].name + ' → ' + stops[(guide + 1) % stops.length].name
  return block(
    title,
    section(
      paragraph('Click to add track points in travel order. Backspace removes the last point.'),
      row('Track length', metres(detail.metres)),
      row('Radius · minimum', warning ? '<span class="bad">' + radius + ' · tight</span>' : radius),
      row('Lowest curve limit', num(detail.restricted * 3.6) + ' km/h'),
      row('Running time', num(detail.seconds) + ' s'),
      draft.guides[guide].length && problems.some((p) => p.index === guide)
        ? btn(
            'tx/relax',
            'Ease curve',
            'wide',
            'Try moving these track points towards a straight line',
          )
        : '',
      buttons(
        btn('tx/guide/' + guide, 'Done', 'solid', 'Resume stop placement'),
        btn('tx/straight', 'Clear points', '', 'Remove all track points on this section'),
      ),
    ),
  )
}

function draftControls(draft: Draft) {
  const { mode, stops, loop, guide } = draft
  const rail = mode !== 'bus'
  const tracks = rail ? alignment(stops, mode, draft.guides, loop) : []
  const problems = railIssues(mode, stops, tracks)
  const items = stops.map((s, i) => {
    const section = loop || i < stops.length - 1
    const n = draft.guides[i].length
    const shape =
      rail && section
        ? btn(
            'tx/guide/' + i,
            icon('curve', 14) + (n ? ' ' + n : ''),
            guide === i ? 'on' : '',
            'Shape track from ' + s.name + ' to ' + stops[(i + 1) % stops.length].name,
          )
        : ''
    return [
      String(i + 1),
      `<span data-preview="tx/draft/${i}">${ell(s.name)}</span>`,
      btn(
        'tx/insert/' + (i + 1),
        'After',
        guide === undefined && draft.at === i + 1 ? 'on' : '',
        'Insert after this stop',
      ),
      ...(rail ? [shape] : []),
      btn('tx/cut/' + i, icon('close', 13), 'clear', 'Remove stop from line'),
    ]
  })
  const close =
    stops.length >= 3
      ? btn(
          'tx/loop',
          loop ? 'Open loop' : 'Close loop',
          loop ? 'on' : '',
          loop
            ? 'Remove the return section to stop one'
            : 'Link the last stop to the first in both directions',
        )
      : ''
  const help = rail
    ? 'Use the curve tool beside a stop to shape the next section.'
    : 'Choose junctions connected in both directions.'
  const toolbar = section(
    heading(modes[mode] + ' · ' + (draft.existing ? 'Edit stops' : 'New line')),
    guide === undefined
      ? paragraph(
          'Reuse a stop to make an interchange. Click stop 1 again to close a loop. ' + help,
        )
      : '',
    rail ? railControls(problems) : '',
    buttons(
      btn('tx/save', 'Save line', 'solid'),
      btn(
        'tx/back',
        'Back',
        '',
        guide === undefined ? 'Remove preceding stop' : 'Remove last track point',
      ),
      btn('tx/cancel', 'Cancel'),
    ),
    buttons(
      btn(
        'tx/insert/0',
        'Prepend',
        guide === undefined && draft.at === 0 ? 'on' : '',
        'Insert stops at the start',
      ),
      btn(
        'tx/insert/' + stops.length,
        'Append',
        guide === undefined && draft.at === stops.length ? 'on' : '',
        'Insert stops at the end',
      ),
      close,
    ),
  )
  const columns = ['#', 'Stop', 'Insert', ...(rail ? ['Track'] : []), '']
  return toolbar + shape(draft, tracks, problems) + (items.length ? table(columns, items) : '')
}

function lineControls(network: TransitNetwork, line: Line) {
  const { id, mode, loop } = line
  const scheduling = loop
    ? 'Each direction starts at stop 1. Passengers can stay aboard across it.'
    : 'Both terminals share the schedule.'
  return section(
    heading(modes[mode]),
    input('tx/name', 'Line name', line.name, 'maxlength="40"'),
    `<label class="row"><span>Line colour</span><input type="color" data-field="tx/color" value="${colour(line)}"></label>`,
    field('headway', 'Headway (min)', line.headway / 60, 1, 120),
    field('capacity', 'Passengers', line.capacity, 1, 3000),
    field('dwell', 'Min. dwell (s)', line.dwell, 5, 180),
    time('first', 'First departure', line.first),
    time('last', 'End of service', line.last),
    input('tx/enabled', 'In service', line.enabled),
    mode === 'bus'
      ? input('tx/hold', 'Hold bunched buses', line.hold ?? false)
      : railControls(network.railExceptions.get(id) ?? [], true),
    buttons(btn('tx/edit/' + id, 'Edit stops'), btn('tx/delete', 'Remove line', 'danger')),
    paragraph(
      scheduling +
        ' Equal times give 24-hour service. Changing stops or opening or closing a loop cancels active trips on the line.',
    ),
  )
}

function stopControls(network: TransitNetwork, stop: Stop, catchment: boolean) {
  const linked = [...network.lines.values()].some((line) => line.stops.includes(stop.id))
  const station =
    stop.platform && stop.platform !== 'bus'
      ? row(modes[stop.platform], platform(stop).length + ' × ' + platform(stop).width + ' m') +
        field(
          'angle',
          'Heading (°)',
          Math.round(stopAngle(stop, network.serves.get(stop.id))),
          -180,
          180,
        ) +
        (stop.angle === undefined
          ? ''
          : btn(
              'tx/auto-angle',
              'Follow track',
              'wide',
              'Align the platform with its approaches',
            )) +
        row('Entrance', stop.entrance ? 'Street side' : 'At platform')
      : ''
  const help = linked ? 'Remove this stop from each line before deleting it. ' : ''
  return section(
    input('tx/name', 'Stop name', stop.name, 'maxlength="40"'),
    station,
    field('parking', 'P+R spaces', stop.parking, 0, 10000),
    input('tx/catchment', 'Walk radius', catchment),
    btn(
      'study/open/' + stop.id,
      'Walk access',
      'wide',
      'Trace walks from nearby district entrances and identify detours',
    ),
    buttons(
      btn('tx/place/move', 'Move stop'),
      linked ? '' : btn('tx/delete', 'Remove stop', 'danger'),
    ),
    paragraph(
      help +
        'Walking transfers are available within 220 m. Parking needs a street junction within 180 m.',
    ),
  )
}

export function controls(game: Game) {
  const { page, draft, line, stop, placing, catchment, run } = editing(game)
  const { network } = game.sim.transit
  if (run) return ''
  if (draft) return draftControls(draft)
  if (placing)
    return section(
      paragraph(
        'Click the new stop position. A nearby street junction can be used for buses and parking.',
      ),
      btn('tx/cancel', 'Cancel placement', 'wide'),
    )
  if (line) return lineControls(network, network.lines.get(line)!)
  if (stop) return stopControls(network, network.stops.get(stop)!, catchment)
  if (page === 'journeys') return ''
  if (page === 'stops')
    return section(
      heading('Place a stop or station'),
      buttons(
        btn('tx/place/new', 'Stop'),
        btn('tx/place/metro', 'Metro'),
        btn('tx/place/rail', 'Rail'),
      ),
      paragraph(
        'Place a station within 100 m of a street to align the platform with the curb. Include the station when drawing a line.',
      ),
    )
  return section(
    heading('New line'),
    buttons(btn('tx/new/bus', 'Bus'), btn('tx/new/metro', 'Metro'), btn('tx/new/rail', 'Rail')),
    paragraph(
      'Click existing stops to serve them. Empty ground adds a stop marker. For platform buildings, place Metro or Rail stations under Stops first.',
    ),
  )
}
