import { point, residential, centre, type Origin } from './survey.ts'
import type { Point } from '../core/model.ts'

export const river: Origin = {
  title: 'Mill town',
  label: 'ford',
  demand: 0.72,
  build(s) {
    const phase = s.int(-1500, 1500),
      span = s.int(7, 10),
      crossing = s.int(2, span - 2)
    const width = s.int(190, 250),
      depth = s.int(190, 230)
    const channel = (x: number) =>
      170 * Math.sin((x + phase) / 780) + 55 * Math.sin((x - phase) / 460)
    const survey = (side: number) => (i: number, j: number) => {
      const x = (i - crossing) * width * (1 + j * 0.07) + j * side * 20
      return point(x, channel(x) + side * (165 + j * depth))
    }
    const rows = s.int(3, 4)
    const old = s.ward({
      name: 'Millbank',
      position: survey(-1),
      columns: span,
      rows,
      depth: (i) => (Math.abs(i - crossing) <= 1 ? rows : s.int(1, rows)),
      avenue: { column: crossing },
      jitter: 22,
      use: (i, j) =>
        j === 0 && i < crossing
          ? 'industry'
          : i === crossing && j === 1
            ? 'office'
            : i === crossing - 1 && j === 2
              ? 'hospital'
              : s.pick(centre),
    })
    const south = s.ward({
      name: 'Newfields',
      position: survey(1),
      columns: span,
      rows: 4,
      depth: (i) => (i === 0 ? 4 : s.int(2, 4)),
      avenue: { row: 2, column: crossing },
      use: (i, j) =>
        i === crossing && j === 1 ? 'school' : i === 0 && j === 3 ? 'leisure' : s.pick(residential),
    })
    const a = old(crossing, 0),
      b = south(crossing, 0)
    s.link('Market Bridge', [a, b], 'street', true)
    s.gate(
      'Highmoor',
      [old(crossing, rows), point(-130, old(crossing, rows).y - 600)],
      s.int(115, 210),
    )
    s.gate(
      'West Vale',
      [south(0, 2), point(south(0, 2).x - 650, south(0, 2).y + 80)],
      s.int(125, 210),
    )
    s.terrain((x, y) => {
      const bank = Math.abs(y - channel(x)) - 70 - 12 * Math.sin(x / 270)
      return bank * (0.023 + 0.009 * Math.sin(x / 650))
    })
    return {
      crossing: 'Market Bridge',
      history:
        'Water powered the mills on the north bank. Newfields grew to the south after the war, but the old market crossing still carries both commuters and goods.',
      question: 'Can you keep Market Bridge open to shoppers while the morning shift changes?',
    }
  },
}

export const railway: Origin = {
  title: 'Railway city',
  label: 'wick',
  demand: 0.73,
  build(s) {
    const span = s.int(10, 13),
      crossing = s.pick([2, 3, span - 3, span - 2])
    const width = s.int(205, 245),
      height = s.int(175, 235)
    const position = (side: number) => (i: number, j: number) =>
      point(i * width, side * (95 + height * j))
    const north = s.ward({
      name: 'Exchange',
      columns: span,
      rows: 3,
      position: position(-1),
      depth: (i) => (Math.abs(i - crossing) <= 1 ? 3 : s.int(1, 3)),
      jitter: 6,
      avenue: { row: 1, column: crossing },
      use: (i, j) =>
        j === 0 && i > span / 2
          ? 'industry'
          : i === crossing && j === 2
            ? 'office'
            : s.pick(centre),
    })
    const south = s.ward({
      name: 'Southgate',
      columns: span,
      rows: 5,
      depth: (i) => (Math.abs(i - span / 2) <= 1 ? 5 : s.int(2, 4)),
      position: (i, j) =>
        point(
          i * width + Math.max(0, j - 1) * 55,
          95 + height * j + 0.03 * j * (i - span / 2) ** 2 * 12,
        ),
      avenue: { row: 2, column: crossing },
      use: (i, j) =>
        i === crossing && j === 1 ? 'school' : j === 0 && i === 1 ? 'leisure' : s.pick(residential),
    })
    s.link('Station Viaduct', [north(crossing, 0), south(crossing, 0)], 'avenue', true)
    s.gate('Old Road', [north(0, 1), point(-580, -450)], 200)
    s.gate('Westfield', [south(span, 2), point(span * width + 610, 400)], 150)
    const platforms = [1, Math.floor(span / 2), span - 1]
    const stops = ['Park', 'Exchange', 'Works']
    s.line(
      'R1 · Valley line',
      'rail',
      s.int(12, 22),
      platforms.map((i, index) => ({
        x: i * width,
        y: 0,
        name: stops[index],
        entrance: index === 1 ? north(i, 0) : south(i, 0),
      })),
    )
    const city = s.city
    const train = city.transit!.lines[0]
    city.markets = [
      {
        id: city.next++,
        name: 'Valley towns',
        profile: 'intercity',
        inbound: 320,
        outbound: 210,
        links: [
          { id: city.next++, kind: 'rail', ref: train.id, stop: train.stops[0], minutes: 25 },
        ],
      },
    ]
    const terminal = city.zones.filter((z) => z.use === 'industry').at(-1)!
    terminal.hub = 'rail'
    terminal.name = 'Works Yard'
    s.terrain((x, y) => 10 + Math.abs(y) * 0.021 * (1 + 0.34 * Math.cos(x / 500)))
    return {
      crossing: 'Station Viaduct',
      history:
        'Works Yard sends freight west past Exchange. Southgate was built on the far side of the tracks. Valley line trains still call at three platforms, but the viaduct is the only road across.',
      question: 'Would a second crossing help more than a frequent shuttle to Exchange?',
    }
  },
}

export const coast: Origin = {
  title: 'Coastal towns',
  label: 'haven',
  demand: 0.92,
  build(s) {
    const phase = s.int(-1400, 1400)
    const shore = (x: number) => 300 * Math.sin((x + phase) / 980) + 90 * Math.cos(x / 530)
    const road = (x: number) => point(x, shore(x) - 375)
    const inlet = s.int(680, 1120),
      bay = s.int(640, 1080)
    const span = s.int(4, 6),
      spacing = s.int(200, 255)
    const west = -inlet - 3 * spacing,
      east = span * spacing + bay
    function terrace(start: number) {
      return (i: number, j: number) => {
        const x = start + spacing * i
        return point(x, shore(x) - 130 - 245 * j)
      }
    }
    const port = s.ward({
      name: 'Docklands',
      position: terrace(west),
      columns: 3,
      rows: 3,
      depth: (i) => (i === 1 ? 3 : s.int(2, 3)),
      avenue: { row: 1 },
      use: (i, j) => (j === 0 ? 'industry' : i === 1 && j === 1 ? 'leisure' : 'housing'),
    })
    const civic = s.ward({
      name: 'Old Port',
      position: terrace(0),
      columns: span,
      rows: 3,
      depth: (i) => (i === 1 ? 3 : s.int(2, 3)),
      avenue: { row: 1 },
      use: (i, j) =>
        j === 0 ? 'retail' : j === 1 ? 'office' : i === 0 ? 'hospital' : s.pick(centre),
    })
    const bluff = s.ward({
      name: 'East Cliff',
      position: terrace(east),
      columns: s.int(4, 6),
      rows: 3,
      depth: (i) => (i === 1 ? 3 : s.int(2, 3)),
      avenue: { row: 1 },
      use: (i, j) => (i === 1 && j === 1 ? 'school' : s.pick(residential)),
    })
    function coastRoad(x: number, length: number, name: string) {
      s.link(
        name,
        Array.from({ length: 17 }, (_, i) => road(x + (length * i) / 16)),
        'street',
      )
    }
    coastRoad(-inlet, inlet, 'Salt Road')
    coastRoad(span * spacing, bay, 'Cliff Road')
    const limit = Math.max(...s.city.nodes.map((n) => n.x))
    s.gate('Bay', [port(0, 1), road(west - 350), road(west - 675)], s.int(110, 190))
    s.gate('Headland', [road(limit), road(limit + 360), road(limit + 710)], s.int(120, 200))
    s.line('B1 · Coast', 'bus', s.int(9, 16), [
      { ...port(1, 1), name: 'Docklands' },
      { ...civic(0, 1), name: 'West Gate' },
      { ...civic(Math.floor(span / 2), 1), name: 'Central' },
      { ...bluff(0, 1), name: 'East Cliff' },
      { ...bluff(3, 1), name: 'High Street' },
    ])
    const quay = west + 2 * spacing
    const start = quay + 25
    const end = quay + spacing - 25
    const site = [
      point(start, shore(start) - 100),
      point(end, shore(end) - 100),
      point(end, shore(end) - 28),
      point(start, shore(start) - 28),
    ]
    s.city.zones.push({
      id: s.city.next++,
      use: 'industry',
      hub: 'dock',
      polygon: site,
      name: 'Salt Quay',
      capacity: 250,
      occupied: 210,
    })
    s.terrain((x, y) => {
      const inland = shore(x) - y
      return inland < 0
        ? -1
        : inland * 0.024 + Math.max(0, inland - 765) * 0.28 * (1 + 0.25 * Math.sin(x / 300))
    })
    return {
      crossing: 'Cliff Road',
      history:
        'Fishing villages became one long city between the sea and the ridge. Port lorries and the coastal bus still share the narrow roads around the headlands.',
      question:
        'Can you give East Cliff a reliable way into town without cutting a motorway through the old port?',
    }
  },
}

export const belt: Origin = {
  title: 'Motor suburbs',
  label: 'field',
  demand: 0.63,
  build(s) {
    const radius = s.int(1120, 1350)
    const columns = s.int(9, 12),
      turn = s.int(Math.floor(columns / 2), Math.ceil(columns / 2))
    const polar = (i: number, j: number) => {
      const theta = (i - turn) * 0.15
      const r = radius + j * 205
      return point(r * Math.sin(theta), r * Math.cos(theta))
    }
    const arc = s.ward({
      name: 'Parklands',
      position: polar,
      columns,
      rows: 4,
      depth: (i) => s.int(2, 4),
      avenue: { row: 1, column: turn },
      use: (i, j) =>
        i === turn && j === 1 ? 'school' : i === 0 && j === 0 ? 'leisure' : s.pick(residential),
    })
    const core = s.ward({
      name: 'Central',
      position: (i, j) => point((i - 3) * 205, 90 - 200 * j),
      columns: 6,
      rows: 4,
      depth: (i) => s.int(2, 4),
      avenue: { row: 1, column: 3 },
      use: (i, j) => (i === 5 ? 'industry' : j === 1 ? 'office' : s.pick(centre)),
    })
    const interchange = point(0, 585)
    const from = core(3, 0),
      to = arc(turn, 0)
    function arm(a: Point, b: Point, start: boolean) {
      s.link('Parkway Avenue', [a, b])
      const x = start ? -370 : 370
      const join = point(x, interchange.y)
      const end = point(2 * x, interchange.y)
      s.link('Outer Belt', [join, interchange], 'highway')
      s.link('Outer Belt', [end, join], 'highway')
      s.gate(
        start ? 'Western' : 'Eastern',
        [end, point(x * 4.5, interchange.y)],
        s.int(270, 455),
        'highway',
      )
    }
    arm(from, interchange, true)
    arm(interchange, to, false)
    const signal = s.city.nodes.find((n) => n.x === interchange.x && n.y === interchange.y)!
    signal.control = 'signal'
    signal.name = 'Parkway Lights'
    s.terrain((x, y) => 28 + 16 * Math.sin((x + y) / 610) + 11 * Math.cos(y / 430))
    return {
      crossing: 'Outer Belt',
      history:
        'Parklands was laid out around a belt road. Only one radial link to Central was finished. Through traffic now meets the morning commute at Parkway Lights.',
      question: 'Can you separate the two streams without cutting through Parklands?',
    }
  },
}
