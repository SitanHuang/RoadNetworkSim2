import type { Game } from '../city/game.ts'
import type { City, Point } from '../core/model.ts'
import { inside } from '../core/geometry.ts'
import type { Line, Stop } from './model.ts'
import type { Editor } from './editor.ts'
import { alignment, railWarnings } from './rail.ts'

export function newStop(city: City, p: Point, id: number, count: number) {
  const zone = city.zones.find((z) => inside(z.polygon, p))
  const crossing = city.nodes.find((n) => n.x === p.x && n.y === p.y)
  const road =
    crossing && city.roads.find((r) => (r.a === crossing.id || r.b === crossing.id) && r.name)
  const name = zone?.name || road?.name || 'Stop ' + count
  return { id, x: p.x, y: p.y, name, parking: 0 }
}

function lineWarning(game: Game, line: Line, change?: Stop) {
  const stops = line.stops.map((id) =>
    change?.id === id ? change : game.sim.transit.network.stops.get(id)!,
  )
  const tracks = alignment(stops, line.mode, line.guides, line.loop)
  const first = railWarnings(line.mode, stops, tracks)[0]
  return first && line.name + ' · ' + first
}

export function stopWarning(game: Game, stop: Stop) {
  for (const line of game.sim.transit.network.lines.values()) {
    if (!line.enforce || !line.stops.includes(stop.id)) continue
    const warning = lineWarning(game, line, stop)
    if (warning) return warning
  }
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(n)))
function setLine(line: Line, key: string, value: number | string | boolean) {
  switch (key) {
    case 'color':
      line.color = String(value)
      break
    case 'name':
      line.name = String(value).trim() || line.name
      break
    case 'enabled':
      line.enabled = Boolean(value)
      break
    case 'enforce':
      line.enforce = Boolean(value)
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
  if (field === 'angle' && editor.stop) {
    const stop = game.sim.transit.network.stops.get(editor.stop)!
    editor.warning = stopWarning(game, { ...stop, angle: clamp(Number(value), -180, 180) })
    if (editor.warning) return
  }
  if (field === 'enforce' && editor.line && !editor.draft && value) {
    editor.warning = lineWarning(game, game.sim.transit.network.lines.get(editor.line)!)
    if (editor.warning) return
  }
  if (field === 'enforce' && editor.draft) editor.draft.enforce = Boolean(value)
  else if (field === 'catchment') editor.catchment = Boolean(value)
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
        if (field === 'name') stop.name = String(value).trim() || stop.name
        if (field === 'parking') stop.parking = clamp(Number(value), 0, 10000)
        if (field === 'angle') stop.angle = clamp(Number(value), -180, 180)
      }
    })
}
