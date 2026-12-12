import type { Car } from '../core/driving.ts'
import type { Road } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'

interface Index {
  tick: number
  rows: Map<number, Car[]>
}

// The display receives positions from the worker without its lane arrays.
// Both painting and picking can query the same tick many times during a pan.
export class VehicleLookup {
  private indices = new WeakMap<Simulation['graph'], Index>();

  *on(sim: Simulation, roads: Set<Road>) {
    let index = this.indices.get(sim.graph)
    if (!index) {
      index = { tick: -1, rows: new Map() }
      this.indices.set(sim.graph, index)
    }
    const { rows } = index
    if (index.tick !== sim.tick) {
      for (const row of rows.values()) row.length = 0
      for (const car of sim.cars.values()) {
        const road = Math.abs(car.path[0])
        let row = rows.get(road)
        if (!row) rows.set(road, (row = []))
        row.push(car)
      }
      index.tick = sim.tick
    }
    for (const road of roads) {
      const row = rows.get(road.id)
      if (row) yield* row
    }
  }
}
