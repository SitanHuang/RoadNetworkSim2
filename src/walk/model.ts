import type { Fixture } from '../events/visits.ts'
import type { Point } from '../core/model.ts'

export interface Footpath {
  id: number
  name: string
  points: Point[]
  bridge: boolean
}

export interface WalkPlan {
  enabled: boolean
  paths: Footpath[]
  share?: number
}

export interface WalkRoute {
  points: Point[]
  metres: number
  seconds: number
}

export interface Walker extends WalkRoute {
  resident?: number
  finishTrial?: (arrival: number) => void
  id: number
  source: number
  destination: number
  start: number
  purpose: string
  fixture?: Fixture
}

export interface WalkTotals {
  chosen: number
  completed: number
  distance: number
  elapsed: number
}

export interface WalkState {
  next: number
  time: number
  walkers: Walker[]
  totals: WalkTotals
}

export interface WalkFrame {
  time: number
  ids: Uint32Array
  added: Walker[]
  positions: Float32Array
  totals: WalkTotals
}
