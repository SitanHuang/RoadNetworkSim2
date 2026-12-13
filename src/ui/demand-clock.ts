import { day, weekday } from '../events/calendar.ts'
import type { Game } from '../city/game.ts'
import { btn, clock, el, head } from './html.ts'

export function displayClock(game: Game) {
  const { time, tick } = game.sim
  const held = game.policy.demandMinute
  el('day').textContent = 'Day ' + (1 + Math.floor(time / day))
  el('weekday').textContent = weekday(time)
  el('clock').textContent = clock(time)
  el('clock').dataset.tick = String(tick)
  el('held').hidden = held === undefined
  el('held').textContent = held === undefined ? '' : 'Demand ' + clock(held * 60)
}

export function demandClock(game: Game) {
  const held = game.policy.demandMinute
  const now = clock(game.sim.time)
  const preset = (key: string, label: string, active = false) =>
    btn('demand/' + key, label, active ? 'on' : '')
  return (
    head('Demand time', 'close') +
    `<section>
  <p>Hold routine trips and external traffic at a time of day. The clock keeps running, so traffic can build up and clear. Existing trips keep their destinations.</p>
  <div class="buttons">${preset('live', 'Follow clock', held === undefined)}${preset('now', 'Hold current time')}</div>
  <div class="buttons">${preset('08:00', 'Morning · 08:00', held === 480)}${preset('12:00', 'Noon · 12:00', held === 720)}${preset('17:30', 'Evening · 17:30', held === 1050)}</div>
  <label class="row"><span>Custom time</span><input type="time" required id="demand-at" value="${held === undefined ? now : clock(held * 60)}"></label>
  <div class="buttons">${btn('demand/custom', 'Hold custom time', 'solid')}</div>
  </section><section>
  <p>Transit schedules, events and timed restrictions still follow the city clock. For a stable population, choose <b>City → Development → Hold occupancy</b>.</p></section>`
  )
}
