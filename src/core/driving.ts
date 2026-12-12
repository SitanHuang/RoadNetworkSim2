import { turn } from './routes.ts'
import type { Edge } from './routes.ts'
import type { Trip } from './demand.ts'

export interface Car extends Trip {
  id: number
  path: number[]
  lane: number
  x: number
  speed: number
  standstill: number
  distance: number
  delay: number
  profile: number
  gap: number
  power: number
  factor: number
  changed: number
  lastCheck: number
}
export interface Traffic {
  edge: Edge
  lanes: Car[][]
  exits: number
  flow: number
  speed: number
  queue: number
  count: number
}

export function acceleration(speed: number, desired: number, gap: number, leader: number,
                             headway: number, power: number) {
  const dynamic = speed*headway + speed*(speed-leader)/(2*Math.sqrt(power*2))
  const safe = 2 + Math.max(0,dynamic)
  return power*(1-(speed/desired)**4-(safe/Math.max(.1,gap))**2)
}

export function advance(car: Car, dt: number, limit: number, gap: number, leader: number) {
  const a = acceleration(car.speed,limit*car.factor,gap,leader,car.gap,car.power)
  const t = a < 0 ? Math.min(dt,-car.speed/a) : dt
  const travel = Math.max(0,Math.min(gap,car.speed*t + a*t*t/2))
  car.x += travel
  car.distance += travel
  car.speed = travel >= gap ? 0 : Math.max(0,car.speed+a*t)
  car.delay += Math.max(0,dt-travel/limit)
  car.standstill = car.speed < .4 ? car.standstill+dt : 0
}

export function chooseLane(traffic: Traffic, exit?: Edge) {
  const lanes = traffic.lanes
  if (lanes.length === 1) return 0
  if (exit) {
    const movement = turn(traffic.edge,exit)
    if (movement === 'left') return 0
    if (movement === 'right') return lanes.length-1
  }
  let best = 0
  for (let i=1; i<lanes.length; i++) {
    if ((lanes[i].at(-1)?.x ?? Infinity) > (lanes[best].at(-1)?.x ?? Infinity)) best = i
  }
  return best
}
