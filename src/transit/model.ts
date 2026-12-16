import type { MarketReport } from '../region/model.ts'
import type { Fixture } from '../events/visits.ts'
import type { BoardingHistory } from './boarding.ts'
import type { LineActivity, activityFrame } from './activity.ts'
import type { Survey } from './survey.ts'
import type { Point } from '../core/model.ts'
import type { Driveway } from '../core/frontage.ts'

export const modes = { bus: 'Bus', metro: 'Metro', rail: 'Regional rail' }
export type Mode = keyof typeof modes
export interface Stop extends Point {
  id: number
  name: string
  parking: number
  platform?: Mode
  angle?: number
  entrance?: Point
}
export interface Line {
  id: number
  color?: string
  name: string
  mode: Mode
  stops: number[]
  /** The first stop occurs once, with a final section back to that stop. */
  loop?: boolean
  /** Alignment points after each stop in forward order. */
  guides?: Point[][]
  enabled: boolean
  hold?: boolean
  headway: number
  dwell: number
  capacity: number
  /** Departure window in seconds of local day. */
  first: number
  last: number
}
export interface TransitPlan {
  stops: Stop[]
  lines: Line[]
}

export function service(id: number, name: string, mode: Mode, stops: number[]): Line {
  const presets = {
    bus: { headway: 480, dwell: 15, capacity: 70 },
    metro: { headway: 240, dwell: 30, capacity: 720 },
    rail: { headway: 720, dwell: 45, capacity: 440 },
  }
  return {
    id,
    name,
    mode,
    stops,
    enabled: true,
    first: 5 * 3600,
    last: 24 * 3600,
    ...presets[mode],
  }
}

export type Direction = 1 | -1
export interface Leg {
  line: number
  from: number
  to: number
  direction: Direction
  /** Time on foot before this boarding, including transfer time. */
  walk: number
}

export interface Journey {
  /** Additional weighted seconds for variation in running time. */
  reliability?: number
  legs: Leg[]
  egress: number
  parkingNode?: number
  pickup?: { stop: number; until: number; node: number; target: number }
  cost: number
}

export function loseRider(state: TransitState, rider: Rider) {
  state.totals.lost++
  if (rider.resident) (state.interruptedResidents ??= []).push(rider.resident)
  rider.finishTrial?.()
}

export interface Rider extends Journey {
  resident?: number
  market?: number
  marketLink?: number
  boundary?: import('../core/demand.ts').Trip['boundary']
  finishTrial?: (arrival?: number) => void
  parkedUntil?: number
  districtMode?: 'scheduledBus' | 'metro' | 'rail' | 'mixed'
  entry?: Driveway
  exit?: Driveway
  driven?: number[]
  footpath?: Point[]
  id: number
  source: number
  destination: number
  purpose: string
  fixture?: Fixture
  start: number
  leg: number
  ready: number
  wait: number
  drive: number
}

export interface ServiceRun {
  id: number
  line: number
  direction: Direction
  index: number
  status: 'boarding' | 'moving'
  signal?: 'approach' | 'release'
  since: number
  until: number
  /** Predicted arrival at departure, before any signal holds. */
  expectedArrival?: number
  /** Scheduled departure from the first station of this circuit. */
  slot?: number
  /** Stop departure times as planned when this run or circuit was dispatched. */
  timetable?: number[]
  /** After the last circuit only alighting is allowed. */
  retiring?: boolean
  alighted: number
  riders: Rider[]
}

export interface Counts {
  /** Variance in seconds squared, indexed by signed section number from one. */
  variance?: Record<number, number>
  boarded: number
  denied: number
  wait: number
  departures: number
  peak: number
  gaps: number
  short: number
  held: number
  gapSum: number
  gapSquares: number
}

export function counts(): Counts {
  return {
    boarded: 0,
    denied: 0,
    wait: 0,
    departures: 0,
    peak: 0,
    gaps: 0,
    short: 0,
    held: 0,
    gapSum: 0,
    gapSquares: 0,
  }
}

export interface TransitTotals {
  chosen: number
  transfers: number
  drive: number
  completed: number
  lost: number
  elapsed: number
  walkingTime: number
  platformTime: number
  drivingTime: number
  roadCompleted: number
  roadLost: number
  roadElapsed: number
}
type ServiceCounts = { boarded: number; waiting: number; denied: number }
export type Sample = ServiceCounts & {
  time: number
  /** Older saves have only the network total for this interval. */
  byMode?: Record<Mode, ServiceCounts>
}

export function serviceSample(time: number) {
  const empty = () => ({ boarded: 0, waiting: 0, denied: 0 })
  return { time, ...empty(), byMode: { bus: empty(), metro: empty(), rail: empty() } }
}

export interface TransitState {
  interruptedResidents?: number[]
  /** Recent running time errors by signed line ID and section index. */
  runningErrors?: Record<number, number[][]>
  markets?: Record<number, MarketReport[]>
  observations?: Survey[]
  boardings?: BoardingHistory
  activity: Record<number, LineActivity>
  survey?: Survey
  now: number
  next: number
  runs: ServiceRun[]
  departures: Record<number, number>
  lastCall: Record<number, number[]>
  queues: Record<number, Rider[]>
  driving: Record<number, Rider>
  parked: Record<number, number[]>
  walking: Rider[]
  counts: Record<number, Counts>
  totals: TransitTotals
  recent: Rider[]
  history: Sample[]
}

export function initialState(): TransitState {
  return {
    now: 0,
    next: 1,
    runs: [],
    departures: {},
    lastCall: {},
    queues: {},
    driving: {},
    parked: {},
    walking: [],
    counts: {},
    totals: {
      chosen: 0,
      transfers: 0,
      drive: 0,
      completed: 0,
      lost: 0,
      elapsed: 0,
      walkingTime: 0,
      platformTime: 0,
      drivingTime: 0,
      roadCompleted: 0,
      roadLost: 0,
      roadElapsed: 0,
    },
    recent: [],
    history: [],
    activity: {},
  }
}

export type Intent = {
  previousLines: Record<number, number>
  nextLines: Record<number, number>
  origins: Record<number, number>
  originExamples: Record<number, Rider>
  board: Record<number, number>
  destinations: Record<number, number>
  alight: Record<number, number>
  transfer: number
  examples: Record<number, Rider>
}
export type RunFrame = Omit<ServiceRun, 'riders' | 'timetable'> & { load: number; intent: Intent }
export type PassengerPhase =
  | 'driving'
  | 'pickup'
  | 'homebound'
  | 'parking'
  | 'access'
  | 'transfer'
  | 'waiting'
  | 'onboard'
  | 'egress'
  | 'arrived'
  | 'lost'
export interface PassengerView {
  id: number
  phase: PassengerPhase
  rider?: Rider
  run?: number
  ahead?: number
}
export interface TransitFrame {
  markets?: Record<number, MarketReport>
  activity: ReturnType<typeof activityFrame>
  survey?: Survey
  lineQueues?: Record<number, Record<number, number>>
  /** Passengers ready to board, indexed by signed line ID and stop ID. */
  directionQueues?: Record<number, Record<number, number>>
  time: number
  walkers: Float32Array
  walkerIds: Uint32Array
  watched?: PassengerView
  comparisons?: PassengerView[]
  runs: RunFrame[]
  totals: TransitTotals
  counts: Record<number, Counts>
  queues: Record<number, number>
  parking: Record<number, number>
  waiting: Record<number, number>
  approaching: Partial<Record<number, { onFoot: number; driving: number; transfer: number }>>
  platforms: Record<number, Intent>
  access: Record<number, Rider>
  samples: Rider[]
  history: Sample[]
  walking: number
  driving: number
  drivingHome: number
}
