import type { City, Junction, Kind, Point } from '../core/model.ts'
import { classes } from '../core/model.ts'
import { curve, distance, mix } from '../core/geometry.ts'
import { dryConnection, sample } from '../terrain/model.ts'
import { chicagoDistricts } from './chicago-districts.ts'
import streets from './chicago-streets.json' with { type: 'json' }

// Coordinates below are metres east and south of the World crop centre.
// Named points mark exits, and shared points join grade-separated routes.
type Waypoint = [number, number, string?]
type Corridor = [string, Waypoint[]]
const corridors: Corridor[] = [
  [
    'Kennedy Expressway · I-90/94',
    [
      [-9145, -9940],
      [-7722, -9007],
      [-6817, -8470],
      [-5720, -7480, 'Irving Park'],
      [-4765, -6757, 'Addison'],
      [-4326, -6185],
      [-3633, -5723, 'Belmont'],
      [-2798, -5065],
      [-1911, -4412, 'Fullerton'],
      [-854, -3601, 'Armitage'],
      [-202, -2896],
      [174, -2440, 'North Ave'],
      [348, -1650, 'Division'],
      [387, -1265],
      [663, -755, 'Chicago Ave'],
      [1122, -347],
      [1553, 316, 'Lake St'],
      [1595, 1378],
    ],
  ],
  [
    'Edens Expressway · I-94',
    [
      [-6816, -9960],
      [-6842, -9425],
      [-6817, -8470],
    ],
  ],
  [
    'Dan Ryan Expressway · I-90/94',
    [
      [1595, 1378],
      [1641, 2029, 'Roosevelt'],
      [1695, 3480, '18th St'],
      [1706, 4327, 'Cermak'],
      [1980, 4596],
      [2370, 4665],
      [2670, 4790],
      [2840, 5010],
      [2858, 5552],
      [2876, 6614, '31st St'],
      [2890, 7329, '35th St'],
      [2920, 8317, 'Pershing'],
      [2893, 8537],
      [2773, 8896],
      [2801, 9313, '47th St'],
      [2819, 9980],
    ],
  ],
  [
    'Eisenhower Expressway · I-290',
    [
      [-9889, 1799],
      [-9064, 1876, 'Central Ave'],
      [-7218, 1824, 'Cicero'],
      [-6221, 1802],
      [-5533, 1566, 'Pulaski'],
      [-4223, 1547],
      [-3400, 1499, 'Kedzie'],
      [-2832, 1395],
      [-1520, 1369, 'Western'],
      [-790, 1357, 'Damen'],
      [18, 1331, 'Ashland'],
      [842, 1352, 'Racine'],
      [1595, 1378],
      [2394, 1383, 'Canal'],
    ],
  ],
  [
    'Stevenson Expressway · I-55',
    [
      [-9709, 9289],
      [-7056, 8163, 'Cicero'],
      [-5320, 7410, 'Pulaski'],
      [-3502, 6657, 'Kedzie'],
      [-1664, 5880, 'Western'],
      [-1118, 5689],
      [-278, 5652, 'Ashland'],
      [799, 4957],
      [1443, 4734],
      [1980, 4596],
      [2370, 4665],
      [3359, 4490, 'State St'],
      [4148, 4477],
      [4350, 4477],
    ],
  ],
  [
    'DuSable Lake Shore Drive · US 41',
    [
      [1182, -9850],
      [1471, -8671, 'Lawrence'],
      [1739, -6899, 'Irving Park'],
      [2253, -5762, 'Belmont'],
      [2709, -5159],
      [2837, -4056, 'Fullerton'],
      [3150, -2780, 'North Ave'],
      [3307, -2033],
      [3640, -1580],
      [4150, -1530],
      [4222, -87, 'Illinois'],
      [4200, 315],
      [3960, 680, 'Randolph'],
      [3967, 2030, 'Roosevelt'],
      [3803, 2588],
      [4226, 3876],
      [4350, 4477],
      [4718, 5649, '31st St'],
      [5110, 6643, '35th St'],
      [5564, 7512],
      [6302, 8588, '43rd St'],
      [6850, 9327],
      [6954, 9980],
    ],
  ],
]

export function chicago(city: City) {
  const junctions = new Map<number, Junction>()
  const streetsAt = new Map<Junction, string[]>()
  function node(p: Point, control: Junction['control'] = 'auto') {
    const key = p.x * 30000 + p.y
    if (!junctions.has(key)) {
      const id = city.next++
      const n: Junction = {
        x: p.x,
        y: p.y,
        id,
        control,
        cycle: 88,
        split: 0.5,
        offset: (id * 17) % 88,
        banned: [],
      }
      junctions.set(key, n)
      city.nodes.push(n)
    }
    return junctions.get(key)!
  }
  function connect(name: string, kind: Kind, a: Junction, b: Junction, points: Point[]) {
    const separated = kind === 'highway' || kind === 'ramp'
    const bridge =
      separated || points.some((p, i) => i > 0 && !dryConnection(city.terrain, points[i - 1], p))
    const { speed, oneWay, lanes } = classes[kind]
    city.roads.push({
      id: city.next++,
      name,
      kind,
      points,
      speed: kind === 'avenue' ? 50 : speed,
      lanes,
      oneWay,
      bridge,
      closed: false,
      a: a.id,
      b: b.id,
    })
    if (!bridge)
      for (const n of [a, b]) {
        if (!streetsAt.has(n)) streetsAt.set(n, [])
        streetsAt.get(n)!.push(name)
      }
  }

  for (const [code, ...xy] of streets.roads) {
    const points: Point[] = []
    for (let i = 0; i < xy.length; i += 2) points.push({ x: xy[i], y: xy[i + 1] })
    connect(
      streets.names[Math.abs(code) - 1],
      code > 0 ? 'avenue' : 'street',
      node(points[0]),
      node(points.at(-1)!),
      points,
    )
  }

  // Retain local station approaches and lakefront destinations beyond
  // the connected grid selected from the centreline file.
  const links: [string, [number, number][]][] = [
    [
      'Leland Avenue',
      [
        [-3602, -8533],
        [-3050, -8630],
        [-2430, -8639],
        [-1981, -8552],
      ],
    ],
    [
      'Francisco Avenue',
      [
        [-3050, -8630],
        [-2801, -8960],
      ],
    ],
    [
      'Lake Park Avenue',
      [
        [5470, 7920],
        [5730, 8750],
        [6010, 9580],
      ],
    ],
    [
      'East Hyde Park Boulevard',
      [
        [4834, 8740],
        [4855, 9564],
        [6010, 9580],
      ],
    ],
    [
      'Jefferson Park Transit Center',
      [
        [-7944, -8887],
        [-7940, -9135],
      ],
    ],
    [
      'Austin Boulevard',
      [
        [-9138, 1299],
        [-9240, 1840],
        [-9054, 2519],
      ],
    ],
    [
      'Pulaski Road',
      [
        [-4851, 9542],
        [-4880, 9780],
      ],
    ],
    [
      '54th Avenue',
      [
        [-7392, 4106],
        [-7594, 4060],
      ],
    ],
    [
      'Museum Campus Drive',
      [
        [3515, 3099],
        [3975, 2570],
        [4050, 3060],
        [3520, 3360],
      ],
    ],
    [
      'McCormick Place',
      [
        [3665, 3907],
        [4100, 3900],
      ],
    ],
  ]
  for (const [name, coords] of links) {
    for (let i = 1; i < coords.length; i++) {
      const points = coords.slice(i - 1, i + 1).map(([x, y]) => ({ x, y }))
      connect(name, 'street', node(points[0]), node(points[1]), points)
    }
  }

  // The local end of each ramp pair is a surface junction near the centre
  // of the interchange. Separate one-way links allow directional controls.
  function ramps(highway: Junction, exit: string) {
    let nearest: Junction | undefined,
      best = Infinity
    for (const [n, names] of streetsAt) {
      const d = distance(n, highway)
      if (d < 85 || d > 620 || sample(city.terrain, n)?.water) continue
      const score = Math.abs(d - 230) + (names.some((name) => name.includes(exit)) ? 0 : 300)
      if (score < best) {
        best = score
        nearest = n
      }
    }
    if (!nearest) return
    const name =
      streetsAt.get(nearest)!.find((name) => name.includes(exit)) ?? streetsAt.get(nearest)![0]
    function slip(a: Junction, b: Junction, role: string) {
      const mid = mix(a, b, 0.5)
      const control = { x: mid.x - (b.y - a.y) * 0.2, y: mid.y + (b.x - a.x) * 0.2 }
      connect(
        name + ' · ' + role,
        'ramp',
        a,
        b,
        curve({ x: a.x, y: a.y }, control, { x: b.x, y: b.y }),
      )
    }
    slip(nearest, highway, 'entrance')
    slip(highway, nearest, 'exit')
  }

  const linked = new Set<string>()
  for (const [name, route] of corridors) {
    let previous: Junction | undefined
    for (const [x, y, exit] of route) {
      const n = node({ x, y }, 'free')
      if (previous) {
        const key = previous.id + '/' + n.id
        if (!linked.has(key))
          connect(name, 'highway', previous, n, [
            { x: previous.x, y: previous.y },
            { x, y },
          ])
        linked.add(key)
      }
      if (exit) ramps(n, exit)
      previous = n
    }
  }

  function gateway(
    route: number,
    last: boolean,
    name: string,
    inbound: number,
    outbound: number,
    through: number,
  ) {
    const [x, y] = corridors[route][1].at(last ? -1 : 0)!
    const n = node({ x, y })
    n.name = name
    n.gateway = { name, inbound, outbound, through }
  }
  gateway(0, false, 'O’Hare · I-90', 620, 290, 135)
  gateway(1, false, 'North Shore · I-94', 290, 160, 85)
  gateway(2, true, 'South Side · I-94', 470, 310, 120)
  gateway(3, false, 'Oak Park · I-290', 520, 260, 95)
  gateway(4, false, 'Midway · I-55', 370, 190, 105)
  gateway(5, false, 'Edgewater · US 41', 320, 170, 65)
  gateway(5, true, 'Hyde Park · US 41', 270, 190, 60)
  chicagoDistricts(city)
}
