import type { Game } from '../../city/game.ts'
import { uses } from '../../core/model.ts'
import { options } from '../../region/options.ts'
import { demandReport } from '../../region/ui-report.ts'
import { editing, type Editor } from '../../transit/editor.ts'
import { passengerDetail, vehicleDetail } from '../../transit/inspect.ts'
import { lineHeader } from '../../transit/line-panel.ts'
import { lineDetail, stopDetail } from '../../transit/ui.ts'
import { comparison } from '../districts/panel.ts'
import { districtId } from '../district-modes.ts'
import { btn, esc, num, row } from '../html.ts'
import { detail } from '../panels.ts'
import { residentDetails, residentDirectory } from '../residents/panel.ts'
import { residentLink } from '../residents/link.ts'
import { demandAction } from '../roads/demand.ts'
import { roadTab, setRoadStats } from '../roads/inspection.ts'
import { View, type Selection } from '../view.ts'

const kinds: Record<string, Selection['type']> = {
  focus: 'road',
  'zone-id': 'zone',
  'node-id': 'node',
  vehicle: 'car',
  walker: 'walker',
}

export function currentTarget(game: Game, v: View) {
  if (v.tool === 'districts' && v.district && !v.boundary) return 'district-id/' + v.district
  if (v.tool === 'transit' && !v.stationWalk) {
    const tx = editing(game)
    if (tx.draft || tx.placing) return
    if (game.sim.transit.watching) return 'tx/passenger/' + game.sim.transit.watching
    if (tx.run) return 'tx/run/' + tx.run
    if (tx.line) return 'tx/line/' + tx.line
    if (tx.stop) return 'tx/stop/' + tx.stop
  }
  if (
    v.tool === 'inspect' &&
    v.selection &&
    !v.section &&
    !v.roadEdit &&
    !v.laneEdit &&
    !v.catchment
  ) {
    const type = v.selection.type
    const key = Object.keys(kinds).find((k) => kinds[k] === type)
    return key + '/' + v.selection.id
  }
}

export type Reading = { title: string; html: string }

export class FloatingReport {
  readonly command: string
  private game: Game
  private view = new View()
  private tx: Editor
  private id: number
  private key: string

  constructor(game: Game, source: View, command: string) {
    this.game = game
    this.command = command
    const split = command.lastIndexOf('/')
    this.key = command.slice(0, split)
    this.id = Number(command.slice(split + 1))
    const v = this.view
    v.roadMinutes = source.roadMinutes
    v.districtMinutes = source.districtMinutes
    v.districtPeriod = source.districtPeriod
    v.layer = source.layer
    v.mobilityMetric = source.mobilityMetric
    v.mobilityDirection = source.mobilityDirection
    const type = kinds[this.key]
    if (type) v.selection = { type, id: this.id }
    if (source.selection?.id === this.id && source.selection.type === type) {
      v.approach = source.approach
      if (type === 'road') setRoadStats(v, roadTab(source.selection))
    }
    const previous = editing(game)
    this.tx = {
      page: 'lines',
      group: previous.group,
      window: previous.window,
      period: previous.period,
      revision: game.revision,
      catchment: false,
    }
    if (this.key === 'tx/line') {
      this.tx.line = this.id
      if (previous.line === this.id && previous.section !== 'edit')
        this.tx.section = previous.section
    }
  }

  get passenger() {
    return this.key === 'tx/passenger' ? this.id : undefined
  }

  get endpoint() {
    return this.view.districtMinutes ? undefined : districtId(this.game, this.view.selection)
  }

  change(action: string) {
    const [key, arg, value] = action.split('/')
    const tx = this.tx,
      v = this.view
    switch (key) {
      case 'district':
        v.districtPeriod = Number(value)
        break
      case 'district-window':
        v.districtMinutes = Number(arg)
        break
      case 'road-window':
        v.roadMinutes = Number(arg)
        break
      case 'roadstats':
        setRoadStats(v, arg)
        break
      case 'od-mode':
      case 'od-view':
      case 'od-purpose':
        demandAction(this.game, v, key, arg)
        break
      case 'tx':
        tx.endpoint = undefined
        if (arg === 'section') tx.section = value as Editor['section']
        if (arg === 'group') tx.group = value as Editor['group']
        if (arg === 'period')
          tx.period =
            value === 'all' || value === 'now' ? value : (Number(value) as Editor['period'])
        if (arg === 'window')
          tx.window = value === 'live' ? undefined : (Number(value) as Editor['window'])
        break
    }
  }

  read(): Reading | undefined {
    const { game, view: v, tx, key, id } = this
    const { city, sim } = game
    const { network } = sim.transit
    switch (key) {
      case 'district-id':
        return comparison(game, id, v.districtPeriod)
      case 'tx/line': {
        const line = network.lines.get(id)
        if (line)
          return {
            title: line.name,
            html: lineHeader(game, line, tx) + lineDetail(game, line, sim.transit.frame(), tx),
          }
        return
      }
      case 'tx/stop': {
        const stop = network.stops.get(id)
        if (stop) return { title: stop.name, html: stopDetail(game, stop, sim.transit.frame(), tx) }
        return
      }
      case 'tx/passenger': {
        const frame = sim.transit.frame()
        const watched = frame.comparisons?.find((p) => p.id === id) ?? frame.watched
        return { title: 'Passenger ' + id, html: passengerDetail(game, { ...frame, watched }, id) }
      }
      case 'tx/run': {
        const run = sim.transit.frame().runs.find((r) => r.id === id)
        if (run) return { title: 'Transit vehicle ' + id, html: vehicleDetail(game, run, tx) }
        return
      }
      case 'residents/open': {
        const p = sim.residents.people.get(id)
        if (p) return { title: p.name, html: residentDetails(game, p) }
        return
      }
      case 'residents/zone': {
        const z = city.zones.find((z) => z.id === id)
        if (z) return { title: z.name + ' · Residents', html: residentDirectory(game, id) }
        return
      }
      case 'region': {
        const market = city.markets?.find((m) => m.id === id)
        if (!market) return
        const endpoints = options(city)
        const html = demandReport(
          market,
          sim.transit.frame().markets?.[id],
          sim.time,
          (link) =>
            endpoints.find(
              ({ link: l }) => l.kind === link.kind && l.ref === link.ref && l.stop === link.stop,
            )?.label,
        )
        return { title: market.name, html: '<section>' + html + '</section>' }
      }
    }
    const hit = v.selection!
    let title: string,
      summary = ''
    switch (hit.type) {
      case 'road': {
        const road = city.roads.find((r) => r.id === id)
        if (!road) return
        title = road.name || 'Road ' + id
        summary =
          row(
            'Junctions',
            [road.a, road.b].map((n) => btn('node-id/' + n, String(n), 'ref')).join(' ↔ '),
          ) +
          row('Lanes per direction', road.lanes) +
          row('Limit', road.speed + ' km/h')
        break
      }
      case 'zone': {
        const z = city.zones.find((z) => z.id === id)
        if (!z) return
        title = z.name
        summary =
          row('Use', esc(uses[z.use])) +
          row('In use / capacity', num(z.occupied) + ' / ' + num(z.capacity))
        break
      }
      case 'node': {
        const node = sim.graph.nodes.get(id)
        if (!node) return
        title = node.name || node.gateway?.name || 'Junction ' + id
        summary = row('Control', esc(node.control))
        break
      }
      case 'walker':
      case 'car':
        title = (hit.type === 'walker' ? 'Pedestrian ' : 'Vehicle ') + id
        summary = residentLink(game, hit.type, id)
    }
    return { title, html: '<section>' + summary + detail(game, hit, v) + '</section>' }
  }
}
