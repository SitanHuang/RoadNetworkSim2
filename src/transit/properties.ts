import type { Game } from '../city/game.ts'
import type { City, Point } from '../core/model.ts'
import { inside } from '../core/geometry.ts'
import type { Line, Stop } from './model.ts'
import type { Editor } from './editor.ts'
import { alignment, railIssues, unchangedSection } from './rail.ts'

export function newStop(city: City, p: Point, id: number, count: number) {
  const zone = city.zones.find((z) => inside(z.polygon, p))
  const crossing = city.nodes.find((n) => n.x === p.x && n.y === p.y)
  const road =
    crossing && city.roads.find((r) => (r.a === crossing.id || r.b === crossing.id) && r.name)
  const name = zone?.name || road?.name || 'Stop ' + count
  return { id, x: p.x, y: p.y, name, parking: 0 }
}

export function stopWarning(game: Game, stop: Stop) {
  const { network } = game.sim.transit
  for (const line of network.lines.values()) {
    if (line.mode === 'bus' || !line.stops.includes(stop.id)) continue
    const stops = line.stops.map((id) => (id === stop.id ? stop : network.stops.get(id)!))
    const tracks = alignment(stops, line.mode, line.guides, line.loop)
    const prior = network.railExceptions.get(line.id)
    for (const issue of railIssues(line.mode, stops, tracks)) {
      const i = issue.index
      // Allow repairs at one station while unrelated sections of an old
      // save still need work. Every changed section must pass the limits.
      if (
        stops[i] !== stop &&
        stops[(i + 1) % stops.length] !== stop &&
        prior?.some((p) => unchangedSection(p, issue))
      )
        continue
      return line.name + ' · ' + issue.message
    }
  }
}

export function setHeading(game: Game, editor: Editor, angle: number | undefined) {
  const stop = game.sim.transit.network.stops.get(editor.stop!)!
  editor.warning = stopWarning(game, { ...stop, angle })
  if (editor.warning) return
  game.edit((city) => {
    const changed = city.transit!.stops.find((s) => s.id === stop.id)!
    if (angle === undefined) delete changed.angle
    else changed.angle = angle
  })
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(n)))
function setLine(line: Line, key: string, value: number | string | boolean) {
  switch (key) {
    case 'enabled':
      line.enabled = Boolean(value)
      break
    case 'hold':
      line.hold = Boolean(value)
      break
    case 'headway':
      line.headway = clamp(Number(value), 1, 120) * 60
      break
    case 'capacity':
      line.capacity = clamp(Number(value), 1, 3000)
      break
    case 'dwell':
      line.dwell = clamp(Number(value), 5, 180)
      break
    case 'first':
    case 'last': {
      const [h, m] = String(value).split(':').map(Number)
      if (Number.isFinite(h + m)) line[key] = h * 3600 + m * 60
      break
    }
  }
}

export function changeProperty(
  game: Game,
  editor: Editor,
  key: string,
  value: string | number | boolean,
) {
  const field = key.split('/')[1]
  editor.warning = undefined
  if (field === 'color' && editor.line)
    return game.metadata({ type: 'line', id: editor.line, color: String(value) })
  if (field === 'name') {
    const name = String(value).trim()
    if (name && editor.line) game.metadata({ type: 'line', id: editor.line, name })
    if (name && editor.stop) game.metadata({ type: 'stop', id: editor.stop, name })
    return
  }
  if (field === 'angle' && editor.stop) {
    return setHeading(game, editor, clamp(Number(value), -180, 180))
  }
  if (field === 'enabled' && editor.line && value) {
    const first = game.sim.transit.network.railExceptions.get(editor.line)?.[0]
    if (first) {
      editor.warning = 'Repair the track before restarting service. ' + first.message
      return
    }
  }
  if (field === 'catchment') editor.catchment = Boolean(value)
  else
    game.edit((city) => {
      const plan = city.transit!
      if (editor.line)
        setLine(
          plan.lines.find((l) => l.id === editor.line)!,
          field,
          value,
        )
      if (editor.stop) {
        const stop = plan.stops.find((s) => s.id === editor.stop)!
        if (field === 'parking') stop.parking = clamp(Number(value), 0, 10000)
      }
    })
}
