import type { City, Point } from '../core/model.ts'
import { distance, mix, project } from '../core/geometry.ts'
import { service } from './model.ts'
import type { Line, Mode, Stop } from './model.ts'
import { alignment, railIssues, unchangedSection } from './rail.ts'

export type Draft = {
  mode: Mode
  existing?: number
  stops: Stop[]
  at: number
  next: number
  loop: boolean
  guides: Point[][]
  guide?: number
}

// A guide belongs to the section after its stop. When a new stop divides
// that section, split its guides at the closest segment of the polyline.
function insertStop(draft: Draft, stop: Stop) {
  const { at, stops, guides, loop } = draft
  const before = at === 0 && loop ? stops.length - 1 : at - 1
  const after = at === stops.length && loop ? 0 : at
  let rest: Point[] = []
  if (stops[before] && stops[after] && guides[before].length) {
    const points = [stops[before], ...guides[before], stops[after]]
    let best = Infinity,
      split = 0
    for (let i = 1; i < points.length; i++) {
      const gap = project([points[i - 1], points[i]], stop).distance
      if (gap < best) {
        best = gap
        split = i - 1
      }
    }
    rest = guides[before].splice(split)
  }
  stops.splice(at, 0, stop)
  guides.splice(at, 0, rest)
  draft.at++
}

function cut(draft: Draft, index: number) {
  const { stops, guides } = draft
  if (draft.loop || (index > 0 && index < stops.length - 1)) {
    const before = index === 0 ? stops.length - 1 : index - 1
    guides[before].push(...guides[index])
  }
  stops.splice(index, 1)
  guides.splice(index, 1)
  if (stops.length < 3) draft.loop = false
  if (!draft.loop && stops.length) guides[stops.length - 1] = []
  if (draft.at > index) draft.at--
  draft.guide = undefined
}

// The map preview uses the same edit as a click on the drawing.
export function addPoint(
  draft: Draft,
  point: Point,
  existing: Stop | undefined,
  create: () => Stop,
  snapped = true,
) {
  const { stops, guide } = draft
  if (guide !== undefined) {
    const guides = draft.guides[guide]
    const prior = guides.at(-1) ?? stops[guide]
    const next = stops[(guide + 1) % stops.length]
    if (distance(prior, point) < 12 || distance(next, point) < 12)
      return 'Space track points at least 12 m apart.'
    guides.push({ x: point.x, y: point.y })
    return
  }
  if (existing === stops[0] && stops.length >= 3 && draft.at === stops.length) {
    draft.loop = true
    return
  }
  if (existing && stops.some((s) => s.id === existing.id))
    return 'Each stop can appear once per line.'
  if (stops.some((s) => distance(s, point) < 12)) return 'Move at least 12 m from the other stops.'
  if (draft.mode === 'bus' && !existing && !snapped)
    return 'Choose a street or avenue junction within 180 m.'
  const stop = existing ?? create()
  if (!existing) draft.next--
  insertStop(draft, stop)
}

export function editDraft(draft: Draft, key: string, index: number) {
  switch (key) {
    case 'insert':
      draft.guide = undefined
      draft.at = index
      break
    case 'loop':
      if (draft.stops.length >= 3) {
        draft.loop = !draft.loop
        draft.guide = undefined
      }
      break
    case 'guide':
      draft.guide = draft.guide === index ? undefined : index
      break
    case 'straight':
      if (draft.guide !== undefined) draft.guides[draft.guide] = []
      break
    case 'cut':
      cut(draft, index)
      break
    case 'back':
      if (draft.guide !== undefined) draft.guides[draft.guide].pop()
      else if (draft.at > 0) cut(draft, draft.at - 1)
      break
    default:
      return false
  }
  return true
}

function issues(draft: Draft) {
  const { stops, mode, guides, loop } = draft
  return railIssues(mode, stops, alignment(stops, mode, guides, loop))
}

// Pull the guides towards equally spaced points on the chord. Changing the
// first or last point can also change the tangent of an adjoining section.
export function easeCurve(draft: Draft) {
  const { stops, guides, guide } = draft
  if (guide === undefined) return
  const before = issues(draft).filter((p) => p.index !== guide)
  const a = stops[guide],
    b = stops[(guide + 1) % stops.length]
  const original = guides[guide]
  const target = original.map((_, i) => mix(a, b, (i + 1) / (original.length + 1)))
  const proposal = guides.slice()
  for (const ratio of [0.125, 0.25, 0.5, 0.75, 1]) {
    proposal[guide] = original.map((point, i) => mix(point, target[i], ratio))
    const remaining = issues({ ...draft, guides: proposal })
    if (remaining.every((p) => before.some((q) => unchangedSection(p, q)))) {
      guides[guide] = proposal[guide]
      return
    }
  }
  return 'Points unchanged. Clear points, change the platform heading or move a stop.'
}

export function prepareLine(draft: Draft) {
  if (draft.stops.length < 2) return 'Select at least two stops.'
  if (draft.mode !== 'bus' && issues(draft).length)
    return 'Cannot save until the sections below meet the rail limits.'
  return (city: City) => commitDraft(city, draft)
}

function commitDraft(city: City, draft: Draft) {
  const { mode } = draft
  const { stops, lines } = (city.transit ??= { stops: [], lines: [] })
  const sequence = draft.stops.map((stop) => {
    if (stop.id > 0) return stop.id
    const id = city.next++
    stops.push({ ...stop, id })
    return id
  })
  let line: Line
  if (draft.existing) {
    line = lines.find((l) => l.id === draft.existing)!
    line.stops = sequence
  } else {
    const prefix = { bus: 'B', metro: 'M', rail: 'R' }[mode]
    let n = 1
    while (lines.some((l) => l.name === prefix + n)) n++
    line = service(city.next++, prefix + n, mode, sequence)
    lines.push(line)
  }
  if (draft.loop) line.loop = true
  else delete line.loop
  const guides = draft.guides.slice(0, draft.loop ? sequence.length : sequence.length - 1)
  if (guides.some((points) => points.length)) line.guides = guides
  else delete line.guides
  return line.id
}
