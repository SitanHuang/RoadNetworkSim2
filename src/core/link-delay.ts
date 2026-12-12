import type { Car, Traffic } from './driving.ts'
import { redDuration } from './routes.ts'

export function observeExit(link: Traffic, car: Car) {
  link.exits++
  const fromDriveway = car.entry && car.approach === undefined
  const toDriveway = car.exit && car.path.length === 1
  if (!fromDriveway && !toDriveway) {
    link.departures = (link.departures ?? 0) + 1
    link.loss = (link.loss ?? 0) + (car.sectionLoss ?? 0)
  }
  car.sectionLoss = 0
}

// A car can wait through a full red phase at an uncongested signal.
// Only the part beyond that phase suggests an additional queue delay.
function pendingLoss(link: Traffic, longest: number) {
  const { edge } = link
  if (edge.control !== 'signal' || link.block) return longest
  return Math.min(edge.controlWait, longest) + Math.max(0, longest - redDuration(edge))
}

export function measureTraffic(link: Traffic, updateDelay: boolean) {
  let count = 0,
    speed = 0,
    queue = 0,
    longest = 0
  for (const lane of link.lanes) {
    for (const car of lane) {
      count++
      speed += car.speed
      if (car.speed < 1.4) queue++
      if (car.approach !== undefined || !car.entry || car.speed < 1.4)
        longest = Math.max(longest, car.sectionLoss ?? car.standstill)
    }
  }
  link.count = count
  link.queue = queue
  link.speed = count ? speed / count : link.edge.limit
  if (!updateDelay) return
  const observed = link.departures ? (link.loss ?? 0) / link.departures : pendingLoss(link, longest)
  const clearance = (2 * queue) / link.lanes.length
  const estimate = Math.min(300, Math.max(observed, clearance))
  link.edge.delay = 0.65 * link.edge.delay + 0.35 * estimate
  link.departures = 0
  link.loss = 0
}
