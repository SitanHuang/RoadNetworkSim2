import type { City, Point, Road } from '../core/model.ts'
import { mix } from '../core/geometry.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import { pointAt } from '../terrain/model.ts'
import { service } from '../transit/model.ts'
import type { Stop, Line } from '../transit/model.ts'
import { roadside } from '../transit/rail.ts'

type ServiceOptions = {
  allDay?: boolean
  loop?: boolean
  bends?: [Stop, Point[]][]
}

// Station positions from Chicago Transit Authority via Chicago Data Portal,
// dataset 8pix-ypme. Alignments and service levels are scenario choices.
export function installChicagoTransit(city: City): void {
  const stops: Stop[] = []
  const lines: Line[] = []
  const site = (lat: number, lon: number) => pointAt(city.terrain!, { lat, lon })
  const streets = new SpatialIndex<Road>()
  for (const road of city.roads) streets.insert(road, bounds(road.points))

  // Where the nearest street lies beyond the platform, start the search
  // at the end of the concourse. Offsets are metres east and south.
  function station(name: string, lat: number, lon: number, parking = 0, [east, south] = [0, 0]) {
    const p = site(lat, lon)
    const stop: Stop = { ...p, name, id: city.next++, platform: 'metro', parking }
    const door = { x: p.x + east, y: p.y + south }
    const roads = [...streets.within(bounds([door], 100))]
    const { entrance } = roadside({ ...city, roads }, door, 'metro')
    if (entrance) stop.entrance = entrance
    stops.push(stop)
    return stop
  }

  function line(
    name: string,
    color: string,
    headway: number,
    capacity: number,
    route: Stop[],
    options: ServiceOptions = {},
  ) {
    const l = service(
      city.next++,
      name,
      'metro',
      route.map((s) => s.id),
    )
    l.color = color
    l.headway = headway * 60
    l.dwell = options.loop ? 20 : 25
    l.capacity = capacity
    if (options.loop) l.loop = true
    if (options.allDay) l.first = 0
    else l.last = 3600
    if (options.bends) {
      const guides = new Map(options.bends)
      l.guides = route
        .slice(0, options.loop ? route.length : route.length - 1)
        .map((s) => guides.get(s) ?? [])
    }
    lines.push(l)
  }

  // A shared stop permits an in-station transfer. Separate underground
  // platforms at Jackson and Roosevelt meet at a common concourse.
  const belmont = station('Belmont', 41.939751, -87.65338)
  const fullerton = station('Fullerton', 41.925051, -87.652866)
  const clark = station('Clark/Lake', 41.885737, -87.630886)
  const clarkBlue = station('Clark/Lake subway', 41.885737, -87.63185)
  const state = station('State/Lake', 41.88574, -87.627835)
  const washington = station('Washington/Wabash', 41.88322, -87.626189)
  const adams = station('Adams/Wabash', 41.879507, -87.626037)
  const washingtonWells = station('Washington/Wells', 41.882695, -87.63378)
  const quincy = station('Quincy/Wells', 41.878723, -87.63374)
  const jacksonRed = station('Jackson/State', 41.878153, -87.627596)
  const jacksonBlue = station('Jackson/Dearborn', 41.878183, -87.629296)
  const dearborn = station('Washington/Dearborn', 41.883164, -87.62944)
  const roosevelt = station('Roosevelt', 41.867405, -87.62659)
  const rooseveltRed = station('Roosevelt/State', 41.867368, -87.627402)
  const lake = station('Lake/State', 41.884809, -87.627813)
  const ashland = station('Ashland/Lake', 41.885269, -87.666969)
  const morgan = station('Morgan', 41.885586, -87.652193)
  const clinton = station('Clinton/Lake', 41.885678, -87.641782)
  jacksonRed.entrance = jacksonBlue.entrance = mix(jacksonRed, jacksonBlue, 0.5)
  rooseveltRed.entrance = roosevelt.entrance = mix(rooseveltRed, roosevelt, 0.5)
  lake.entrance = state.entrance = mix(lake, state, 0.5)
  clark.entrance = clarkBlue.entrance = mix(clark, clarkBlue, 0.5)

  // Align the short platforms either side of the downtown turns so there
  // is enough straight track for the entire train to stop.
  clark.angle = -18
  clarkBlue.angle = 15
  state.angle = 25
  washington.angle = 90
  jacksonBlue.angle = 95
  dearborn.angle = 90

  const clybourn = station('North/Clybourn', 41.910655, -87.649177)
  line(
    'Red Line',
    '#bd2445',
    5,
    520,
    [
      station('Argyle', 41.973453, -87.65853, 0, [-55, 0]),
      station('Lawrence', 41.969139, -87.658493),
      station('Wilson', 41.964273, -87.657588),
      station('Sheridan', 41.953775, -87.654929),
      station('Addison/Red', 41.947428, -87.653626),
      belmont,
      fullerton,
      clybourn,
      station('Clark/Division', 41.90392, -87.631412),
      station('Chicago/State', 41.896671, -87.628176),
      station('Grand/State', 41.891665, -87.628021),
      lake,
      station('Monroe/State', 41.880745, -87.627696),
      jacksonRed,
      station('Harrison', 41.874039, -87.627479),
      rooseveltRed,
      station('Cermak-Chinatown', 41.853206, -87.630968),
      station('Sox-35th', 41.831191, -87.630636),
      station('47th/Dan Ryan', 41.810318, -87.63094, 120),
    ],
    { allDay: true, bends: [[clybourn, [site(41.90436, -87.6398)]]] },
  )

  const grand = station('Grand/Milwaukee', 41.891189, -87.647578)
  line(
    'Blue Line',
    '#146bb4',
    6,
    520,
    [
      station('Jefferson Park', 41.970634, -87.760892, 180),
      station('Montrose/Blue', 41.961539, -87.743574),
      station('Irving Park/Blue', 41.952925, -87.729229),
      station('Addison/Blue', 41.94738, -87.71906),
      station('Belmont/Blue', 41.938132, -87.712359),
      station('Logan Square', 41.929728, -87.708541),
      station('California/Milwaukee', 41.921939, -87.69689),
      station('Western/Milwaukee', 41.916157, -87.687364),
      station('Damen/Milwaukee', 41.909744, -87.677437),
      station('Division', 41.903355, -87.666496),
      station('Chicago/Milwaukee', 41.896075, -87.655214),
      grand,
      clarkBlue,
      dearborn,
      station('Monroe/Dearborn', 41.880703, -87.629378),
      jacksonBlue,
      station('LaSalle', 41.875568, -87.631722),
      station('Clinton/Blue', 41.875539, -87.640984),
      station('UIC-Halsted', 41.875474, -87.649707, 0, [0, 65]),
      station('Racine', 41.87592, -87.659458),
      station('Illinois Medical District', 41.875706, -87.673932),
      station('Western/Blue', 41.875478, -87.688436),
      station('Kedzie-Homan', 41.874341, -87.70604),
      station('Pulaski/Blue', 41.873797, -87.725663),
      station('Cicero/Blue', 41.871574, -87.745154),
      station('Austin/Blue', 41.870851, -87.776812, 140),
    ],
    { allDay: true, bends: [[grand, [site(41.88596, -87.6387)]]] },
  )

  line('Green Line', '#17764c', 8, 400, [
    station('Austin/Lake', 41.887293, -87.774135, 100),
    station('Central', 41.887389, -87.76565),
    station('Laramie', 41.887163, -87.754986),
    station('Cicero/Lake', 41.886519, -87.744698),
    station('Pulaski/Lake', 41.885412, -87.725404),
    station('Conservatory', 41.884904, -87.716523),
    station('Kedzie/Lake', 41.884321, -87.706155),
    station('California/Lake', 41.88422, -87.696234),
    station('Damen/Lake', 41.884974, -87.676891),
    ashland,
    morgan,
    clinton,
    clark,
    state,
    washington,
    adams,
    roosevelt,
    station('Cermak-McCormick Place', 41.853115, -87.626402),
    station('35th-Bronzeville-IIT', 41.831677, -87.625826),
    station('Indiana', 41.821732, -87.621371),
    station('43rd', 41.816462, -87.619021),
    station('47th/Green', 41.809209, -87.618826),
    station('51st', 41.80209, -87.618487),
  ])

  line('Brown Line', '#844a26', 7, 440, [
    station('Kimball', 41.967901, -87.713065, 120),
    station('Kedzie/Brown', 41.965996, -87.708821),
    station('Francisco', 41.966046, -87.701644),
    station('Rockwell', 41.966115, -87.6941),
    station('Western/Brown', 41.966163, -87.688502),
    station('Damen/Brown', 41.966286, -87.678639),
    station('Montrose/Brown', 41.961756, -87.675047),
    station('Irving Park/Brown', 41.954521, -87.674868),
    station('Addison/Brown', 41.947028, -87.674642),
    station('Paulina', 41.943623, -87.670907),
    station('Southport', 41.943744, -87.663619),
    belmont,
    station('Wellington', 41.936033, -87.653266),
    station('Diversey', 41.932732, -87.653131),
    fullerton,
    station('Armitage', 41.918217, -87.652644),
    station('Sedgwick', 41.910409, -87.639302),
    station('Chicago/Franklin', 41.89681, -87.635924),
    station('Merchandise Mart', 41.888969, -87.633924),
    washingtonWells,
    quincy,
  ])

  line('Pink Line', '#b44382', 9, 320, [
    station('54th/Cermak', 41.851773, -87.756692, 150),
    station('Cicero/Pink', 41.85182, -87.745336),
    station('Kostner', 41.853751, -87.733258, 0, [-55, 0]),
    station('Pulaski/Pink', 41.853732, -87.724311),
    station('Central Park', 41.853839, -87.714842),
    station('Kedzie/Pink', 41.853964, -87.705408),
    station('California/Pink', 41.854109, -87.694774),
    station('Western/Pink', 41.854225, -87.685129),
    station('Damen/Pink', 41.854517, -87.675975),
    station('18th', 41.857908, -87.669147),
    station('Polk', 41.871551, -87.66953),
    ashland,
    morgan,
    clinton,
    clark,
  ])

  line('Orange Line', '#c46513', 8, 400, [
    station('Pulaski/Orange', 41.799756, -87.724493, 180),
    station('Kedzie/Orange', 41.804236, -87.704406),
    station('Western/Orange', 41.804546, -87.684019),
    station('35th/Archer', 41.829353, -87.680622),
    station('Ashland/Orange', 41.839234, -87.665317),
    station('Halsted/Orange', 41.84678, -87.648088),
    roosevelt,
    adams,
  ])

  // The downtown circulator allows the branch services to turn back.
  line(
    'Loop Local',
    '#654b94',
    4,
    290,
    [
      clark,
      state,
      washington,
      adams,
      station('Harold Washington Library', 41.876862, -87.628196),
      station('LaSalle/Van Buren', 41.8768, -87.631739),
      quincy,
      washingtonWells,
    ],
    { loop: true },
  )

  city.transit = { stops, lines }
}
