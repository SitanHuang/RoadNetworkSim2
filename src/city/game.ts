import { openingBase, type MarketBase } from '../economy/investment.ts'
import { advanceHouseholds, type HouseholdState } from '../economy/households.ts'
import {
  marketStudy,
  adjustExpectations,
  capacityGaps,
  developmentBalance,
  respondsToDemand,
  type Quantities,
} from '../economy/markets.ts'
import { propose, type Proposal } from '../settlement/plan.ts'
import { affordable, construct, type Settlement } from '../settlement/build.ts'
import { outputReading } from '../economy/output.ts'
import { compete, regionalCompetition } from '../economy/enterprise.ts'
import { LandBook } from '../land/history.ts'
import { exportRoadHistory, importRoadHistory } from './road-history.ts'
import { copyDevelopment, growthBalance } from './development.ts'
import type { activeJourneys } from './active-journeys.ts'
import { reconcileTerminals, updateExternalDemand } from './boundary.ts'
import { applyMetadata, type Metadata } from './metadata.ts'
import { type Connection, accessibility } from './access.ts'
import { defaults, grow, value } from './growth.ts'
import { Simulation, dt } from '../core/simulation.ts'
import { roadChain } from './road-corridors.ts'
import type { City, Point } from '../core/model.ts'
import type { TripPeriod } from '../core/trip-report.ts'
import type { Summary } from '../core/history.ts'

export type Underlay = Point & { src: string; width: number; opacity: number }
type Edit = { city: City; charge: number; editedZones: Set<number> } | { metadata: Metadata[] }

export function corridorIds(city: City, id: number) {
  const road = city.roads.find((r) => r.id === id)!
  return new Set(road.roundabout ? [id] : roadChain(city, road).ids)
}

export type DevelopmentSample = {
  migration?: number
  formed?: number
  gap?: Quantities
  time: number
  residents: number
  jobs: number
}

function observation(city: City, time: number): DevelopmentSample {
  const { residents, jobs } = growthBalance(city)
  return { time, residents: Math.round(residents), jobs: Math.round(jobs) }
}

export class Game {
  settlement: Settlement = { remaining: 0, recent: [] }
  deferConstruction = false
  proposal?: Proposal
  land = new LandBook()
  marketBase: MarketBase
  households?: HouseholdState
  expectations?: Quantities
  development: DevelopmentSample[]
  city: City
  sim: Simulation
  journeysByEndpoint?: Map<number, ReturnType<typeof activeJourneys>>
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
    this.marketBase = openingBase(city)
    this.development = [observation(city, this.sim.time)]
    this.refreshAccess()
  }

  refreshAccess() {
    const connections = new Map<number, Connection[]>()
    this.applyAccess(accessibility(this.city, this.sim, connections), connections)
  }

  measureLand() {
    this.updateDevelopment(0)
  }

  private updateDevelopment(developmentSeconds: number) {
    const before = this.land.readings
    const sample = this.land.measure(this)
    if (before !== this.land.readings) this.updateMarkets()
    if (developmentSeconds) {
      const study = respondsToDemand(this.policy) ? marketStudy(this) : undefined
      grow(
        this.city,
        this.policy,
        developmentSeconds,
        this.access,
        this.land.readings,
        developmentBalance(this, study),
      )
      if (study) {
        const elapsed = developmentSeconds * this.policy.pace
        this.expectations = adjustExpectations(study, elapsed)
        this.households = advanceHouseholds(
          study.homes,
          study.labour.residents,
          growthBalance(this.city).residents,
          elapsed,
        )
      } else if (this.policy.pace && this.policy.mode !== 'fixed') this.expectations = undefined
    }
    if (sample) {
      const output = outputReading(this.city.zones, (id) => this.sim.districtTrips.districtFor(id))
      if (output) sample.output = output
    }
  }

  updateMarkets() {
    this.sim.demand.external.freight.invalidate()
    if (regionalCompetition(this.policy))
      compete(this.city, this.land.readings, this.land.at, this.sim.deliveries)
    else for (const zone of this.city.zones) delete zone.enterprise
  }

  step() {
    if (this.land.at < 0 || this.land.market !== this.policy.market) this.measureLand()
    this.sim.step(this.scale, false, this.policy.demandMinute)
    if (this.sim.tick % (300 / dt) === 0) {
      this.refreshAccess()
      this.updateDevelopment(300)
      const reading = observation(this.city, this.sim.time)
      if (this.expectations && respondsToDemand(this.policy)) {
        reading.gap = capacityGaps(this.city, this.expectations)
        reading.migration = this.households!.migration
        reading.formed = this.households!.formed
      }
      this.development.push(reading)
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
      marketBase: this.marketBase,
      households: this.households,
      expectations: this.expectations,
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
    if (data.marketBase) game.marketBase = data.marketBase
    game.households = data.households
    game.expectations = data.expectations
    game.development = data.development ?? [observation(game.city, game.sim.time)]
    importRoadHistory(game, data.roadHistory)
    return game
  }
}
