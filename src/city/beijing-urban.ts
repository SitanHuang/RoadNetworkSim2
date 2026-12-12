import { applyRoadEdit } from './road-corridors.ts'
import { curve, mix } from '../core/geometry.ts'
import type { City, Junction, Point, Road } from '../core/model.ts'
import { moveNode, reverseRoad } from '../core/network.ts'
import { Graph } from '../core/routes.ts'
import { beijing } from './beijing.ts'
import { nameDistrict } from './names.ts'

// These IDs refer to the bundled 2021 layout only. The importer also accepts
// player maps, whose junctions have no such correspondence.
type Terminal = [name: string, entry: number, exit: number, x: number, y: number]
const terminals: Terminal[] = [
  ['北向联络线', 244, 243, 17512.5, 6500],
  ['机场方向', 105, 102, 23350, 8887.5],
  ['东二环南段', 481, 476, 22087.5, 14500],
  ['西北联络线', 290, 289, 15487.5, 8225],
  ['西二环南段', 262, 267, 15412.5, 10450],
  ['西向联络线', 301, 263, 14750, 9637.5],
  ['东向联络线', 450, 457, 22600, 13462.5],
]

function expressway(city: City, a: Junction, b: Junction, name: string, points: Point[]) {
  const road: Road = {
    id: city.next++,
    kind: 'highway',
    name,
    a: a.id,
    b: b.id,
    points,
    lanes: 3,
    speed: 80,
    bridge: true,
    closed: false,
    oneWay: true,
  }
  city.roads.push(road)
  return road
}

// Taper each pair towards a single external endpoint. Keep the curve
// tangent to the north–south or east–west axis at the existing terminal.
function terminal(city: City, entry: Junction, exit: Junction, name: string, x: number, y: number) {
  const node: Junction = {
    id: city.next++,
    x,
    y,
    control: 'free',
    cycle: 80,
    split: 0.5,
    offset: 0,
    banned: [],
    gateway: { name, inbound: 320, outbound: 160, through: 440 },
  }
  city.nodes.push(node)
  const end = { x, y }
  function approach(n: Junction) {
    const p = { x: n.x, y: n.y }
    const control = mix(p, end, 0.5)
    if (Math.abs(x - p.x) < Math.abs(y - p.y)) control.x = p.x
    else control.y = p.y
    return curve(p, control, end)
  }
  const inbound = expressway(city, node, entry, name, approach(entry).reverse())
  const outbound = expressway(city, exit, node, name, approach(exit))
  // A gateway is an endpoint. Turning around outside the map would bypass
  // the turn restrictions and queues on the nearest interchange.
  node.banned.push([outbound.id, inbound.id])
}

function finishInterchanges(city: City) {
  const nodes = new Map(city.nodes.map((n) => [n.id, n]))
  const roads = new Map(city.roads.map((r) => [r.id, r]))
  const road = (id: number) => roads.get(id)!
  const node = (id: number) => nodes.get(id)!

  // Restore the northbound link at the northwest bend. The original arrow
  // points south into traffic from the opposite direction.
  reverseRoad(road(822))
  moveNode(city, 267, { x: 15375, y: 10050 })
  Object.assign(road(1118), { kind: 'highway', lanes: 3, bridge: true, speed: 80 })
  road(1163).kind = 'ramp'
  road(1163).speed = 50
  moveNode(city, 295, { x: 15075, y: 9550 })
  moveNode(city, 296, { x: 15075, y: 9725 })

  // The on-ramp at 277 starts over a carriageway. Start it on the nearby
  // eastbound surface street and preserve the street's through movement.
  moveNode(city, 277, { x: 15320, y: 9675 })
  moveNode(city, 278, { x: 15465, y: 9550 })
  const street = road(1171)
  const split = { x: node(277).x, y: node(277).y }
  city.roads.push({ ...street, id: city.next++, a: 277, points: [split, street.points[1]] })
  street.b = 277
  street.points = [street.points[0], split]

  // Both directions of the southeast spur share one terminal. Complete
  // the missing return movement from the westbound lanes onto the ring.
  node(480).gateway = { name: '东南联络线', inbound: 160, outbound: 80, through: 220 }
  moveNode(city, 483, { x: 22010, y: 13950 })
  city.roads.push({
    ...road(1395),
    id: city.next++,
    a: 478,
    b: 475,
    points: curve({ x: 22275, y: 14025 }, { x: 22200, y: 14025 }, { x: 22200, y: 13875 }),
  })
  // These service streets could be reached from only one direction or
  // emptied directly onto the road out of the city.
  for (const id of [983, 1097, 1116, 1146, 1150, 1168, 1383, 1384]) road(id).oneWay = false
  reverseRoad(road(1255))
  road(1255).oneWay = true
  road(1512).oneWay = true
  // Fill the 75 m gap to the detached last street in the southeast.
  city.roads.push({
    ...road(1916),
    id: city.next++,
    a: 819,
    b: 820,
    points: [road(1915).points[1], road(1916).points[0]],
  })
  for (const [name, entry, exit, x, y] of terminals)
    terminal(city, node(entry), node(exit), name, x, y)
}

function signExpressways(city: City) {
  const graph = new Graph(city)
  // The two carriageways use separate nodes even through the bends.
  function label(from: number, to: number, name: string) {
    while (from !== to) {
      const edge = graph.outgoing.get(from)!.find((e) => e.road.kind === 'highway')!
      edge.road.name = name
      from = edge.to.id
    }
  }
  label(262, 3, '西二环')
  label(3, 5, '北二环')
  label(5, 476, '东二环')
  label(481, 127, '东二环')
  label(127, 270, '北二环')
  label(270, 267, '西二环')

  prioritizeRing(graph)
}

export function prioritizeRing(graph: Graph) {
  // At a shallow merge the main axis alone can give the slip road and
  // through lanes equal priority.
  for (const [id, approaches] of graph.incoming) {
    const main = approaches.find((e) => e.road.kind === 'highway')
    if (!main || !approaches.some((e) => e.road.kind === 'ramp')) continue
    if (!graph.outgoing.get(id)!.some((e) => e.road.kind === 'highway')) continue
    const node = main.to
    node.control = 'priority'
    node.priority = main.road.id
    node.rules = {}
    for (const edge of approaches)
      node.rules[edge.road.id] = edge.road.kind === 'highway' ? 'priority' : 'yield'
  }
}

export function groupRing(city: City) {
  const ring = city.roads.filter(
    (r) => r.kind === 'highway' && /^[东西南北]二环(南段)?$/.test(r.name),
  )
  const id = ring.find((r) => r.corridor)?.corridor
  applyRoadEdit(city, new Set(ring.map((r) => r.id)), {}, { id, name: '二环路' })
}

export function populatedBeijing() {
  const city = beijing()
  city.name = 'Beijing · Urban'
  city.naming = 'zh'
  for (const z of city.zones) {
    const factor = z.use === 'housing' || z.use === 'office' ? 5 : z.use === 'retail' ? 4 : 1
    z.occupied *= factor
    z.capacity = Math.round(z.occupied * 1.25)
    nameDistrict(city, z)
  }
  for (const road of city.roads) {
    if (road.kind === 'highway') road.speed = 80
    if (road.kind === 'ramp') road.speed = 50
  }
  finishInterchanges(city)
  signExpressways(city)
  groupRing(city)
  return city
}
