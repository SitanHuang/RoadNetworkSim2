import type { Fixture, MatchVisits } from '../events/visits.ts'
import { dryConnection } from '../terrain/model.ts'
import { EventCalendar } from '../events/calendar.ts'
import { External } from './external.ts'
import type { Driveway } from './frontage.ts'
import { reusableLots } from './layout-changes.ts'
import { streetLots, usableDriveway, type LotRows } from './frontage.ts'
import { center, distance, inside, project } from './geometry.ts'
import { SpatialIndex, bounds } from './space.ts'
import type { City, Junction, Use, Zone, VehicleKind } from './model.ts'
import type { Graph } from './routes.ts'

export class Random {
  state: number
  constructor(seed: number) {
    this.state = seed >>> 0
  }
  draw() {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type TravelMode =
  | 'car'
  | 'taxi'
  | 'unserved'
  | 'road'
  | 'walk'
  | 'scheduledBus'
  | 'metro'
  | 'rail'
  | 'mixed'
  | 'parkRide'
  | 'unavailable'

// Only paired experiments supply these callbacks. A missing arrival means
// that the journey failed before the traveller reached the destination.
export interface PassengerTrial {
  walkDraw: number
  preferences: Random
  choose(mode: TravelMode): void
  finish(arrival?: number): void
}

export interface Trip {
  resident?: number
  market?: number
  marketLink?: number
  boundary?: { line: number; stop: number; inbound: boolean }
  fixture?: Fixture
  inactiveEntry?: Driveway
  entryWait?: import('./driveway-gaps.ts').EntryWait
  commute?: import('./commutes.ts').CommuteMatch
  driver?: { profile: number; style: number; perception: number }
  trial?: {
    id: number
    profile: number
    style: number
    vehicleDraw?: number
    passenger?: PassengerTrial
  }
  holdsParking?: boolean
  vehicle?: VehicleKind
  busRun?: number
  parkRide?: number
  entry?: Driveway
  exit?: Driveway
  origin: number
  target: number
  source: number
  destination: number
  purpose: string
  start: number
}
export interface Surge {
  zone: number
  start: number
  duration: number
  volume: number
  outbound: boolean
}

// Each bell integrates to one over the day, including the tails across midnight.
function peak(hour: number, mean: number, width: number) {
  const d = (((hour - mean + 36) % 24) - 12) / width
  return Math.exp((-d * d) / 2) / (width * Math.sqrt(2 * Math.PI))
}

type Activity = Exclude<Use, 'housing'>
export function profile(use: Activity, hour: number): [number, number] {
  const p = (mean: number, width: number) => peak(hour, mean, width)
  switch (use) {
    case 'office':
      return [p(8.2, 1.05), p(17.6, 1.25)]
    case 'school':
      return [p(7.8, 0.43), p(15.3, 0.72)]
    case 'industry':
      return [0.7 * p(6.8, 1) + 0.3 * p(14.5, 0.8), 0.7 * p(15.6, 1) + 0.3 * p(23, 1)]
    case 'retail':
      return [0.42 * p(11, 2) + 0.58 * p(17, 2.5), 0.42 * p(12, 2) + 0.58 * p(18, 2.5)]
    case 'leisure':
      return [0.4 * p(11, 2) + 0.6 * p(18.5, 1.5), 0.4 * p(15, 2) + 0.6 * p(21.5, 1.5)]
    case 'stadium':
      return [p(18.6, 0.52), p(21.2, 0.28)]
    case 'airport':
      return [
        0.3 * p(6, 1) + 0.4 * p(12, 2) + 0.3 * p(18, 1),
        0.3 * p(9, 1) + 0.4 * p(15, 2) + 0.3 * p(21, 1),
      ]
    case 'hospital':
      return [0.5 / 24 + 0.5 * p(9, 2), 0.5 / 24 + 0.5 * p(16, 2)]
  }
}

const activities: Record<Activity, [string, number]> = {
  office: ['Work', 0.4],
  school: ['School', 0.12],
  industry: ['Shift', 0.12],
  retail: ['Shopping', 0.27],
  leisure: ['Leisure', 0.12],
  stadium: ['Match', 0.055],
  airport: ['Flight', 0.06],
  hospital: ['Hospital', 0.045],
}

function access(zone: Zone, graph: Graph, nodes: SpatialIndex<Junction>, city: City) {
  const p = zone.polygon,
    boundary = [...p, p[0]],
    middle = center(p)
  const choices: [number, number][] = []
  for (const node of nodes.within(bounds(p, 320))) {
    const id = node.id
    const links = [...graph.outgoing.get(id)!, ...graph.incoming.get(id)!]
    if (
      !links.some(
        (e) =>
          !e.road.tunnel &&
          !e.road.roundabout &&
          (e.road.kind === 'street' || e.road.kind === 'avenue'),
      )
    )
      continue
    if (zone.frontage && !links.some((e) => !e.road.tunnel && e.road.id === zone.frontage)) continue
    if (links.some((e) => e.road.kind === 'highway' || e.road.kind === 'ramp')) continue
    const near = inside(p, node) ? { distance: 0, point: node } : project(boundary, node)
    if (!dryConnection(city.terrain, near.point, node)) continue
    const gap = near.distance
    if (gap <= 320 || zone.frontage) choices.push([id, gap + 0.15 * distance(node, middle)])
  }
  return choices
    .sort((a, b) => a[1] - b[1])
    .slice(0, 4)
    .map(([id]) => id)
}

type Pair = { home: Zone; site: Zone; weight: number }
type Stream = { pair: Pair; rate: number; outbound: boolean; purpose: string }
export class Demand {
  lots: ReturnType<typeof streetLots>['lots']
  driveways: ReturnType<typeof streetLots>['access']
  gates = new Map<number, number[]>()
  events: Surge[] = []
  calendar: EventCalendar
  private homes: Zone[]
  readonly external: External
  private sites: Zone[]
  private pairs: Pair[] = []
  get candidateCount() {
    return this.pairs.length
  }
  private streams: Stream[] = []
  private total = 0
  private period = -1
  private demandMinute?: number
  private graph: Graph

  readonly lotRows: LotRows
  constructor(city: City, graph: Graph, before?: City, rows?: LotRows) {
    this.graph = graph
    const frontage = streetLots(city, rows, before && reusableLots(before, city))
    this.lotRows = frontage.rows
    this.lots = frontage.lots
    this.driveways = frontage.access
    this.calendar = new EventCalendar(city, graph, this.driveways)
    const nodes = new SpatialIndex<Junction>()
    for (const node of graph.nodes.values()) nodes.insert(node, bounds([node]))
    this.homes = city.zones.filter((z) => z.use === 'housing')
    this.sites = city.zones.filter((z) => z.use !== 'housing')
    for (const z of city.zones)
      this.gates.set(
        z.id,
        z.frontage && city.terrain && !this.lots.get(z.id)?.length
          ? []
          : access(z, graph, nodes, city),
      )
    this.external = new External(city, this.gates, this.driveways)
    // Sample within each activity separately so rare destinations still
    // compete for trips even in cities with thousands of street frontages.
    const groups = new Map<Use, Zone[]>()
    for (const site of this.sites) {
      if (!groups.has(site.use)) groups.set(site.use, [])
      groups.get(site.use)!.push(site)
    }
    for (const home of this.homes) {
      const origin = center(home.polygon)
      const sampler = new Random(home.id)
      for (const [use, sites] of groups) {
        const range = use === 'school' ? 1800 : use === 'retail' ? 3000 : 7000
        const count = Math.min(48, sites.length)
        const stride = sites.length / count
        for (let i = 0; i < count; i++) {
          const site = sites[Math.floor((i + sampler.draw()) * stride)]
          const d = distance(origin, center(site.polygon))
          this.pairs.push({ home, site, weight: stride * Math.exp(-d / range) })
        }
      }
    }
  }

  // Normalize by opportunities of the same type. Small destinations can draw
  // only a fraction of a city's potential trips.
  private update(now: number, demandMinute?: number) {
    // Rates apply to a whole minute, even after loading a save partway through it.
    const minute = Math.floor(now / 60)
    const time = minute * 60
    this.calendar.begin(time)
    this.total = 0
    this.streams = []
    const weights = new Map<Zone, Map<Use, number>>()
    const population = new Set<Zone>()
    for (const { home, site, weight } of this.pairs) {
      population.add(home)
      if (!weights.has(home)) weights.set(home, new Map())
      const row = weights.get(home)!
      row.set(site.use, (row.get(site.use) ?? 0) + weight * site.occupied)
    }
    let residents = 0
    for (const home of population) residents += home.occupied
    // Calendar allocations follow the simulation date even under a fixed daily profile.
    const hour = demandMinute === undefined ? (time / 3600) % 24 : demandMinute / 60
    for (const pair of this.pairs) {
      const { home, site, weight } = pair
      const use = site.use as Activity
      const [purpose, share] = activities[use]
      const sum = weights.get(home)!.get(use)!
      const flow =
        (home.occupied * share * site.occupied * weight) /
        Math.max(1, sum, residents * share * 0.45)
      const regular = this.calendar.regular(site, flow)
      const rates = profile(use, hour)
      for (let i = 0; i < 2; i++) {
        this.total += (regular * rates[i]) / 3600
        this.streams.push({ pair, rate: this.total, outbound: !!i, purpose })
      }
    }
    this.period = minute
    this.demandMinute = demandMinute
  }

  private trip(pair: Pair, outbound: boolean, purpose: string, start: number, rng: Random): Trip {
    const source = outbound ? pair.site.id : pair.home.id
    const destination = outbound ? pair.home.id : pair.site.id
    const gate = (id: number, exclude: number, departure: boolean) => {
      const nodes = this.gates
        .get(id)!
        .filter(
          (n) =>
            n !== exclude && (departure ? this.graph.outgoing : this.graph.incoming).get(n)!.length,
        )
      return nodes[Math.floor(rng.draw() * nodes.length)] ?? -1
    }
    const origin = gate(source, -1, true)
    const target = gate(destination, origin, false)
    const choose = (id: number) => {
      const options = this.driveways.get(id)!
      return options.length ? options[Math.floor(rng.draw() * options.length)] : undefined
    }
    const entry = choose(source),
      exit = choose(destination)
    return { source, destination, origin, target, purpose, start, entry, exit }
  }

  compareSite(home: Zone, site: Zone, purpose: string, time: number, resident: number) {
    const rng = new Random(Math.imul(resident, 0x85ebca6b) ^ site.id)
    const trip = this.trip({ home, site, weight: 1 }, false, purpose, time, rng)
    trip.resident = resident
    return trip
  }

  forecast(time: number) {
    if (this.period !== Math.floor(time / 60)) this.update(time, this.demandMinute)
    return this.calendar
  }

  generate(
    time: number,
    dt: number,
    scale: number,
    rng: Random,
    demandMinute?: number,
    matches?: MatchVisits,
    residents?: import('../residents/book.ts').Residents,
  ) {
    if (this.period !== Math.floor(time / 60) || demandMinute !== this.demandMinute)
      this.update(time, demandMinute)
    const trips: Trip[] = []
    const count = (rate: number) => {
      let n = 0
      for (let t = -Math.log(1 - rng.draw()); t < rate * dt; t -= Math.log(1 - rng.draw())) n++
      return n
    }
    for (let n = count(this.total * scale); n > 0; n--) {
      const value = rng.draw() * this.total
      let lo = 0,
        hi = this.streams.length - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (value < this.streams[mid].rate) hi = mid
        else lo = mid + 1
      }
      const { pair, outbound, purpose } = this.streams[lo]
      const assignment =
        demandMinute === undefined && residents
          ? residents.assign(pair.home, pair.site, outbound, purpose, time)
          : undefined
      const locations = assignment
        ? { ...pair, home: assignment.home, site: assignment.site }
        : pair
      const trip = this.trip(locations, outbound, purpose, time, rng)
      if (assignment) trip.resident = assignment.id
      trips.push(trip)
    }
    this.calendar.generate(
      time,
      dt,
      scale,
      rng,
      (home, site, outbound, purpose, fixture, visitor) => {
        const trip = this.trip({ home, site, weight: 1 }, outbound, purpose, time, rng)
        if (fixture) trip.fixture = fixture
        const plan = visitor?.plan
        if (visitor?.parked) {
          const { entry, origin } = visitor.parked
          trip.entry = entry && usableDriveway(this.graph, entry) ? entry : undefined
          trip.origin = origin
        }
        if (plan?.mode === 'taxi') trip.vehicle = 'taxi'
        else if (plan) trip.commute = plan
        trips.push(trip)
      },
      matches,
    )
    for (const event of this.events) {
      const t = (time - event.start) / event.duration
      if (t < 0 || t >= 1) continue
      const site = this.sites.find((z) => z.id === event.zone)
      if (!site || !this.homes.length) continue
      const rate = (event.volume / event.duration) * 6 * t * (1 - t)
      for (let n = count(rate); n > 0; n--) {
        const pair = {
          home: this.homes[Math.floor(rng.draw() * this.homes.length)],
          site,
          weight: 1,
        }
        trips.push(this.trip(pair, event.outbound, 'Event', time, rng))
      }
    }
    this.external.generate(trips, time, scale, rng, count, demandMinute)
    return trips
  }
}
