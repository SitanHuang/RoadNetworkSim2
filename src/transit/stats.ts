import type { Game } from '../city/game.ts'
import type { Trip } from '../core/demand.ts'
import { esc, metric, num, row } from '../ui/html.ts'
import { counts } from './model.ts'

function passenger(trip: Trip) {
  return (
    !trip.parkRide &&
    !trip.busRun &&
    !trip.trial &&
    (trip.vehicle === 'car' || trip.vehicle === 'taxi')
  )
}

export function journeySummary(game: Game) {
  const { sim } = game
  const { totals: t } = sim.transit.frame()
  const walk = sim.walk.totals
  let roadActive = 0
  for (const car of sim.cars.values()) if (passenger(car)) roadActive++
  for (const trip of sim.pending) if (passenger(trip)) roadActive++
  const completed = t.completed + t.roadCompleted + walk.completed
  const active = t.chosen - t.completed - t.lost + roadActive + walk.chosen - walk.completed
  const lost = t.lost + t.roadLost
  const started = completed + active + lost
  return {
    started,
    completed,
    active,
    lost,
    roadActive,
    transitShare: started ? (100 * t.chosen) / started : 0,
    mean: completed ? (t.elapsed + t.roadElapsed + walk.elapsed) / completed : 0,
  }
}

const minutes = (seconds: number, n: number) => (n ? (seconds / 60 / n).toFixed(1) + ' min' : '—')

export function transitStats(game: Game) {
  const { network } = game.sim.transit
  const walk = game.sim.walk.totals
  const { counts: services, totals: t, waiting } = game.sim.transit.frame()
  const all = journeySummary(game)
  const ride = t.elapsed - t.drivingTime - t.platformTime - t.walkingTime
  const lines = [...network.lines.values()]
    .map((line) => {
      const c = services[line.id] ?? counts()
      return `<tr><td>${esc(line.name)}</td><td>${num(c.boarded)}</td><td>${num(waiting[line.id] ?? 0)}</td>
      <td>${minutes(c.wait, c.boarded)}</td><td>${num(c.denied)}</td><td>${num(c.peak)} / ${num(line.capacity)}</td>
      <td>${c.gaps ? ((100 * c.short) / c.gaps).toFixed(1) + '%' : '—'}</td><td>${num(c.held)} s</td></tr>`
    })
    .join('')
  return `<section><h3>Passenger journeys · all time</h3>
    <div class="stats">${metric('Started', num(all.started))}${metric('Underway', num(all.active))}
    ${metric('Arrived', num(all.completed))}${metric('Unserved', num(all.lost))}
    ${metric('Mean trip', minutes(all.mean, all.completed ? 1 : 0))}
    ${metric('Transit share', all.transitShare.toFixed(1) + '%')}</div>
    <p>One traveller per direct car or taxi trip. Each transit journey is counted once across transfers and car access. Freight, services and bus movements are excluded.</p>
    ${
      lines || t.chosen || walk.chosen
        ? `<div class="grid"><div>
      <h3>Journey starts</h3>
      ${row('Direct car or taxi', num(all.started - t.chosen - walk.chosen))}
      ${row('Entirely on foot', num(walk.chosen))}
      ${row('Walk to transit', num(t.chosen - t.drive))}
      ${row('Park and ride', num(t.drive))}
      ${row('Transfers made', num(t.transfers))}
      ${row('Direct road time', minutes(t.roadElapsed, t.roadCompleted))}
    </div><div><h3>Completed transit journeys · mean time</h3>
      ${row('Driving to station', minutes(t.drivingTime, t.completed))}
      ${row('Walking and parking', minutes(t.walkingTime, t.completed))}
      ${row('Platform waits', minutes(t.platformTime, t.completed))}
      ${row('On board', minutes(ride, t.completed))}
      ${row('Door to door', minutes(t.elapsed, t.completed))}
    </div></div>`
        : ''
    }
    ${
      lines
        ? `<h3 style="margin-top:12px">Service reliability · both directions since opening</h3>
    <table><thead><tr><th>Line</th><th>Boardings</th><th>Waiting now</th><th>Mean wait</th><th>Denied</th><th>Peak / capacity</th><th>Short gaps</th><th>Holding</th></tr></thead>
      <tbody>${lines}</tbody></table>
    <p>Boardings include transfers. Waiting now counts people on platforms. Mean wait covers those who boarded. Each missed boarding at a full vehicle counts as one denial. Peak is the largest number on board one vehicle, beside its current capacity.</p>
    <p>Short gaps are the share of departures less than half a scheduled headway apart at the same intermediate stop in the same direction. Gaps over four headways are excluded. Holding is the total time buses were held to maintain spacing.</p>`
        : ''
    }
    </section>`
}
