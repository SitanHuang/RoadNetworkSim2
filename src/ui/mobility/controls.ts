import type { Game } from '../../city/game.ts'
import type { Zone } from '../../core/model.ts'
import { settings } from '../../mobility/model.ts'
import { esc, input } from '../html.ts'

function field(
  key: string,
  label: string,
  value: number,
  max: number,
  tip: string,
  min = 0,
  step = 1,
) {
  return input(
    'mobility/' + key,
    label,
    value,
    `min="${min}" max="${max}" step="${step}" required title="${esc(tip)}"`,
  )
}

export function mobilitySettings(game: Game) {
  const city = game.city
  const active = !!city.mobility
  const toggle = input(
    'mobility/enabled',
    'Car access and parking',
    active,
    'title="Apply car access, parking limits, fees and reliability to new trips. Turning this off resets the city defaults."',
  )
  if (!active)
    return `<section><h2>Mobility</h2>${toggle}<p>Enable these settings to model limited car access and destination parking. District overrides are retained while disabled.</p></section>`
  const m = settings(city)
  return `<section>
    <h2>Mobility</h2>${toggle}
    ${field('availability', 'Car available (%)', m.availability, 100, 'Chance of having a car for a new local journey. Override in residential districts.')}
    ${field('taxiAccess', 'Taxi available (%)', m.taxiAccess, 100, 'Chance of considering a taxi.')}
    ${field('taxiMinutes', 'Taxi penalty (min)', m.taxiMinutes, 60, 'Equivalent minutes for pickup and the extra cost of a taxi.')}
    ${field('parkingRate', 'Spaces per 100 in use', m.parkingRate, 100, 'Destination parking supply per 100 occupied units, unless the district has a fixed limit.')}
    ${field('parkingFee', 'Parking fee per visit', m.parkingFee, 100, 'Fee per visit in the same currency as value of time.', 0, 0.1)}
    ${field('valueOfTime', 'Value of time per hour', m.valueOfTime, 10000, 'Value of an hour of travel. A fee of 5 at 20 per hour adds 15 minutes to the cost of driving.', 1, 0.1)}
    ${field('reliability', 'Reliability weight', m.reliability, 3, 'Weight of service variability in transit cost. Zero removes this penalty.', 0, 0.1)}
    <p>To change the local supply of parking or access to a car, select a district. Compare new travel decisions on the <b>Mobility</b> map.</p>
  </section>`
}

export function districtControls(game: Game, zone: Zone) {
  if (!game.city.mobility) return ''
  const m = settings(game.city)
  const field = (
    key: 'carAvailability' | 'parkingSpaces' | 'parkingFee',
    label: string,
    inherit: number,
    max: number,
    title: string,
  ) => {
    const value = zone[key] ?? ''
    return `<label class="row"><span>${label}</span><input data-field="${key}" type="number" value="${value}" placeholder="${inherit}" min="0" max="${max}" step="${key === 'parkingFee' ? 0.1 : 1}" title="${esc(title)} Clear to use the city setting."></label>`
  }
  const controls =
    zone.use === 'housing'
      ? field(
          'carAvailability',
          'Car available (%)',
          m.availability,
          100,
          'Chance that a resident has a car for a local journey.',
        )
      : field(
          'parkingSpaces',
          'Parking spaces',
          game.sim.mobility.spaces(game.city, { ...zone, parkingSpaces: undefined }),
          1000000,
          'Set a fixed number of spaces or enter zero to prohibit parking.',
        ) +
        field(
          'parkingFee',
          'Fee per visit',
          m.parkingFee,
          100,
          'Converted to minutes using the city value of time.',
        )
  const note =
    zone.use === 'housing'
      ? 'Leave blank to use the city rate or enter 0 for households without a car.'
      : 'Leave blank to use city settings. Set spaces to 0 to prohibit parking or the fee to 0 for free parking.'
  return `<section><h3>Mobility</h3>${controls}<p>${note}</p></section>`
}
