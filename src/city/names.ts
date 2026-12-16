import { continuation } from './road-corridors.ts'
import type { City, Road, Zone } from '../core/model.ts'

export type Naming = 'en' | 'zh' | 'off'
export type Generated = { group: number; label: string }

const packs = {
  en: {
    roots:
      'Ash Birch Brook Cedar Cherry Church Clay Crown Dale Elm Fern Field Glen Green Hart Hazel Heath Hill King Lake Linden Maple Mill Oak Park Pine Quarry Reed Ridge River Rose Silver Spring Stone Swan Vale Water West Willow Wood'.split(
        ' ',
      ),
    ends: 'bank bourne bridge brook bury cliff crest dale field ford gate haven hill land mere mill moor ridge side stone ton vale view well wick wood'.split(
      ' ',
    ),
    street: [' Street', ' Road', ' Lane'],
    avenue: [' Avenue', ' Boulevard'],
    ramp: [' Slip Road', ' Link'],
    highway: [' Expressway', ' Parkway'],
    housing: [' Heights', ' Park', ' Green', ' Common'],
    office: [' Centre', ' Square'],
    retail: [' Market', ' Arcade'],
    school: [' Academy', ' School'],
    stadium: [' Stadium', ' Arena'],
    airport: [' Airport'],
    industry: [' Works', ' Industrial Park'],
    leisure: [' Gardens', ' Park'],
    hospital: [' Hospital'],
  },
  zh: {
    roots: [
      ...'东南西北望清金银平永新长安建海文朝春华景林柳石云玉白双松青秀桥龙月香紫嘉明顺兴锦天',
    ],
    ends: [...'安和平盛兴宁华春园湖城桥湾河山林阳源门新岭台苑里溪泉'],
    street: ['路', '街', '巷'],
    avenue: ['大街', '大道'],
    ramp: ['匝道', '联络线'],
    highway: ['高速公路', '快速路'],
    housing: ['家园', '新村', '小区', '苑'],
    office: ['中心', '商务区'],
    retail: ['广场', '商街'],
    school: ['中学', '小学'],
    stadium: ['体育场', '体育中心'],
    airport: ['机场'],
    industry: ['工业园', '科技园'],
    leisure: ['公园', '文化园'],
    hospital: ['医院'],
  },
}

function label(city: City, object: Road | Zone, group: number, used: Set<string>) {
  const pack = packs[city.naming === 'zh' ? 'zh' : 'en']
  const suffixes = pack['kind' in object ? object.kind : object.use]
  const start = Math.imul(group, 0x9e3779b9) >>> 0
  const suffix = suffixes[(start >>> 10) % suffixes.length]
  const size = pack.roots.length * pack.ends.length
  for (let i = 0; i < size; i++) {
    const index = (start + i * 31) % size
    const first = pack.roots[index % pack.roots.length]
    const end = pack.ends[Math.floor(index / pack.roots.length)]
    const name = first + end + suffix
    if (first.toLowerCase() !== end && !used.has(name)) return name
  }
  return pack.roots[group % pack.roots.length] + group + suffix
}

function active(city: City) {
  return city.naming && city.naming !== 'off'
}

export function nameDistrict(city: City, zone: Zone) {
  if (!active(city)) return
  zone.name = label(city, zone, zone.id, new Set(city.zones.map((z) => z.name)))
  zone.generated = { group: zone.id, label: zone.name }
}

export function nameNew(city: City, roads: Road[]) {
  const first = roads[0]
  if (!active(city) || first.name) return first.name
  const group = first.id
  const name = label(city, first, group, new Set(city.roads.map((r) => r.name)))
  for (const road of roads) {
    road.name = name
    road.generated = { group, label: name }
  }
  return name
}

export function renameGenerated(city: City) {
  if (!active(city)) return
  const all = [...city.roads, ...city.zones]
  const used = new Set(all.filter((e) => e.generated?.label !== e.name).map((e) => e.name))
  const groups = new Map<number, string>()
  for (const e of all) {
    if (!e.generated || e.generated.label !== e.name) continue
    const { group } = e.generated
    const name = groups.get(group) ?? label(city, e, group, used)
    groups.set(group, name)
    used.add(name)
    e.generated = { group, label: name }
    e.name = name
  }
}

// A generated extension can join the named street at either end. Measure
// the local tangents so that a bend further up the street has no influence.
export function nameExtension(city: City, pieces: Road[]) {
  let match: Road | undefined
  let best = Math.cos(Math.PI / 6)
  function preferred(candidate: Road, other: Road) {
    const manual = candidate.generated?.label !== candidate.name
    const previous = other.generated?.label !== other.name
    return manual === previous ? candidate.id < other.id : manual
  }
  function heading(r: Road, id: number) {
    const from = r.a === id ? r.points[0] : r.points.at(-1)!
    const to = r.a === id ? r.points[1] : r.points.at(-2)!
    return Math.atan2(to.y - from.y, to.x - from.x)
  }
  for (const [segment, node] of [
    [pieces[0], pieces[0].a],
    [pieces.at(-1)!, pieces.at(-1)!.b],
  ] as const) {
    const axis = heading(segment, node)
    for (const r of city.roads) {
      if (
        (r.a !== node && r.b !== node) ||
        !r.name ||
        r.roundabout ||
        (r.kind !== 'street' && r.kind !== 'avenue')
      )
        continue
      const alignment = -Math.cos(heading(r, node) - axis)
      const tied = Math.abs(alignment - best) < 1e-10
      if (tied ? !match || preferred(r, match) : alignment > best) {
        match = r
        best = alignment
      }
    }
  }
  if (!match) return nameNew(city, pieces)
  return inheritName(match, pieces)
}

function inheritName(match: Road, pieces: Road[]) {
  for (const piece of pieces) {
    piece.name = match.name
    if (match.generated?.label === match.name) piece.generated = { ...match.generated }
  }
  return match.name
}

// Only the two ends of a stroke can supply its name. Internal intersections
// split the geometry but leave every new piece in the same name group.
export function nameDrawn(city: City, pieces: Road[], fresh = false) {
  const first = pieces[0],
    last = pieces.at(-1)!
  if (first.name || fresh) return nameNew(city, pieces)
  const drawn = new Set(pieces.map((r) => r.id))
  for (const [piece, node] of [
    [first, first.a],
    [last, last.b],
  ] as const) {
    const arms = city.roads.filter(
      (r) => r.kind === piece.kind && !r.roundabout && (r.a === node || r.b === node),
    )
    const source = continuation(piece, node, arms, drawn, 'name')
    if (source?.name.trim()) return inheritName(source, pieces)
  }
  return nameNew(city, pieces)
}
