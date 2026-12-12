import { drivewayId } from './frontage.ts'
import type { Trip } from './demand.ts'
import type { Car, Traffic } from './driving.ts'
import { size } from './vehicles.ts'

type Offer = { id: number; until: number }
export type EntryWait = {
  lane: number
  reason: 'front' | 'back' | 'both' | 'line' | 'closure'
  offer?: Offer
}

const waitBeforeOffer = 30
const offerSeconds = 20
const rearClearance = 3
const frontClearance = 4

export function obstructed(link: Traffic, lane: number, front: number, length = size()) {
  const { block } = link
  return block?.lane === lane && block.x >= front - length && block.x <= front + frontClearance
}

// Give the next driver room to stop without asking a car already alongside
// the driveway to back up. Only a slow queue can make this opening.
function courtesy(
  line: Car[],
  slot: number,
  front: number,
  length: number,
  time: number,
  previous?: Offer,
): Offer | undefined {
  const boundary = front - length - rearClearance
  while (slot < line.length && line[slot].x > boundary) slot++
  const car = line[slot]
  if (!car || car.committed !== undefined) return
  if (previous?.id === car.id && time < previous.until) return previous
  if (car.speed > 1.4 || car.x < size(car.vehicle) + 3 || boundary - car.x > 15) return
  if (car.gap < 1.2 || time - (car.lastCourtesy ?? -Infinity) < 60) return
  if (boundary - car.x < 1.5 * car.speed) return
  car.lastCourtesy = time
  return { id: car.id, until: time + offerSeconds }
}

export function insertionGap(queue: Car[], front: number, length: number) {
  let slot = queue.length
  while (slot && queue[slot - 1].x < front) slot--
  const leader = queue[slot - 1]
  const follower = queue[slot]
  const ahead = leader && leader.x - front < size(leader.vehicle) + frontClearance
  const behind = follower && front - follower.x < length + rearClearance + follower.speed * 1.5
  return { slot, ahead, behind }
}

// Requests retain the offer across saves. The lookup by yielding driver
// is needed only during movement between successive admission passes.
export class DrivewayGaps {
  private seen = new Set<string>()
  private active = new Set<Traffic>()

  begin() {
    this.seen.clear()
    for (const link of this.active) link.courtesy = undefined
    this.active.clear()
  }

  private attach(link: Traffic, trip: Trip, wait: EntryWait) {
    if (!wait.offer) return
    this.active.add(link)
    link.courtesy ??= new Map()
    link.courtesy.set(wait.offer.id, {
      lane: wait.lane,
      at: trip.entry!.x - size(trip.vehicle) - rearClearance,
    })
  }

  restore(traffic: Map<number, Traffic>, pending: Trip[]) {
    this.begin()
    for (const trip of pending) {
      if (trip.entryWait?.offer) this.attach(traffic.get(trip.entry!.edge)!, trip, trip.entryWait)
    }
  }

  slot(link: Traffic, lane: number, trip: Trip, front: number, time: number) {
    const previous = trip.entryWait
    if (previous) delete trip.entryWait
    if (front > 0) {
      const key = drivewayId(link.edge.id, front)
      if (this.seen.has(key)) {
        trip.entryWait = { lane, reason: 'line' }
        return
      }
      this.seen.add(key)
    }
    const length = size(trip.vehicle)
    if (obstructed(link, lane, front, length)) {
      if (front > 0) trip.entryWait = { lane, reason: 'closure' }
      return
    }
    const queue = link.lanes[lane]
    const { slot, ahead, behind } = insertionGap(queue, front, length)
    if (!ahead && !behind) return slot
    if (front > 0) {
      const wait: EntryWait = { lane, reason: ahead ? (behind ? 'both' : 'front') : 'back' }
      if (time - trip.start >= waitBeforeOffer) {
        const offer = courtesy(
          queue,
          slot,
          front,
          length,
          time,
          previous?.lane === lane ? previous.offer : undefined,
        )
        if (offer) {
          wait.offer = offer
          this.attach(link, trip, wait)
        }
      }
      trip.entryWait = wait
    }
  }
}
