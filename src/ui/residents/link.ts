import type { Game } from '../../city/game.ts'
import type { Leg } from '../../residents/book.ts'
import { btn, esc, row } from '../html.ts'
export function agentType(leg: Leg) {
  return leg.mode === 'walk' ? 'walker' : leg.lines ? 'passenger' : 'car'
}
export function residentLink(game: Game, type: 'car' | 'walker' | 'passenger', agent: number) {
  for (const p of game.sim.residents.people.values()) {
    const leg = p.active ?? p.history.at(-1)
    if (leg?.agent === agent && agentType(leg) === type)
      return row('Resident', btn('residents/open/' + p.id, esc(p.name), 'ref'))
  }
  return ''
}
