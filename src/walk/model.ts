import type { Point } from '../core/model.ts'

export interface Footpath {
  id:number
  name:string
  points:Point[]
  bridge:boolean
}

export interface WalkPlan {
  enabled:boolean
  paths:Footpath[]
  share?:number
}

export interface WalkRoute {
  points:Point[]
  metres:number
  seconds:number
}

export interface Walker extends WalkRoute {
  source:number
  destination:number
  start:number
  purpose:string
}

export interface WalkTotals {
  chosen:number
  completed:number
  distance:number
  elapsed:number
}

export interface WalkState {
  time:number
  walkers:Walker[]
  totals:WalkTotals
}

export interface WalkFrame {
  positions:Float32Array
  totals:WalkTotals
}
