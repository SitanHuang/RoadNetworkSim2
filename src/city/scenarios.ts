import type { City, Junction, Kind, Point, Use } from '../core/model.ts'
import { classes, emptyCity } from '../core/model.ts'
import { area, distance } from '../core/geometry.ts'

// Layouts are drawn in (u, v) space, where each row is a curve v = f(u) and
// cross streets run between rows through listed stops [row, u].
type Row = {
  f: (u: number) => number
  name?: string
  kind?: Kind
  from?: number
  to?: number
  closed?: boolean
  over?: number[]
  then?: [number, string, Kind]
}
type Cross = { name: string; kind: Kind; stops: [number, number][]; bridge?: number[] }
type Spec = [
  name: string,
  use: Use,
  top: number,
  bottom: number,
  left: string | number,
  right: string | number,
  capacity: number,
  occupied: number,
]
type Plan = {
  name: string
  frame: (u: number, v: number) => Point
  rows: Row[]
  cross: Cross[]
  period?: number
}

const insets: Record<Kind, number> = { street: 12, avenue: 16, highway: 22, ramp: 12 }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function trace(fn: (t: number) => Point): Point[] {
  let est = 0
  for (let i = 0; i < 16; i++) est += distance(fn(i / 16), fn((i + 1) / 16))
  const n = Math.max(1, Math.ceil(est / 35))
  return Array.from({ length: n + 1 }, (_, i) => fn(i / n))
}

function hermite(stops: [number, number][]) {
  const t = stops.map((s) => s[0]),
    u = stops.map((s) => s[1]),
    last = stops.length - 1
  const m = u.map((_, k) => {
    const a = Math.max(0, k - 1),
      b = Math.min(last, k + 1)
    return (u[b] - u[a]) / (t[b] - t[a])
  })
  return (k: number, x: number) => {
    const d = t[k + 1] - t[k],
      x2 = x * x,
      x3 = x2 * x
    return (
      (2 * x3 - 3 * x2 + 1) * u[k] +
      (x3 - 2 * x2 + x) * d * m[k] +
      (3 * x2 - 2 * x3) * u[k + 1] +
      (x3 - x2) * d * m[k + 1]
    )
  }
}

function build(plan: Plan, specs: Spec[]): City {
  const city = emptyCity(plan.name)
  const { rows, frame } = plan
  const U = plan.period ?? Infinity
  const wrap = (r: number, u: number) => (rows[r].closed ? ((u % U) + U) % U : u)
  const point = (r: number, u: number) => frame(u, rows[r].f(u))
  const kindAt = (r: number, u: number) =>
    rows[r].then && u > rows[r].then![0] ? rows[r].then![2] : rows[r].kind

  const junctions = new Map<string, Junction>()
  const node = (r: number, u: number) => {
    const w = wrap(r, u),
      key = `${r}:${Math.round(w)}`
    if (!junctions.has(key)) {
      const j: Junction = {
        id: city.next++,
        ...point(r, w),
        control: 'auto',
        cycle: 60,
        split: 0.5,
        offset: 0,
        banned: [],
      }
      junctions.set(key, j)
      city.nodes.push(j)
    }
    return junctions.get(key)!
  }
  const road = (
    name: string,
    kind: Kind,
    a: Junction,
    b: Junction,
    points: Point[],
    bridge = false,
  ) => {
    points[0] = { x: a.x, y: a.y }
    points[points.length - 1] = { x: b.x, y: b.y }
    const { lanes, speed, oneWay } = classes[kind]
    city.roads.push({
      id: city.next++,
      name,
      a: a.id,
      b: b.id,
      points,
      kind,
      lanes,
      oneWay,
      speed,
      bridge,
      closed: false,
    })
  }

  const marks = rows.map(() => new Map<number, number>())
  const mark = (r: number, u: number) => {
    const w = wrap(r, u)
    marks[r].set(Math.round(w), w)
  }
  rows.forEach((row, r) => {
    if (row.from !== undefined) {
      mark(r, row.from)
      mark(r, row.to!)
    }
  })
  for (const c of plan.cross) for (const [r, u] of c.stops) mark(r, u)
  rows.forEach((row, r) => {
    if (!row.name) return
    const us = [...marks[r].values()].sort((a, b) => a - b)
    const pairs = us.slice(1).map((u, i) => [us[i], u])
    if (row.closed) pairs.push([us[us.length - 1], us[0] + U])
    for (const [ua, ub] of pairs) {
      const mid = (ua + ub) / 2
      const name = row.then && mid > row.then[0] ? row.then[1] : row.name
      const bridge = (row.over ?? []).some((o) => (o > ua && o < ub) || (o + U > ua && o + U < ub))
      road(
        name,
        kindAt(r, mid)!,
        node(r, ua),
        node(r, ub),
        trace((t) => point(r, lerp(ua, ub, t))),
        bridge,
      )
    }
  })

  const paths = new Map<string, { cross: Cross; u: (k: number, x: number) => number }>()
  for (const c of plan.cross) {
    const u = hermite(c.stops)
    paths.set(c.name, { cross: c, u })
    for (let k = 0; k < c.stops.length - 1; k++) {
      const [[ra, ua], [rb, ub]] = [c.stops[k], c.stops[k + 1]]
      const at = (x: number) => {
        const w = u(k, x)
        return frame(w, lerp(rows[ra].f(w), rows[rb].f(w), x))
      }
      road(c.name, c.kind, node(ra, ua), node(rb, ub), trace(at), c.bridge?.includes(k))
    }
  }

  for (const j of city.nodes) {
    const touching = city.roads.filter((r) => r.a === j.id || r.b === j.id)
    const major = new Set(
      touching.filter((r) => r.kind === 'avenue' || r.kind === 'highway').map((r) => r.name),
    )
    if (touching.every((r) => r.kind === 'highway' || r.kind === 'ramp')) j.control = 'free'
    else if (major.size > 1 || (major.size === 1 && touching.length >= 4)) {
      j.control = 'signal'
      j.offset = Math.round(j.x / 14) % j.cycle
    }
  }

  const side = (
    v: string | number,
    top: number,
    bottom: number,
  ): [(s: number) => number, number] => {
    if (typeof v === 'number') return [() => v, 10]
    const { cross, u } = paths.get(v)!
    const k = cross.stops.findIndex(
      ([r], i) => r <= top && i < cross.stops.length - 1 && cross.stops[i + 1][0] >= bottom,
    )
    const ra = cross.stops[k][0],
      rb = cross.stops[k + 1][0]
    return [(s) => u(k, (lerp(top, bottom, s) - ra) / (rb - ra)), insets[cross.kind]]
  }
  for (const [name, use, top, bottom, l, r, capacity, occupied] of specs) {
    const p = (u: number, s: number) => frame(u, lerp(rows[top].f(u), rows[bottom].f(u), s))
    const [L, dl] = side(l, top, bottom),
      [R0, dr] = side(r, top, bottom)
    const R = (s: number) => (R0(s) < L(s) ? R0(s) + U : R0(s))
    const mid = (L(0.5) + R(0.5)) / 2
    const dt = rows[top].name ? insets[kindAt(top, mid)!] : 10,
      db = rows[bottom].name ? insets[kindAt(bottom, mid)!] : 10
    const height = (u: number, s: number) => distance(p(u, s), p(u, s + 0.01)) / 0.01
    const shift = (f: (s: number) => number, s: number, d: number) => {
      const a = p(f(s), s),
        b = p(f(s) + 1, s),
        c = p(f(s + 0.01), s + 0.01)
      const ex = b.x - a.x,
        ey = b.y - a.y,
        tx = c.x - a.x,
        ty = c.y - a.y
      return (d * Math.hypot(tx, ty)) / Math.abs(ex * ty - ey * tx)
    }
    const left = (s: number) => L(s) + shift(L, s, dl),
      right = (s: number) => R(s) - shift(R, s, dr)
    const sTop = (u: number) => dt / height(u, 0),
      sBottom = (u: number) => 1 - db / height(u, 1)
    const [tl, tr] = [left(sTop(L(0))), right(sTop(R(0)))]
    const [bl, br] = [left(sBottom(L(1))), right(sBottom(R(1)))]
    const n = Math.max(2, Math.ceil(distance(p(tl, 0), p(tr, 0)) / 50))
    const m = Math.max(2, Math.ceil(distance(p(bl, 1), p(br, 1)) / 50))
    const polygon = [
      ...Array.from({ length: n + 1 }, (_, i) => {
        const u = lerp(tl, tr, i / n)
        return p(u, sTop(u))
      }),
      ...[0.25, 0.5, 0.75].map((t) => {
        const s = lerp(sTop(R(0)), sBottom(R(1)), t)
        return p(right(s), s)
      }),
      ...Array.from({ length: m + 1 }, (_, i) => {
        const u = lerp(br, bl, i / m)
        return p(u, sBottom(u))
      }),
      ...[0.75, 0.5, 0.25].map((t) => {
        const s = lerp(sTop(L(0)), sBottom(L(1)), t)
        return p(left(s), s)
      }),
    ]
    city.zones.push({ id: city.next++, name, use, polygon, capacity, occupied })
  }
  return city
}

const street = (
  name: string,
  stops: [number, number][],
  kind: Kind = 'street',
  bridge?: number[],
): Cross => ({ name, kind, stops, bridge })

export function starter(): City {
  const W = 2600,
    H = 1700
  const wave = (base: number, a: number, p: number, ph: number, tilt: number) => (x: number) =>
    base + a * Math.sin((2 * Math.PI * x) / p + ph) + tilt * (x / W - 0.5)
  const frame = (x: number, y: number) => ({
    x: x + 70 * Math.sin((Math.PI * x) / W) * Math.sin((1.3 * Math.PI * y) / H + 0.5),
    y: y + 50 * Math.sin((Math.PI * y) / H) * Math.sin((1.7 * Math.PI * x) / W + 1.2),
  })
  const rows: Row[] = [
    { f: () => 0 },
    { f: wave(120, 35, 2100, 0.6, 60), name: 'Ridgeway', kind: 'street', from: 300, to: 2280 },
    { f: wave(420, 28, 1700, 2.1, -40), name: 'High Street', kind: 'street', from: 0, to: W },
    {
      f: wave(750, 40, 2600, 4.0, 50),
      name: 'Kingsway',
      kind: 'avenue',
      from: 0,
      to: W,
      then: [2160, 'Eastern Expressway', 'highway'],
    },
    {
      f: wave(1060, 30, 1500, 1.0, -30),
      name: 'Church Street',
      kind: 'street',
      from: 260,
      to: 2300,
    },
    { f: wave(1290, 32, 1900, 3.3, 40), name: 'Orchard Road', kind: 'street', from: 520, to: 2250 },
    { f: wave(1530, 20, 1300, 0.2, -20), name: 'Brook Lane', kind: 'street', from: 560, to: 2000 },
    { f: () => H },
  ]
  const cross = [
    street('Hill Road', [
      [0, 520],
      [1, 560],
      [2, 610],
      [3, 470],
    ]),
    street(
      'Station Avenue',
      [
        [0, 1180],
        [1, 1160],
        [2, 1130],
        [3, 1120],
        [4, 1140],
        [5, 1180],
        [6, 1210],
        [7, 1240],
      ],
      'avenue',
      [4],
    ),
    street('Quarry Lane', [
      [0, 1900],
      [1, 1880],
      [2, 1840],
    ]),
    street('Abbey Walk', [
      [1, 300],
      [2, 240],
    ]),
    street('Lark Rise', [
      [1, 1500],
      [2, 1560],
    ]),
    street(
      'Long Acre',
      [
        [1, 2280],
        [2, 2330],
        [3, 2160],
        [4, 2300],
      ],
      'avenue',
    ),
    street('West Gate', [
      [2, 120],
      [3, 150],
    ]),
    street('Tanners Row', [
      [2, 820],
      [3, 760],
    ]),
    street('Fountain Street', [
      [2, 1400],
      [3, 1450],
      [4, 1420],
    ]),
    street('Bell Street', [
      [2, 1840],
      [3, 1960],
    ]),
    street('Dyers Lane', [
      [3, 300],
      [4, 260],
    ]),
    street('Cross Street', [
      [3, 900],
      [4, 860],
    ]),
    street('Garden Row', [
      [3, 1820],
      [4, 1760],
    ]),
    street(
      'Mill Bridge',
      [
        [4, 700],
        [5, 760],
      ],
      'street',
      [0],
    ),
    street('Miller Way', [
      [5, 520],
      [6, 560],
    ]),
    street('Ford Lane', [
      [5, 900],
      [6, 860],
    ]),
    street('Pear Tree Lane', [
      [5, 1600],
      [6, 1660],
      [7, 1720],
    ]),
    street('Kiln Lane', [
      [5, 2120],
      [6, 2000],
    ]),
  ]
  return build({ name: 'Millbrook', frame, rows, cross }, [
    ['Abbey Fields', 'housing', 1, 2, 'Abbey Walk', 'Hill Road', 900, 600],
    ['Hillside', 'housing', 1, 2, 'Hill Road', 'Station Avenue', 2000, 1400],
    ['Larkfield', 'housing', 1, 2, 'Station Avenue', 'Lark Rise', 1500, 1100],
    ['Quarry Hill School', 'school', 1, 2, 'Lark Rise', 'Quarry Lane', 1000, 880],
    ['Quarry Fields', 'housing', 1, 2, 'Quarry Lane', 'Long Acre', 1700, 1000],
    ['Westfield', 'housing', 2, 3, 'West Gate', 'Hill Road', 1800, 1300],
    ['Market Quarter', 'retail', 2, 3, 'Tanners Row', 'Station Avenue', 1200, 900],
    ['Station Quarter', 'office', 2, 3, 'Station Avenue', 'Fountain Street', 1400, 1000],
    ['Fountain Court', 'office', 2, 3, 'Fountain Street', 'Bell Street', 2200, 1500],
    ['Bell Yard', 'retail', 2, 3, 'Bell Street', 'Long Acre', 700, 450],
    ['Eastgate Works', 'industry', 2, 3, 'Long Acre', W, 1400, 900],
    ['Dyers Green', 'housing', 3, 4, 'Dyers Lane', 'Cross Street', 2200, 1500],
    ["St Anne's School", 'school', 3, 4, 'Station Avenue', 'Fountain Street', 700, 610],
    ['Rosebank', 'housing', 3, 4, 'Fountain Street', 'Garden Row', 1300, 900],
    ['Long Acre Stadium', 'stadium', 3, 4, 'Garden Row', 'Long Acre', 8000, 0],
    ['Water Meadows', 'leisure', 4, 5, 'Station Avenue', 2000, 1200, 350],
    ['Brookside', 'housing', 5, 6, 'Station Avenue', 'Pear Tree Lane', 1400, 700],
    ['Kiln Works', 'industry', 5, 6, 'Pear Tree Lane', 'Kiln Lane', 1000, 600],
  ])
}

export function metropolis(): City {
  const W = 9600,
    H = 6400,
    cx = 4300,
    cy = 3200,
    U = 2000 * Math.PI
  const frame = (u: number, v: number) => ({
    x: cx + v * Math.cos(u / 1000),
    y: cy + v * Math.sin(u / 1000),
  })
  const loop = (R: number, a: number, k: number, ph: number) => (u: number) => {
    const t = u / 1000
    return R / Math.hypot(Math.cos(t) / 1.25, Math.sin(t) / 0.92) + a * Math.sin(k * t + ph)
  }
  const edge = (u: number) => {
    const c = Math.cos(u / 1000),
      s = Math.sin(u / 1000)
    return Math.min(
      c > 0 ? (W - cx) / c : c < 0 ? -cx / c : Infinity,
      s > 0 ? (H - cy) / s : s < 0 ? -cy / s : Infinity,
    )
  }
  const spokes = [0, 1, 2, 3, 4, 5].map((k) => 120 + (k * U) / 6)
  const rows: Row[] = [
    { f: loop(700, 30, 3, 0.4), name: 'Crescent', kind: 'avenue', closed: true },
    { f: loop(1250, 45, 2, 1.3), name: 'Linden Circle', kind: 'street', closed: true },
    { f: loop(1580, 40, 3, 2.0) },
    { f: loop(1850, 40, 3, 2.0), name: 'Orbital', kind: 'highway', closed: true, over: spokes },
    { f: loop(2120, 40, 3, 2.0) },
    { f: loop(2500, 50, 2, 0.3), name: 'Outer Circle', kind: 'street', closed: true },
    { f: loop(3050, 40, 4, 1.0), name: 'Greenway', kind: 'avenue', from: spokes[1], to: spokes[5] },
    { f: edge },
    { f: () => 3330 },
  ]
  const radials = [
    'Airport Way',
    'Southgate Avenue',
    'Meridian Avenue',
    'Western Avenue',
    'Northfield Avenue',
    'Crown Avenue',
  ]
  const mids = [
    'Bishop Street',
    'Tallow Street',
    'Ash Street',
    'Rope Walk',
    'Gold Street',
    'Weaver Street',
  ]
  const cross: Cross[] = []
  spokes.forEach((u, k) => {
    const tail: [number, number][] = k
      ? [
          [5, u],
          [6, u],
          [7, u],
        ]
      : [
          [5, u],
          [8, u],
        ]
    cross.push(street(radials[k], [[0, u], [1, u], [2, u], [4, u], ...tail], 'avenue'))
    const a = u - 230,
      b = u + 230,
      name = radials[k].split(' ')[0] + ' Junction'
    for (const stops of [
      [
        [3, a],
        [2, u],
      ],
      [
        [2, u],
        [3, b],
      ],
      [
        [3, b],
        [4, u],
      ],
      [
        [4, u],
        [3, a],
      ],
    ] as [number, number][][])
      cross.push(street(name, stops, 'ramp'))
    const m = u + 523
    const out: [number, number][] =
      k % 2
        ? []
        : k
          ? [
              [5, m],
              [6, m],
              [7, m],
            ]
          : [[5, m]]
    cross.push(street(mids[k], [[0, m], [1, m], ...out], 'street', out.length ? [1] : []))
  })
  for (const [name, u] of [
    ['Lantern Road', spokes[1] + 523],
    ['Heath Road', spokes[3] + 523],
  ] as const)
    cross.push(
      street(name, [
        [5, u],
        [6, u],
        [7, u],
      ]),
    )
  cross.push(
    street('Cargo Road', [
      [5, spokes[0] - 520],
      [7, spokes[0] - 520],
    ]),
  )

  const inner = radials.flatMap((r, k) => [r, mids[k]])
  const belt = [
    radials[0],
    mids[0],
    radials[1],
    radials[2],
    mids[2],
    radials[3],
    radials[4],
    mids[4],
    radials[5],
  ]
  const outer = [
    radials[1],
    'Lantern Road',
    radials[2],
    mids[2],
    radials[3],
    'Heath Road',
    radials[4],
    mids[4],
    radials[5],
  ]
  const groups: [number, number, string[], boolean, Use[], string[]][] = [
    [
      0,
      1,
      inner,
      true,
      [
        'office',
        'retail',
        'office',
        'housing',
        'hospital',
        'housing',
        'office',
        'school',
        'retail',
        'housing',
        'office',
        'housing',
      ],
      [
        'Exchange',
        'Galleria',
        'Chancery',
        'Bellhaven',
        "St Luke's",
        'Copperfield',
        'Mint Quarter',
        'Collegiate',
        'Bazaar',
        'Larchmont',
        'Docket Hill',
        'Windrush',
      ],
    ],
    [
      1,
      2,
      belt,
      true,
      [
        'housing',
        'leisure',
        'housing',
        'housing',
        'school',
        'housing',
        'housing',
        'retail',
        'housing',
      ],
      [
        'Ashby',
        'Linden Park',
        'Fairholme',
        'Rowan Vale',
        'Cedar School',
        'Hollins',
        'Marlow',
        'Brackenridge',
        'Elmstead',
      ],
    ],
    [
      4,
      5,
      belt,
      true,
      [
        'industry',
        'housing',
        'housing',
        'retail',
        'housing',
        'industry',
        'housing',
        'school',
        'housing',
      ],
      [
        'Ironbridge',
        'Thornbury',
        'Southmead',
        'Crossways',
        'Wexford',
        'Gasworks',
        'Highfield',
        'Northgate School',
        'Pinewood',
      ],
    ],
    [
      5,
      6,
      outer,
      false,
      ['industry', 'housing', 'stadium', 'housing', 'leisure', 'housing', 'industry', 'housing'],
      [
        'Harbour Works',
        'Meadowbank',
        'Arena',
        'Westholme',
        'Heathland Park',
        'Beacon Hill',
        'Steelyard',
        'Kestrel Rise',
      ],
    ],
  ]
  const specs: Spec[] = groups.flatMap(([top, bottom, sides, closed, uses, names]) =>
    uses.map((use, i): Spec => [
      names[i],
      use,
      top,
      bottom,
      sides[i],
      closed ? sides[(i + 1) % sides.length] : sides[i + 1],
      0,
      0,
    ]),
  )
  const city = build({ name: 'Northmoor', frame, rows, cross, period: U }, specs)

  const oldTown = Array.from({ length: 72 }, (_, i) =>
    frame((i * U) / 72, rows[0].f((i * U) / 72) - 26),
  )
  const [x0, y0, x1, y1, c] = [7650, 2300, 9350, 4150, 180]
  const airport = [
    [x0 + c, y0],
    [x1 - c, y0],
    [x1, y0 + c],
    [x1, y1 - c],
    [x1 - c, y1],
    [x0 + c, y1],
    [x0, y1 - c],
    [x0, y0 + c],
  ].map(([x, y]) => ({ x, y }))
  city.zones.push({
    id: city.next++,
    name: 'Old Town',
    use: 'retail',
    polygon: oldTown,
    capacity: 0,
    occupied: 0,
  })
  city.zones.push({
    id: city.next++,
    name: 'Skyport',
    use: 'airport',
    polygon: airport,
    capacity: 0,
    occupied: 0,
  })
  const density: Record<Use, number> = {
    housing: 0.011,
    office: 0.03,
    retail: 0.012,
    industry: 0.005,
    school: 0.006,
    stadium: 0,
    airport: 0.004,
    leisure: 0.003,
    hospital: 0.008,
  }
  for (const z of city.zones) {
    z.capacity = z.use === 'stadium' ? 40000 : Math.round(area(z.polygon) * density[z.use])
    z.occupied =
      z.use === 'stadium'
        ? 0
        : Math.round(z.capacity * (z.use === 'housing' ? 0.85 : z.use === 'airport' ? 0.6 : 0.72))
  }
  return city
}
