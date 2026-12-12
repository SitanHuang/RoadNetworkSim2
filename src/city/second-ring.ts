import { curve, mix } from '../core/geometry.ts'
import type { City, Point } from '../core/model.ts'
import { addRoad, removeRoad } from '../core/network.ts'
import { Graph } from '../core/routes.ts'
import { prioritizeRing } from './beijing-urban.ts'

function bend(a: Point, b: Point) {
  const middle = mix(a, b, 0.5)
  const step = (b.y - a.y) / 4
  return [
    ...curve(a, { x: a.x, y: a.y + step }, middle),
    ...curve(middle, { x: b.x, y: b.y - step }, b).slice(1),
  ]
}

// Trace each carriageway south from the two ends of the 2021 layout.
// Traffic runs south on the outer west side and the inner east side.
function carriageway(city: City, outer: boolean) {
  const offset = outer ? 75 : 0
  const west = 15450 - offset,
    east = 22050 + offset
  const southwest = 14850 - offset,
    southeast = 23025 + offset,
    south = 16600 + offset
  function link(name: string, points: Point[], reverse: boolean) {
    addRoad(city, reverse ? points.reverse() : points, 'highway', {
      name,
      oneWay: true,
      bridge: true,
      lanes: 3,
      speed: 80,
    })
  }
  link(
    '西二环',
    [
      { x: west, y: outer ? 10050 : 9975 },
      ...bend({ x: west, y: 14100 }, { x: southwest, y: 15100 }),
      ...curve({ x: southwest, y: 16100 }, { x: southwest, y: south }, { x: 15350, y: south }),
    ],
    !outer,
  )
  link(
    '东二环',
    [
      { x: east, y: outer ? 14100 : 14025 },
      ...bend({ x: east, y: 14200 }, { x: southeast, y: 15100 }),
      ...curve({ x: southeast, y: 16100 }, { x: southeast, y: south }, { x: 22525, y: south }),
    ],
    outer,
  )
  link(
    '南二环',
    [
      { x: 15350, y: south },
      { x: 22525, y: south },
    ],
    !outer,
  )

  // Positive lateral offsets point to the driver's right. Both ramps meet
  // the same signal on the cross street, clear of the expressway deck.
  function diamond(
    name: string,
    axis: number,
    cross: number,
    direction: number,
    horizontal = false,
  ) {
    function point(along: number, right: number) {
      const u = cross + direction * along
      const v = axis + (horizontal ? 1 : -1) * direction * right
      return horizontal ? { x: u, y: v } : { x: v, y: u }
    }
    const terminal = point(0, 90)
    const [exit] = addRoad(city, curve(point(-330, 0), point(-120, 0), terminal), 'ramp', {
      bridge: true,
      name: name + '出口',
    })
    addRoad(city, curve(point(330, 0), point(120, 0), terminal).reverse(), 'ramp', {
      bridge: true,
      name: name + '入口',
    })
    const junction = city.nodes.find((n) => n.id === exit.b)!
    junction.name = name + (horizontal ? (outer ? '南' : '北') : direction === 1 ? '西' : '东')
    junction.control = 'signal'
    junction.priority = city.roads.find(
      (r) => r.kind === 'avenue' && (r.a === exit.b || r.b === exit.b),
    )!.id
    junction.split = 0.62
    junction.offset = Math.floor(cross / 14) % junction.cycle
  }
  const down = outer ? 1 : -1
  diamond('阜成门桥', west, 11700, down)
  diamond('复兴门桥', west, 13425, down)
  diamond('广安门桥', southwest, 15525, down)
  diamond('广渠门桥', southeast, 15525, -down)
  diamond('开阳桥', south, 17550, down, true)
  diamond('玉蜓桥', south, 20625, down, true)
}

export function completeRing(city: City) {
  for (const road of city.roads.filter((r) => r.name === '东二环南段' || r.name === '西二环南段'))
    removeRoad(city, road.id)
  carriageway(city, true)
  carriageway(city, false)
  prioritizeRing(new Graph(city))
}
