import { densityKey } from '../density.ts'
import { separateDirections } from './directions.ts'
import { progressionTotals, progressionDefinition, progressionBands } from '../roads/progression.ts'
import { arrivalShare, greenShare } from '../roads/arrivals.ts'
import { spillBands, spillDefinition } from '../roads/spillback.ts'
import { updateTimeline } from './timeline.ts'
import { signalTotals, greenLabel, signalBands, greenDefinition } from '../roads/signals.ts'
import { frequencyBands } from '../roads/queue-frequency.ts'
import { pressureBands } from '../roads/queue-pressure.ts'
import { isLandMetric, landSurvey } from '../land/maps.ts'
import { growthColours } from '../development-overview.ts'
import { mobilityLegend } from '../mobility/overview.ts'
import { uses, type Use } from '../../core/model.ts'
import type { Game } from '../../city/game.ts'
import { btn, el, metres } from '../html.ts'
import { firstRoadMinute, history } from '../../city/road-history.ts'
import { recordedMinutes } from '../roads/history.ts'
import { individual } from '../scale.ts'
import type { View } from '../view.ts'
import { colors, flows, speeds, type Context, type Overlays } from './drawing.ts'

function scaleInterval(z: number) {
  const step = 10 ** Math.floor(Math.log10(110 / z))
  return [5, 2, 1].find((n) => n * step * z <= 110)! * step
}

function legend(
  {
    layer,
    growthMetric,
    mobilityMetric,
    mobilityMeasure,
    trafficMetric,
    catchment,
    mapMinutes,
  }: View,
  { aggregate, zoning, movement }: Overlays,
  game: Game,
): readonly (readonly [string, string])[] {
  if (catchment) return catchment.legend
  if (layer === 'speed' && trafficMetric === 'spillback') return spillBands
  if (layer === 'speed' && trafficMetric === 'signals') return signalBands
  if (layer === 'speed' && trafficMetric === 'progression') return progressionBands
  if (layer === 'growth')
    return isLandMetric(growthMetric)
      ? landSurvey(game, growthMetric).legend
      : growthColours[growthMetric]
  if (layer === 'mobility') return mobilityLegend(mobilityMetric, mobilityMeasure)
  if (layer === 'speed' && trafficMetric === 'frequency') return frequencyBands
  if (layer === 'speed')
    return trafficMetric === 'queue'
      ? pressureBands
      : [...speeds, ['#d8a496', mapMinutes ? 'Pale · sparse or brief' : 'Pale · 1–2 obs.']]
  if (layer === 'flow') return flows
  if (aggregate)
    return [
      ...(movement ? [['#99a2a8', 'Moving sample'] as const] : []),
      ['#d9a540', 'Queued ≥4%'],
      ['#da7027', '>18%'],
      ['#bd3a20', '>40% of directional storage'],
    ]
  if (zoning) return Object.entries(uses).map(([k, l]) => [colors[k as Use], l])
  return []
}

export function updateScale(v: View) {
  const z = v.zoom,
    d = scaleInterval(z)
  const scale = el('scale')
  const caption = metres(d)
  if (scale.textContent !== caption) {
    const label = document.createElement('span')
    label.textContent = caption
    scale.replaceChildren(label)
  }
  scale.style.width = d * z + 'px'
  el('extent').textContent =
    (v.width / z / 1000).toFixed(2) + ' × ' + (v.height / z / 1000).toFixed(2) + ' km'
}

export function mapPeriod(minutes: number) {
  return !minutes ? 'Live' : minutes < 60 ? minutes + 'm' : minutes / 60 + 'h'
}

const grouped =
  'Readings are grouped by quarter hour. The first quarter is omitted if it starts before the selected period.'

export function mapWindowButtons(v: View) {
  const frequency = v.layer === 'speed' && v.trafficMetric === 'frequency'
  const signals = v.layer === 'speed' && v.trafficMetric === 'signals'
  const spill = v.layer === 'speed' && v.trafficMetric === 'spillback'
  const progression = v.layer === 'speed' && v.trafficMetric === 'progression'
  const pressure = v.layer === 'speed' && v.trafficMetric === 'queue'
  const split = separateDirections(v)
  const toggle =
    v.layer === 'speed'
      ? btn(
          'traffic-metric/speed',
          'Speed',
          v.trafficMetric === 'speed' ? 'on' : '',
          'Mean speed as a share of the limit. Slow traffic appears pale with fewer than three vehicle observations. In historical views, it also appears pale when queues occur in under 10% of readings and use under 4% of storage on average' +
            (split ? ' in that direction.' : ' in each direction.'),
        ) +
        btn(
          'traffic-metric/queue',
          'Queues',
          pressure ? 'on' : '',
          (split
            ? 'Each direction is shown separately. '
            : 'Higher of the two directional estimates. ') +
            'Each vehicle below 5 km/h counts as 7 m of lane space.',
        ) +
        btn(
          'traffic-metric/frequency',
          'Frequency',
          frequency ? 'on' : '',
          'Share of ten-second readings with a queue. ' +
            (split
              ? 'Each direction is shown separately.'
              : 'The more frequently queued direction sets the colour.'),
        ) +
        btn('traffic-metric/signals', 'Signals', signals ? 'on' : '', greenDefinition) +
        btn(
          'traffic-metric/progression',
          'Progression',
          progression ? 'on' : '',
          progressionDefinition,
        ) +
        btn('traffic-metric/spillback', 'Spillback', spill ? 'on' : '', spillDefinition)
      : ''
  const live = pressure
    ? 'Queue at the latest ten-second sample'
    : v.layer === 'flow'
      ? 'Vehicle exits in the last complete minute' +
        (separateDirections(v) ? ' by direction' : ', both directions')
      : 'Mean speed at the latest 10-second sample, relative to the speed limit'
  const metric = progression
    ? progressionDefinition
    : spill
      ? spillDefinition
      : signals
        ? greenDefinition
        : frequency
          ? 'Share of ten-second readings with at least one vehicle under 5 km/h'
          : pressure
            ? 'Mean queue as a share of directional storage, including quiet minutes'
            : v.layer === 'flow'
              ? 'Mean exits per minute' +
                (separateDirections(v) ? ' by direction' : ' in both directions')
              : 'Mean speed from ten-second readings, weighted by vehicle observations relative to each minute’s speed limit'
  return (
    toggle +
    btn(
      'directions',
      'By direction',
      v.byDirection ? 'on' : '',
      'Separate the two directions of travel at street scale. Each colour is on the driver’s right. Zoom in to see arrows.',
    ) +
    [0, 15, 30, 60, 180, 360, 720, 1440]
      .filter((duration) => duration || !(frequency || signals || spill || progression))
      .map((duration) =>
        btn(
          'map-window/' + duration,
          mapPeriod(duration),
          v.mapMinutes === duration ? 'on' : '',
          duration
            ? mapPeriod(duration) + ' · ' + metric + (duration > 180 ? '. ' + grouped : '')
            : live,
        ),
      )
      .join('') +
    btn('timeline/open', 'Timeline', '', 'Compare quarter-hour queues or volume across the day')
  )
}

function mapControls(v: View, samples: number, signalText: string) {
  const controls = document.createElement('div')
  controls.className = 'map-windows'
  controls.setAttribute('role', 'group')
  controls.setAttribute('aria-label', 'Map averaging period')
  controls.innerHTML = mapWindowButtons(v)
  if (v.byDirection && !separateDirections(v)) {
    const hint = document.createElement('span')
    hint.textContent = 'Zoom in to separate directions'
    controls.append(hint)
  }
  if (v.mapMinutes) {
    const info = document.createElement('span')
    const frequency =
      v.layer === 'speed' && (v.trafficMetric === 'frequency' || v.trafficMetric === 'spillback')
    const signals = v.layer === 'speed' && v.trafficMetric === 'signals'
    const progression = v.layer === 'speed' && v.trafficMetric === 'progression'
    info.textContent =
      signals || progression
        ? signalText
        : frequency
          ? samples
            ? samples.toLocaleString('en-US') + ' samples'
            : v.trafficMetric === 'spillback'
              ? 'No spillback readings'
              : 'No ten-second history'
          : samples
            ? samples + '/' + v.mapMinutes + ' min'
            : 'Waiting for first minute'
    if (v.vehicles && individual(v.zoom, v.detail)) info.textContent += ' · Live vehicles'
    info.title =
      (progression
        ? progressionDefinition
        : signals
          ? greenDefinition
          : frequency
            ? 'Ten-second readings with or without a queue. Older saves may have fewer readings.'
            : 'Minutes recorded within this period. New roads may have fewer readings.') +
      (v.mapMinutes > 180 ? ' ' + grouped : '') +
      (v.layer === 'speed' && v.trafficMetric === 'speed'
        ? ' Grey roads had no observed vehicles.'
        : '')
    controls.append(info)
  }
  return controls
}

export function updateGuides(game: Game, v: View, layers: Overlays) {
  const key = el('legend')
  if (layers.thematic && v.timeline !== undefined) {
    key.classList.add('thematic', 'timeline')
    updateTimeline(key, game, v)
    return
  }
  key.classList.remove('timeline')
  const frequency =
    v.layer === 'speed' && (v.trafficMetric === 'frequency' || v.trafficMetric === 'spillback')
  const samples = frequency
    ? history(game).constraints.report(
        0,
        firstRoadMinute(game, v.mapMinutes),
        history(game).minute,
      )[v.trafficMetric === 'spillback' ? 'spillSamples' : 'samples']
    : layers.thematic && v.mapMinutes
      ? recordedMinutes(game, v.mapMinutes)
      : 0
  const signals =
    layers.thematic && v.layer === 'speed' && v.trafficMetric === 'signals'
      ? signalTotals(game, v.mapMinutes)
      : undefined
  const progression =
    layers.thematic && v.layer === 'speed' && v.trafficMetric === 'progression'
      ? progressionTotals(game, v.mapMinutes)
      : undefined
  const signalText = progression
    ? progression.arrivals
      ? arrivalShare(progression) + ' on green · ' + greenShare(progression) + ' green time'
      : 'No fixed-signal detections'
    : signals
      ? signals.greens
        ? 'Missed ' + greenLabel(signals)
        : 'No queued greens recorded'
      : ''
  const version = [
    signalText,
    v.layer,
    v.growthMetric,
    v.layer === 'growth' &&
      isLandMetric(v.growthMetric) &&
      landSurvey(game, v.growthMetric).legend.join('/'),
    v.layer === 'growth' && game.revision,
    v.mobilityMetric,
    v.mobilityMeasure,
    !!game.city.mobility,
    v.catchment?.minutes,
    v.trafficMetric,
    v.byDirection,
    separateDirections(v),
    layers.aggregate,
    layers.movement,
    layers.zoning,
    v.mapMinutes,
    samples,
    v.vehicles,
    individual(v.zoom, v.detail),
  ].join('/')
  if (key.dataset.version === version) return
  key.dataset.version = version
  key.classList.toggle('thematic', layers.thematic)
  key.replaceChildren(
    ...(v.layer === 'mobility' && !game.city.mobility && !v.catchment
      ? []
      : legend(v, layers, game)
    ).map(([color, title]) => {
      const entry = document.createElement('span')
      const dot = document.createElement('i')
      dot.className = 'dot'
      dot.style.background = color
      entry.append(dot, title)
      return entry
    }),
  )
  if (
    layers.zoning &&
    !layers.aggregate &&
    !v.catchment &&
    (v.layer === 'zones' || v.layer === 'network')
  ) {
    key.append(densityKey(colors.office))
  }
  if (layers.thematic) key.append(mapControls(v, samples, signalText))
}

export function drawRulers(ctx: Context, v: View, ratio: number) {
  const z = v.zoom,
    d = scaleInterval(z)
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f1f3f5'
  ctx.fillRect(0, 0, v.width, 17)
  ctx.fillRect(0, 0, 20, v.height)
  ctx.strokeStyle = '#b8c1c6'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(20.5, v.height)
  ctx.lineTo(20.5, 16.5)
  ctx.lineTo(v.width, 16.5)
  ctx.stroke()
  ctx.font = '10px monospace'
  ctx.fillStyle = '#606b71'
  const start = v.world({ x: 0, y: 0 })
  const tick = d * z < 65 ? d * 2 : d
  for (const vertical of [false, true]) {
    const origin = vertical ? start.y : start.x
    const max = vertical ? v.height : v.width
    ctx.save()
    for (let j = Math.floor((origin * 5) / tick); (j * tick) / 5 < origin + max / z; j++) {
      const pos = Math.round(((j * tick) / 5 - origin) * z)
      if (pos < 24) continue
      const major = j % 5 === 0
      if (vertical) ctx.fillRect(major ? 14 : 17, pos, major ? 6 : 3, 1)
      else ctx.fillRect(pos, major ? 11 : 14, 1, major ? 5 : 2)
      if (!major) continue
      ctx.save()
      if (vertical) {
        ctx.translate(8, pos)
        ctx.rotate(-Math.PI / 2)
      } else ctx.translate(pos, 6)
      ctx.fillText(String(Math.round((j * tick) / 5)), 0, 0)
      ctx.restore()
    }
    ctx.restore()
  }
  ctx.fillText('m', 9, 7)
}
