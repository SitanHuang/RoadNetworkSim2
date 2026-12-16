import { modeTabs, services } from './filter.ts'
import type { Mode } from './model.ts'
import type { Game } from '../city/game.ts'
import type { Trip } from '../core/demand.ts'
import { esc, metric, num, row } from '../ui/html.ts'
import type { Period } from './activity.ts'
import { table } from './components.ts'
import { counts } from './model.ts'
import { duration } from './service-report.ts'
import { periodTiming } from './survey.ts'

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
  for (const car of sim.displaced) if (passenger(car)) roadActive++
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
const seconds = (value: number) => (value < 10 ? value.toFixed(1) : num(value)) + ' s'

function reliability(game: Game, windowSize: number, mode?: Mode) {
  const { network, state } = game.sim.transit
  if (!network.lines.size) return ''
  const lines = services(network, mode)
  const controls =
    '<h3>Service reliability · ' +
    duration(windowSize * 60) +
    ' · both directions</h3>' +
    modeTabs('service-mode', mode)
  if (!lines.length) return '<section>' + controls + '<p>No lines for this mode.</p></section>'
  const frame = game.sim.transit.frame()
  const timing = periodTiming(state, frame.time, windowSize)
  const period = lines.map(({ id, name }) => {
    const sample = frame.activity[id]?.[windowSize as Period]
    const observed = sample && (sample.seconds || sample.boarded || sample.denied)
    const t = timing[id]
    const gaps = t?.gaps
      ? `<span title="${num(t.short)} short gaps out of ${num(t.gaps)}">${((100 * t.short) / t.gaps).toFixed(1)}%</span>`
      : '—'
    return [
      esc(name),
      observed ? esc(duration(sample.seconds)) : '—',
      observed ? num(sample.boarded) : '—',
      observed ? num(sample.denied) : '—',
      observed ? minutes(sample.wait, sample.boarded) : '—',
      t?.calls ? num(t.calls) : '—',
      t?.calls ? seconds(t.error / t.calls) : '—',
      gaps,
    ]
  })
  const aboard = new Map<number, number>()
  for (const run of frame.runs) aboard.set(run.line, (aboard.get(run.line) ?? 0) + run.load)
  const lifetime = lines.map(({ id, name, capacity, mode }) => {
    const c = frame.counts[id] ?? counts()
    return [
      esc(name),
      num(frame.waiting[id] ?? 0),
      num(aboard.get(id) ?? 0),
      num(c.departures),
      num(c.peak) + ' / ' + num(capacity),
      mode === 'bus' ? num(c.held) + ' s' : '—',
    ]
  })
  return `<section>${controls}
    ${table(['Line', 'Recorded', 'Boardings', 'Denied', 'Mean wait', 'Timed calls', 'Mean error', 'Short gaps'], period)}
    <p>Boardings include transfers. Each missed boarding at a full vehicle counts as one denial. Mean wait covers those who boarded. Recorded is the observation time for boardings and denials.</p>
    <p>Timed calls count intermediate departures. Mean error is the average number of seconds early or late against the timetable at dispatch. Short gaps are less than half the scheduled interval at the same stop in the same direction. Gaps over four intervals are excluded.</p>
    </section>
    <section><h3>Line totals · since opening</h3>
    ${table(['Line', 'Waiting now', 'Aboard now', 'Departures', 'Peak / capacity', 'Holding'], lifetime)}
    <p>Waiting and aboard are current counts. Departures count starts at terminals or stop 1 on a loop. Peak is the largest load on one vehicle beside its current capacity. Holding is the total time buses were held to maintain spacing.</p>
    </section>`
}

function officeReturns(game: Game) {
  const { matched, unmatched, available } = game.sim.commutes.counts
  const claims = Object.values(matched).reduce((sum, count) => sum + count, 0)
  const requests = claims + unmatched
  if (!requests && !available) return ''
  const rate = requests ? ((100 * claims) / requests).toFixed(1) + '%' : '—'
  const held = game.policy.demandMinute !== undefined
  return `<section><h3>Office returns · since tracking began</h3>
    <div class="grid"><div>
      ${table(
        ['Mode to work', 'Matched returns'],
        [
          ['Private car', num(matched.car)],
          ['Taxi', num(matched.taxi)],
          ['Walk', num(matched.walk)],
          ['Transit with walk access', num(matched.transit)],
          ['Park and ride', num(matched.park)],
        ],
      )}
    </div><div>
      ${row('Requests to go home', num(requests))}
      ${row('Matched', num(claims))}
      ${row('Unmatched', num(unmatched))}
      ${row('Match rate', rate)}
      <p>${num(available)} ${available === 1 ? 'arrival remains' : 'arrivals remain'} available today. ${held ? 'Matching is paused while demand is held.' : ''}</p>
    </div></div>
    <p>Each return request can be matched to one earlier arrival from the same home zone at the same office zone today. The counts refer to requests, including trips that later failed. Unmatched travellers choose their mode independently.</p>
    </section>`
}

export function transitStats(game: Game, windowSize = 60, mode?: Mode) {
  const { network } = game.sim.transit
  const walk = game.sim.walk.totals
  const { totals: t } = game.sim.transit.frame()
  const all = journeySummary(game)
  const ride = t.elapsed - t.drivingTime - t.platformTime - t.walkingTime
  return `<section><h3>Passenger journeys · all time</h3>
    <div class="stats">${metric('Started', num(all.started))}${metric('Underway', num(all.active))}
    ${metric('Arrived', num(all.completed))}${metric('Unserved', num(all.lost))}
    ${metric('Mean trip', minutes(all.mean, all.completed ? 1 : 0))}
    ${metric('Transit share', all.transitShare.toFixed(1) + '%')}</div>
    <p>Transit share is the percentage of passenger journeys started with a transit leg in the plan. Park and ride counts once. Mean trip covers arrivals. Each direct car or taxi trip counts as one traveller. Freight, service vehicles and bus movements are excluded.</p>
    ${
      network.lines.size || t.chosen || walk.chosen
        ? `<div class="grid"><div>
      <h3>Journey starts</h3>
      ${row('Direct car or taxi', num(all.started - t.chosen - walk.chosen))}
      ${row('Entirely on foot', num(walk.chosen))}
      ${row('Transit with walk access', num(t.chosen - t.drive))}
      ${row('Park and ride', num(t.drive))}
      ${row('Transfers made', num(t.transfers))}
      ${row('Direct road time', minutes(t.roadElapsed, t.roadCompleted))}
    </div><div><h3>Completed transit journeys · mean time</h3>
      ${row('Driving to or from station', minutes(t.drivingTime, t.completed))}
      ${row('Walking and parking', minutes(t.walkingTime, t.completed))}
      ${row('Platform waits', minutes(t.platformTime, t.completed))}
      ${row('On board', minutes(ride, t.completed))}
      ${row('Door to door', minutes(t.elapsed, t.completed))}
    </div></div>`
        : ''
    }
    </section>${reliability(game, windowSize, mode)}${officeReturns(game)}`
}
