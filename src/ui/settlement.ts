import type { Game } from '../city/game.ts'
import type { Control } from '../settlement/plan.ts'
import { btn, clock, esc, row, select } from './html.ts'

const plans: Record<Control, string> = {
  manual: 'Manual',
  guided: 'Guided by districts',
  organic: 'Autonomous',
}
export function streetPolicy(game: Game) {
  const plan = game.policy.settlement ?? 'manual'
  const note = {
    manual: 'Only you can draw streets. Turn off Develop new roads to place every zone by hand.',
    guided:
      'Draw districts with A. New streets and their lots stay inside them. Set a district to Hold to protect it.',
    organic:
      'New blocks grow at the edge of town and around rail stations. Use Hold in a district to preserve open land.',
  }
  return (
    select('settlement', 'Street growth', plan, plans) +
    '<p>' +
    note[plan] +
    ' ' +
    btn('help/settlement', 'Street growth guide', 'ref') +
    '</p>'
  )
}

export function expansionPanel(game: Game) {
  const plan = game.policy.settlement ?? 'manual'
  if (plan === 'manual') return ''
  const { recent, remaining, message } = game.settlement
  const status =
    game.policy.mode === 'fixed' || !game.policy.pace
      ? 'Paused'
      : plan === 'guided' && !game.city.districts?.some((d) => d.development !== 'hold')
        ? 'Draw a district with A.'
        : (message ??
          'Next review in ' +
            Math.max(1, Math.ceil(remaining / 300 / game.policy.pace)) * 5 +
            ' min')
  const links = recent
    .flatMap((entry) => {
      const road = game.city.roads.find((r) => r.id === entry.road)
      if (!road) return []
      return [
        row(
          btn(
            'focus/' + entry.road,
            esc(road.name || 'Street ' + road.id),
            'ref',
            'Locate new street near ' + entry.anchor,
          ),
          clock(entry.time) + ' · ' + entry.blocks + ' zones',
        ),
      ]
    })
    .slice(0, 3)
  return `<section><h3>Street growth · ${plans[plan]}</h3><p>${status}</p>${links.join('')}</section>`
}
