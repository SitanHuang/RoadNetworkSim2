// Extract selected streets from the unzipped 2025 Census TIGER/Line roads
// shapefile for Cook County. Elevation and road data ship independently.
import { writeFile } from 'node:fs/promises'
import { features } from './cook-county.mjs'
import maps from '../src/presets/maps.json' with { type: 'json' }

const { lat, lon, cell, side, zoom } = maps.chicago
const limit = (side * cell) / 2
const map = { x: -limit, y: -limit, cols: side, rows: side, cell, location: { lat, lon, zoom } }
const avenues = new Set([
  'Addison St',
  'Archer Ave',
  'Armitage Ave',
  'Ashland Ave',
  'Austin Blvd',
  'Belmont Ave',
  'Broadway St',
  'California Ave',
  'Canal St',
  'Central Ave',
  'Cermak Rd',
  'Chicago Ave',
  'Cicero Ave',
  'Clark St',
  'Cottage Grove Ave',
  'Damen Ave',
  'Diversey Ave',
  'Diversey Pkwy',
  'Division St',
  'Elston Ave',
  'Foster Ave',
  'Fullerton Ave',
  'Fullerton Pkwy',
  'Garfield Blvd',
  'Grand Ave',
  'Halsted St',
  'Harrison St',
  'Homan Ave',
  'Irving Park Rd',
  'Jackson Blvd',
  'Kedzie Ave',
  'Kimball Ave',
  'King Dr',
  'La Salle St',
  'La Salle Dr',
  'Lake St',
  'Laramie Ave',
  'Lawrence Ave',
  'Lincoln Ave',
  'Madison St',
  'Michigan Ave',
  'Milwaukee Ave',
  'Montrose Ave',
  'North Ave',
  'Ogden Ave',
  'Pershing Rd',
  'Pulaski Rd',
  'Racine Ave',
  'Roosevelt Rd',
  'State St',
  'Western Ave',
  'Wacker Dr',
  '18th St',
  '26th St',
  '31st St',
  '35th St',
  '43rd St',
  '47th St',
  '51st St',
  'Indiana Ave',
  'Martin Luther King Dr',
])
const collectors = new Set([
  'Lake Park Ave',
  'Oakley Blvd',
  'Leavitt St',
  'Paulina St',
  'Loomis St',
  'Morgan St',
  'Wood St',
  'Wells St',
  'Orleans St',
  'Dearborn St',
  'Wabash Ave',
  'Franklin St',
  'Jefferson St',
  'Desplaines St',
  'Central Park Ave',
  'Kostner Ave',
  'Hamlin Ave',
  'Diversey Blvd',
  'Sheridan Rd',
  'Southport Ave',
  'Van Buren St',
  'Adams St',
  'Washington Blvd',
  'Taylor St',
  'Augusta Blvd',
  'Augusta St',
  'Webster Ave',
  'Cortland St',
  'Palmer St',
  'Roscoe St',
  'Wilson Ave',
  'Wellington Ave',
  'Hubbard St',
  'Fulton St',
  '16th St',
  '24th St',
  '30th St',
  '37th St',
  '39th St',
  'Prairie Ave',
  'Wentworth Ave',
  'Vincennes Ave',
  'Canalport Ave',
  'Blue Island Ave',
  'Clybourn Ave',
  'Larrabee St',
  'Sheffield Ave',
  'Broadway',
  'Chicago Riverwalk',
  'Armitage St',
  'Arlington Pl',
  'Division Ave',
  '31st Pl',
  'Ashland Blvd',
])

async function* records() {
  for await (const { kind, name, parts } of features(process.argv[2], 'roads', map)) {
    if (
      !['S1200', 'S1400'].includes(kind) ||
      !name ||
      /^(US Hwy|I- |State Rte)|Lake ?shore Dr|Expy|Lower |Ramp/i.test(name)
    )
      continue
    const base = name.replace(/^[NSEW] /, '')
    const primary = avenues.has(base),
      main = primary || collectors.has(base)
    for (const part of parts) {
      const points = part.map((p) => {
        const x = Math.round(p.x),
          y = Math.round(p.y)
        const core = x > 1000 && x < 4400 && y > -2100 && y < 1900
        const include = main || (core && / (St|Ave|Dr|Blvd|Pkwy|Rd)$/.test(name))
        return include && Math.max(Math.abs(x), Math.abs(y)) < limit - 30 ? { x, y } : null
      })
      yield { points, name, primary }
    }
  }
}

function link(a, b, label) {
  if (a === b) return
  a.edges.set(b, label)
  b.edges.set(a, label)
}

const nodes = new Map()
for await (const { points, name, primary } of records()) {
  let last
  for (const p of points) {
    if (!p) {
      last = undefined
      continue
    }
    const key = p.x * 30000 + p.y
    if (!nodes.has(key)) nodes.set(key, { ...p, edges: new Map() })
    const node = nodes.get(key)
    if (last) link(last, node, { name, primary })
    last = node
  }
}

function prune() {
  const queue = [...nodes.values()].filter((n) => n.edges.size === 1)
  for (const node of queue) {
    for (const next of node.edges.keys()) {
      next.edges.delete(node)
      if (next.edges.size === 1) queue.push(next)
    }
    node.edges.clear()
  }
}
prune()

// Collapse short junction approaches and opposing carriageways to a common
// centre. Keep crossings only where the source files share vertices.
const buckets = new Map()
for (const n of nodes.values()) {
  if (n.edges.size < 3) continue
  const x = Math.floor(n.x / 40),
    y = Math.floor(n.y / 40)
  let target
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      for (const p of buckets.get((x + dx) * 1000 + y + dy) ?? [])
        if (Math.hypot(p.x - n.x, p.y - n.y) < 38) target = p
    }
  if (target) {
    for (const [other, label] of n.edges) {
      other.edges.delete(n)
      link(target, other, label)
    }
    n.edges.clear()
  } else {
    const key = x * 1000 + y
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(n)
  }
}
prune()

function simplify(points) {
  const a = points[0],
    b = points.at(-1),
    dx = b.x - a.x,
    dy = b.y - a.y
  let split = 0,
    max = 3
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]
    const d = Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / Math.hypot(dx, dy)
    if (d > max) {
      max = d
      split = i
    }
  }
  return split
    ? [...simplify(points.slice(0, split + 1)).slice(0, -1), ...simplify(points.slice(split))]
    : [a, b]
}
const segments = []
const seen = new Set()
for (const a of nodes.values()) {
  if (a.edges.size < 3) continue
  for (const [first, label] of a.edges) {
    let b = first,
      prev = a
    const points = [a, b]
    while (b.edges.size === 2) {
      const [u, v] = b.edges.keys()
      const next = u === prev ? v : u
      prev = b
      b = next
      points.push(b)
    }
    if (a === b || seen.has(b)) continue
    if (segments.some((s) => s.a === a && s.b === b)) continue
    segments.push({ a, b, label, points: simplify(points) })
  }
  seen.add(a)
}

const junctions = new Map()
for (const { a, b } of segments) {
  for (const [p, q] of [
    [a, b],
    [b, a],
  ]) {
    if (!junctions.has(p)) junctions.set(p, [])
    junctions.get(p).push(q)
  }
}
let largest = new Set()
const visited = new Set()
for (const p of junctions.keys()) {
  if (visited.has(p)) continue
  const group = new Set([p])
  for (const node of group) {
    visited.add(node)
    for (const q of junctions.get(node)) group.add(q)
  }
  if (group.size > largest.size) largest = group
}
const names = [],
  roads = []
for (const { a, label, points } of segments) {
  if (!largest.has(a)) continue
  const key = label.name
  if (!names.includes(key)) names.push(key)
  const code = (names.indexOf(key) + 1) * (label.primary ? 1 : -1)
  roads.push([code, ...points.flatMap((p) => [p.x, p.y])])
}
console.log(largest.size, 'junctions', roads.length, 'roads', names.length, 'names')
await writeFile('src/presets/chicago-streets.json', JSON.stringify({ names, roads }) + '\n')
