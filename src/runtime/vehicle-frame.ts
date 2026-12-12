import { holds } from '../core/driving.ts'
import type { Car } from '../core/driving.ts'

// Transfer only fields that can change while the route stays the same.
// IDs and timestamps need the full precision of a JavaScript number.
const field = {
  id: 0,
  remaining: 1,
  position: 2,
  speed: 3,
  lane: 4,
  delay: 5,
  distance: 6,
  standstill: 7,
  lastCheck: 8,
  previousLane: 9,
  changedAt: 10,
  approach: 11,
  approachLane: 12,
  committed: 13,
  hold: 14,
  sectionLoss: 15,
  blockedBy: 16,
} as const
export const stride = Object.keys(field).length

export function writeVehicle(buffer: Float64Array, start: number, car: Car) {
  buffer[start + field.id] = car.id
  buffer[start + field.remaining] = car.path.length
  buffer[start + field.position] = car.x
  buffer[start + field.speed] = car.speed
  buffer[start + field.lane] = car.lane
  buffer[start + field.delay] = car.delay
  buffer[start + field.distance] = car.distance
  buffer[start + field.standstill] = car.standstill
  buffer[start + field.lastCheck] = car.lastCheck
  buffer[start + field.previousLane] = car.previousLane ?? -1
  buffer[start + field.changedAt] = car.lastLaneChange ?? -1
  buffer[start + field.approach] = car.approach ?? 0
  buffer[start + field.approachLane] = car.approachLane ?? 0
  buffer[start + field.committed] = car.committed ?? -1
  buffer[start + field.sectionLoss] = car.sectionLoss ?? -1
  buffer[start + field.blockedBy] = car.blockedBy ?? 0
  buffer[start + field.hold] = car.hold ? holds.indexOf(car.hold) : -1
}

export function updateVehicles(cars: Map<number, Car>, buffer: Float64Array) {
  for (let start = 0; start < buffer.length; start += stride) {
    const car = cars.get(buffer[start + field.id])!
    const remaining = buffer[start + field.remaining]
    if (remaining !== car.path.length) car.path.splice(0, car.path.length - remaining)
    car.x = buffer[start + field.position]
    car.speed = buffer[start + field.speed]
    car.lane = buffer[start + field.lane]
    car.delay = buffer[start + field.delay]
    car.distance = buffer[start + field.distance]
    car.standstill = buffer[start + field.standstill]
    car.lastCheck = buffer[start + field.lastCheck]
    const loss = buffer[start + field.sectionLoss]
    if (loss >= 0) car.sectionLoss = loss
    else if (car.sectionLoss !== undefined) delete car.sectionLoss
    const committed = buffer[start + field.committed]
    if (committed >= 0) car.committed = committed
    else if (car.committed !== undefined) delete car.committed
    if (buffer[start + field.approach]) {
      car.approach = buffer[start + field.approach]
      car.approachLane = buffer[start + field.approachLane]
    }
    if (buffer[start + field.previousLane] >= 0) {
      car.previousLane = buffer[start + field.previousLane]
      car.lastLaneChange = buffer[start + field.changedAt]
    }
    const blocker = buffer[start + field.blockedBy]
    if (blocker) car.blockedBy = blocker
    else if (car.blockedBy !== undefined) delete car.blockedBy
    const hold = buffer[start + field.hold]
    if (hold >= 0) car.hold = holds[hold]
  }
}
