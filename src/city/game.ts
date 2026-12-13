import { propose, type Proposal } from '../settlement/plan.ts'
import { affordable, construct, type Settlement } from '../settlement/build.ts'
import { compete } from '../economy/enterprise.ts'
import { LandBook } from '../land/history.ts'
import { exportRoadHistory, importRoadHistory } from './road-history.ts'
import { copyDevelopment, growthBalance } from './development.ts'
import type { activeJourneys } from './active-journeys.ts'
import { reconcileTerminals, updateExternalDemand } from './boundary.ts'
import { applyMetadata, type Metadata } from './metadata.ts'
import { type Connection, accessibility } from './access.ts'
import { defaults, grow, value } from './growth.ts'
import { Simulation, dt } from '../core/simulation.ts'
import type { City, Road, Point } from '../core/model.ts'
import type { TripPeriod } from '../core/trip-report.ts'
import type { Summary } from '../core/history.ts'

export type Underlay = Point & { src: string; width: number; opacity: number }
type Edit = { city: City; charge: number; editedZones: Set<number> } | { metadata: Metadata[] }

export function corridorIds(city: City, id: number) {
  const found = new Set<number>()
  const first = city.roads.find((r) => r.id === id)!
  function heading(road: Road, node: number) {
    const p = road.points
    const a = node === road.a ? p[0] : p.at(-1)!
    const b = node === road.a ? p[1] : p.at(-2)!
    return Math.atan2(b.y - a.y, b.x - a.x)
  }
  const stack = [first]
  while (stack.length) {
    const current = stack.pop()!
    if (found.has(current.id)) continue
    found.add(current.id)
    for (const node of [current.a, current.b]) {
      let best = -0.75,
        next
      for (const road of city.roads) {
        if (road.kind !== first.kind || (road.a !== node && road.b !== node)) continue
        const dot = Math.cos(heading(current, node) - heading(road, node))
        if (dot < best) {
          best = dot
          next = road
        }
      }
      if (next) stack.push(next)
    }
  }
  return found
}

export type DevelopmentSample = { time: number; residents: number; jobs: number }

function observation(city: City, time: number): DevelopmentSample {
  const { residents, jobs } = growthBalance(city)
  return { time, residents: Math.round(residents), jobs: Math.round(jobs) }
}

export class Game {
  settlement: Settlement = { remaining: 0, recent: [] }
  deferConstruction = false
  proposal?: Proposal
  land = new LandBook()
  development: DevelopmentSample[]
  city: City
  sim: Simulation
  activeJourneys?: ReturnType<typeof activeJourneys>
  policy = defaults()
  scale = 1
  private accessSurvey?: { access: Map<number, number>; connections: Map<number, Connection[]> }
  get access() {
    if (!this.accessSurvey) this.refreshAccess()
    return this.accessSurvey!.access
  }
  get connections() {
    if (!this.accessSurvey) this.refreshAccess()
    return this.accessSurvey!.connections
  }
  applyAccess(access: Map<number, number>, connections: Map<number, Connection[]>) {
    this.accessSurvey = { access, connections }
  }
  baseline?: Summary[]
  baselineTrips?: Record<number, Pick<TripPeriod, 'delay' | 'p90'>>

  pinBaseline(minutes: number) {
    const history = this.sim.history
    this.baseline = history.samples.slice(-minutes)
    this.baselineTrips = {}
    for (const duration of [15, 30, 60, 180, 360, 720, 1440]) {
      const { delay, p90 } = history.period(Math.min(duration, minutes))
      this.baselineTrips[duration] = { delay, p90 }
    }
  }

  underlay?: Underlay
  past: Edit[] = []
  future: Edit[] = []
  revision = 0
  private pendingMetadata: Metadata[] = []

  constructor(city: City, start?: number, saved?: ReturnType<Simulation['save']>) {
    this.city = city
    if (city.boundary) reconcileTerminals(city)
    this.sim = new Simulation(city, start)
    if (saved) this.sim.restore(saved)
    this.development = [observation(city, this.sim.time)]
    this.refreshAccess()
  }

  refreshAccess() {
    const connections = new Map<number, Connection[]>()
    this.applyAccess(accessibility(this.city, this.sim, connections), connections)
  }

  measureLand() {
    const before = this.land.readings
    this.land.measure(this)
    if (before !== this.land.readings) this.updateMarkets()
  }

  updateMarkets() {
    this.sim.demand.external.freight.invalidate()
    if (
      this.policy.economy !== false &&
      this.policy.mode !== 'planned' &&
      this.policy.mode !== 'fixed' &&
      this.policy.pace
    )
      compete(this.city, this.land.readings, this.land.at, this.sim.deliveries)
    else for (const zone of this.city.zones) delete zone.enterprise
  }

  step() {
    if (this.land.at < 0 || this.land.market !== this.policy.market) this.measureLand()
    this.sim.step(this.scale, false, this.policy.demandMinute)
    if (this.sim.tick % (300 / dt) === 0) {
      this.refreshAccess()
      this.measureLand()
      grow(this.city, this.policy, 300, this.access, this.land.readings)
      this.development.push(observation(this.city, this.sim.time))
      if (this.development.length > 289) this.development.shift()
      updateExternalDemand(this.city)
      this.extendTown()
      this.sim.demand.events = this.sim.demand.events.filter(
        (e) => e.start + e.duration > this.sim.time,
      )
    }
  }

  private extendTown() {
    const { policy, settlement, sim } = this
    if (
      !policy.settlement ||
      policy.settlement === 'manual' ||
      !policy.pace ||
      policy.mode === 'fixed'
    )
      return
    settlement.remaining -= 300 * policy.pace
    if (settlement.remaining > 0) return
    const plan = propose(this.city, policy, this.land.readings, Math.floor(sim.time / 300))
    if (!plan || !affordable(plan, policy)) {
      settlement.message = plan
        ? 'Waiting for construction funds.'
        : 'Waiting for demand or a suitable site.'
      settlement.remaining = 3600
      return
    }
    delete settlement.message
    settlement.remaining = 14400
    if (this.deferConstruction) this.proposal = plan
    else this.buildSettlement(plan)
  }

  buildSettlement(plan: Proposal) {
    if (
      this.policy.settlement !== plan.policy ||
      this.policy.mode === 'fixed' ||
      !this.policy.pace ||
      !affordable(plan, this.policy)
    )
      return
    let record: import('../settlement/build.ts').Expansion
    this.edit((city) => {
      record = construct(city, plan, this.sim.time)
    })
    this.settlement.recent = [record!, ...this.settlement.recent.slice(0, 7)]
  }

  get previousLayout(): City | undefined {
    for (let i = this.past.length - 1; i >= 0; i--) {
      const entry = this.past[i]
      if ('city' in entry) return entry.city
    }
  }

  private remember(entry: Edit) {
    this.past.push(entry)
    if (this.past.length > 60) this.past.shift()
    this.future = []
  }

  private changeMetadata(changes: Metadata[]) {
    const inverse = applyMetadata(this.city, changes)
    this.pendingMetadata.push(...changes)
    return { metadata: inverse }
  }

  metadata(...changes: Metadata[]) {
    if (changes.length) this.remember(this.changeMetadata(changes))
  }

  drainMetadata() {
    const changes = this.pendingMetadata
    if (changes.length) this.pendingMetadata = []
    return changes
  }

  edit(change: (city: City) => void) {
    const { terrain, regional, ...layout } = this.city
    const city: City = { ...structuredClone(layout), terrain, regional }
    change(city)
    if (this.city.boundary || city.boundary) reconcileTerminals(city)
    const charge = this.policy.mode === 'budget' ? Math.max(0, value(city) - value(this.city)) : 0
    if (charge > 0 && charge > this.policy.balance)
      throw new Error('Construction exceeds the available balance.')
    // A road edit can split a frontage. Only those districts and explicit
    // land use edits should revert to their earlier population when undone.
    const old = new Map(this.city.zones.map((z) => [z.id, z]))
    const editedZones = new Set<number>()
    for (const z of city.zones) {
      const before = old.get(z.id)
      if (
        before &&
        (before.capacity !== z.capacity || before.occupied !== z.occupied || before.use !== z.use)
      )
        editedZones.add(z.id)
    }
    this.remember({ city: this.city, charge, editedZones })
    this.apply(city, charge)
  }

  undo(redo = false) {
    const from = redo ? this.future : this.past
    const to = redo ? this.past : this.future
    const entry = from.pop()
    if (!entry) return
    if ('metadata' in entry) {
      to.push(this.changeMetadata(entry.metadata))
      return
    }
    to.push({ ...entry, city: this.city })
    const current = new Map(this.city.zones.map((z) => [z.id, z]))
    for (const z of entry.city.zones) {
      const old = current.get(z.id)
      if (!old || entry.editedZones.has(z.id)) continue
      copyDevelopment(z, old)
    }
    // Undo restores the layout while trip records still refer to later IDs.
    entry.city.next = Math.max(entry.city.next, this.city.next)
    this.apply(entry.city, redo ? entry.charge : -entry.charge)
  }

  private apply(city: City, charge: number) {
    // A new revision includes these edits in the full city sent to the worker.
    this.pendingMetadata = []
    this.policy.balance -= charge
    this.city = city
    this.land.invalidate()
    this.sim.replace(city)
    // The worker supplies the next survey. Compute it locally only when
    // a report is opened before the first frame of this revision.
    this.accessSurvey = undefined
    this.revision++
  }

  save(includeRoads = true) {
    return {
      version: 1,
      settlement: this.settlement,
      land: this.land.save(),
      roadHistory: includeRoads ? exportRoadHistory(this) : undefined,
      development: this.development,
      city: this.city,
      policy: this.policy,
      scale: this.scale,
      baseline: this.baseline,
      baselineTrips: this.baselineTrips,
      underlay: this.underlay,
      simulation: this.sim.save(),
    }
  }

  static load(data: ReturnType<Game['save']>) {
    if (data.version !== 1) throw new Error('Unsupported city file version.')
    const game = new Game(data.city, undefined, data.simulation)
    game.policy = data.policy
    if (data.settlement) game.settlement = data.settlement
    if (data.land) game.land.restore(data.land)
    game.scale = data.scale
    game.baseline = data.baseline
    game.baselineTrips = data.baselineTrips
    game.underlay = data.underlay
    game.development = data.development ?? [observation(game.city, game.sim.time)]
    importRoadHistory(game, data.roadHistory)
    return game
  }
}
