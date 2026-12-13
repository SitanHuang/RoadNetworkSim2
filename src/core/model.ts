import type { Market } from '../region/model.ts'
import type { District } from '../districts/model.ts'
import type { Density } from '../city/density.ts'
import type { Generated, Naming } from '../city/names.ts'
import type { CalendarPlan } from '../events/calendar.ts'
import type { WalkPlan } from '../walk/model.ts'
import type { TransitPlan } from '../transit/model.ts'
import type { TerrainData } from '../terrain/model.ts'
export type VehicleKind = 'car' | 'truck' | 'bus' | 'service' | 'taxi'
export interface PolicyRule {
  exclude: VehicleKind[]
  from: number
  to: number
}
export type Point = { x: number; y: number }
export type Control = 'auto' | 'priority' | 'stop' | 'signal' | 'free'
export interface Junction extends Point {
  id: number
  name?: string
  rules?: Record<number, 'stop' | 'yield' | 'priority'>
  control: Control
  /** Incoming roads where right turns require green. */
  noRightOnRed?: number[]
  /** Two-way roads where drivers may turn back at this junction. */
  uTurns?: number[]
  advanceGreen?: { road: number; seconds: number }
  actuated?: { main: number; cross: number }
  cycle: number
  split: number
  offset: number
  priority?: number
  localOnly?: boolean
  gateway?: {
    automatic?: boolean
    name: string
    inbound: number
    outbound: number
    through: number
  }
  /** Incoming road ID, then outgoing road ID, then receiving masks by approach lane. */
  connectors?: Record<number, Record<number, number[]>>
  banned: [number, number][]
}
export const classes = {
  street: { title: 'Street', speed: 40, lanes: 1, oneWay: false },
  avenue: { title: 'Avenue', speed: 60, lanes: 2, oneWay: false },
  highway: { title: 'Expressway', speed: 100, lanes: 3, oneWay: false },
  ramp: { title: 'Ramp', speed: 50, lanes: 1, oneWay: true },
}
export type Kind = keyof typeof classes
export type PedestrianAccess = 'auto' | 'allow' | 'block'
export interface RoadDefaults {
  pedestrians?: PedestrianAccess
  speed?: number
  lanes?: number
  policy?: PolicyRule | null
}

export interface RoadCorridor {
  id: number
  name: string
  defaults: RoadDefaults
}

export interface Road {
  pedestrians?: PedestrianAccess
  corridor?: number
  generated?: Generated
  policy?: PolicyRule
  id: number
  name: string
  a: number
  b: number
  points: Point[]
  kind: Kind
  lanes: number
  oneWay: boolean
  speed: number
  bridge: boolean
  tunnel?: boolean
  closed: boolean
  roundabout?: number
}
export function hasSidewalks(road: Pick<Road, 'kind' | 'speed' | 'pedestrians' | 'tunnel'>) {
  if (road.tunnel) return false
  if (road.pedestrians && road.pedestrians !== 'auto') return road.pedestrians === 'allow'
  return road.kind !== 'highway' && road.kind !== 'ramp' && road.speed <= 80
}

export function roadLevel(road: Pick<Road, 'bridge' | 'tunnel'>) {
  return road.tunnel ? -1 : road.bridge ? 1 : 0
}

export const uses = {
  housing: 'Residential',
  office: 'Office',
  retail: 'Commercial',
  industry: 'Industrial',
  school: 'School',
  stadium: 'Stadium',
  airport: 'Airport',
  leisure: 'Attraction',
  hospital: 'Hospital',
}
export type Use = keyof typeof uses
export interface Zone {
  building?: import('../city/buildings.ts').Building
  hub?: 'dock' | 'rail'
  enterprise?: import('../economy/enterprise.ts').Enterprise
  density?: Density
  /** Development seconds with both occupancy and demand below 10%. */
  vacancyTime?: number
  abandoned?: boolean
  carAvailability?: number
  parkingSpaces?: number
  parkingFee?: number
  generated?: Generated
  policy?: PolicyRule
  id: number
  name: string
  use: Use
  polygon: Point[]
  capacity: number
  occupied: number
  capacityLocked?: boolean
  /** Development seconds accumulated towards the next expansion. */
  construction?: number
  /** Floor space relative to the original building footprints. */
  floorRatio?: number
  /** Generalised cost of parking at this destination, in equivalent seconds of driving. */
  parkingSeconds?: number
  frontage?: number
  /** Original district for matching entrances across a frontage split. */
  splitFrom?: number
  automatic?: boolean
}
export interface City {
  districts?: District[]
  mobility?: import('../mobility/model.ts').MobilitySettings
  markets?: Market[]
  name: string
  next: number
  nodes: Junction[]
  roads: Road[]
  corridors?: RoadCorridor[]
  zones: Zone[]
  naming?: Naming
  boundary?: number
  calendar?: CalendarPlan
  walk?: WalkPlan
  transit?: TransitPlan
  terrain?: TerrainData
  regional?: { pairs: number[]; hourly: number }
}
export function emptyCity(name = 'New town'): City {
  return { name, next: 1, nodes: [], roads: [], zones: [] }
}
