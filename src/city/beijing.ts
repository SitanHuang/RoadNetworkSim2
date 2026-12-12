import data from './beijing.json' with { type: 'json' }
import { emptyCity } from '../core/model.ts'
import type { Kind, Point, Use } from '../core/model.ts'
import { mix } from '../core/geometry.ts'

interface Legacy {
  nodes: Record<string, { coor: number[]; intersection: { type: string } }>
  roads: Record<
    string,
    {
      node1: string
      node2: string
      type: { name: string; speed: number; lanes: number }
      one_way: boolean
      buildings: [string, number, number][]
    }
  >
}
interface Layout {
  nodes: (string | number)[][]
  roads: (string | number)[][]
}

export function importMap(old: Legacy) {
  const ids = new Map(Object.keys(old.nodes).map((id, i) => [id, i]))
  return unpack(
    {
      nodes: Object.values(old.nodes).map((n) => [...n.coor, n.intersection.type]),
      roads: Object.values(old.roads).map((r) => [
        ids.get(r.node1)!,
        ids.get(r.node2)!,
        r.type.name,
        r.type.speed,
        r.type.lanes,
        +r.one_way,
        r.buildings.map((b) => b[0]).join(''),
      ]),
    },
    'Imported city',
  )
}

export function beijing() {
  return unpack(data, 'Beijing')
}

function unpack(layout: Layout, name: string) {
  const c = emptyCity(name)
  // Legacy L4 highways served roadside buildings. L41 freeways had controlled access.
  const kind: Record<string, Kind> = {
    Driveway: 'street',
    Street: 'street',
    Boulevard: 'avenue',
    Highway: 'avenue',
    Freeway: 'highway',
    Ramp: 'ramp',
  }
  const cells = new Map<
    string,
    { x: number; y: number; homes: number; jobs: number; visits: number }
  >()
  for (const [x, y, type] of layout.nodes) {
    c.nodes.push({
      x: +x * 75,
      y: +y * 75,
      id: c.next++,
      control:
        type === 'light'
          ? 'signal'
          : type === 'stop'
            ? 'stop'
            : type === 'yield'
              ? 'priority'
              : 'free',
      cycle: 80,
      split: 0.5,
      offset: Math.round((+x + +y) * 5) % 80,
      banned: [],
    })
  }
  for (const [i, j, type, speed, lanes, one, buildings] of layout.roads) {
    const a = c.nodes[+i],
      b = c.nodes[+j]
    const points = [a, b].map(({ x, y }) => ({ x, y }))
    c.roads.push({
      id: c.next++,
      a: a.id,
      b: b.id,
      points,
      kind: kind[type],
      speed: +speed,
      lanes: Math.max(1, Math.round(+lanes / 2)),
      oneWay: !!one,
      bridge: type === 'Freeway',
      closed: false,
      name: '',
    })
    const uses = String(buildings)
    for (let k = 0; k < uses.length; k++) {
      const p = mix(a, b, (k + 1) / (uses.length + 1))
      const x = Math.floor(p.x / 600) * 600,
        y = Math.floor(p.y / 600) * 600
      const key = x + '/' + y
      if (!cells.has(key)) cells.set(key, { x, y, homes: 0, jobs: 0, visits: 0 })
      const cell = cells.get(key)!
      if (uses[k] === 'R') cell.homes++
      else if (uses[k] === 'C') cell.jobs++
      else cell.visits++
    }
  }
  for (const { x, y, homes, jobs, visits } of cells.values()) {
    const add = (use: Use, n: number, dx: number, dy: number, w: number, h: number) => {
      if (!n) return
      const polygon: Point[] = [
        [dx, dy],
        [dx + w, dy],
        [dx + w, dy + h],
        [dx, dy + h],
      ].map(([a, b]) => ({ x: x + a, y: y + b }))
      const occupied = n * (use === 'housing' ? 24 : use === 'leisure' ? 150 : 44)
      c.zones.push({
        id: c.next++,
        name: 'Block ' + (c.zones.length + 1),
        use,
        polygon,
        occupied,
        capacity: occupied * 2,
      })
    }
    add('housing', homes, 20, 20, 300, 550)
    add((x + y) % 1200 ? 'office' : 'retail', jobs, 345, 20, 235, visits ? 320 : 550)
    add('leisure', visits, 345, 360, 235, 210)
  }
  return c
}
