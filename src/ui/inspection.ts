import type { Game } from '../city/game.ts'
import { editing, restoreEditing } from '../transit/editor.ts'
import { el } from './html.ts'
import { search } from './panels.ts'
import { tools, type View } from './view.ts'

// Keep the original selection object. Road tabs and demand filters are keyed by it.
const remembered = [
  'x',
  'y',
  'zoom',
  'tool',
  'selection',
  'approach',
  'intent',
  'follow',
  'layer',
  'underground',
  'timeline',
  'mapMinutes',
  'roadMinutes',
  'byDirection',
  'trafficMetric',
  'growthMetric',
  'demandSector',
  'mobilityMetric',
  'mobilityDirection',
  'mobilityMeasure',
  'district',
  'districtPeriod',
  'districtMinutes',
  'catchment',
  'routeStart',
  'routeEnd',
  'comparison',
  'stationWalk',
  'boundary',
  'points',
  'tangent',
  'calibrate',
  'roadEdit',
  'section',
  'laneEdit',
] satisfies (keyof View)[]

function inspection(game: Game, v: View) {
  const view = Object.fromEntries(remembered.map((key) => [key, v[key]]))
  const transit = v.tool === 'transit' ? { ...editing(game) } : undefined
  const watching = game.sim.transit.watching
  const {
    activeJourneys,
    sim: { tick },
  } = game
  return () => {
    v.reset()
    Object.assign(v, view)
    if (transit) restoreEditing(game, transit)
    game.sim.transit.watch(watching)
    // While paused, reuse the current count until the first district frame arrives.
    // Otherwise the temporary loading message changes the scroll position.
    if (game.sim.tick === tick) game.activeJourneys = activeJourneys
    el('map').style.cursor = v.tool === 'inspect' ? 'default' : 'crosshair'
  }
}

export function panelPosition(root: HTMLElement) {
  const content = root.querySelector('#modal') ?? root
  const groups = Array.from(content.querySelectorAll('details'), (item) => item.open)
  const scrollers = () => [
    root,
    ...content.querySelectorAll<HTMLElement>('.tx-matrix,.tx-intent,.corridor-grid,#cal-rows'),
  ]
  const positions = scrollers().map((el) => [el.scrollLeft, el.scrollTop])
  return () => {
    content.querySelectorAll('details').forEach((item, i) => (item.open = groups[i]))
    scrollers().forEach((el, i) => {
      if (positions[i]) el.scrollTo(positions[i][0], positions[i][1])
    })
  }
}

function originName(game: Game, v: View) {
  if (v.tool === 'transit') {
    const { line, stop, run } = editing(game)
    const { network, watching } = game.sim.transit
    if (line) return network.lines.get(line)!.name
    if (stop) return network.stops.get(stop)!.name
    if (run) return 'Vehicle ' + run
    if (watching) return 'Passenger ' + watching
  }
  return el('panel').querySelector('h1')?.textContent || tools[v.tool]
}

export type Report = { name: string; open: () => void }

function origin(game: Game, v: View, report?: Report) {
  const panel = el('panel')
  const restore = inspection(game, v)
  const position = panelPosition(panel)
  const query = panel.querySelector<HTMLInputElement>('#query')?.value
  return {
    name: report?.name ?? originName(game, v),
    revision: game.revision,
    back(render: () => void) {
      restore()
      render()
      if (query !== undefined) {
        const input = el('query') as HTMLInputElement
        input.value = query
        el('results').innerHTML = search(game.city, query)
      }
      position()
      report?.open()
    },
  }
}

export function backButton(id: string, name?: string) {
  const button = el(id)
  button.hidden = !name
  if (name) {
    const text = 'Back to ' + name
    button.querySelector('span')!.textContent = text
    button.title = text + ' (Backspace)'
  }
}

export class InspectionHistory {
  private entries: ReturnType<typeof origin>[] = []

  clear() {
    this.entries.length = 0
  }

  remember(game: Game, v: View, report?: Report) {
    this.entries.push(origin(game, v, report))
    if (this.entries.length > 32) this.entries.shift()
  }

  update(game: Game, v: View) {
    const last = this.entries.at(-1)
    if (last && last.revision !== game.revision) this.clear()
    const tx = v.tool === 'transit' && editing(game)
    const busy =
      v.laneEdit ||
      v.section ||
      v.roadEdit ||
      v.boundary ||
      v.stationWalk ||
      v.catchment ||
      (tx && (tx.placing || tx.draft))
    backButton('inspection-back', busy ? undefined : this.entries.at(-1)?.name)
  }

  back(render: () => void) {
    this.entries.pop()?.back(render)
  }
}
