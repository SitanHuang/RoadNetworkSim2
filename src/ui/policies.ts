import type { PolicyRule, Road, VehicleKind, Zone } from '../core/model.ts'
import { names } from '../core/vehicles.ts'
import { input, row } from './html.ts'

export function policyPanel(item: Road | Zone) {
  const rule = item.policy
  const fields = Object.entries(names)
    .map(([kind, title]) =>
      input('allow/' + kind, title, !rule?.exclude.includes(kind as VehicleKind)),
    )
    .join('')
  return `<section><h3>Vehicle access</h3>${fields}
    ${
      rule?.exclude.length
        ? input('allow/from', 'Restrict from (h)', rule.from, 'min="0" max="23"') +
          input('allow/to', 'Until (h)', rule.to, 'min="0" max="23"') +
          '<p>Equal hours apply all day. A window can cross midnight.</p>'
        : ''
    }
    <p>${'polygon' in item ? 'Applies to surface roads within the boundary and assigned frontage.' : 'Uncheck a vehicle class to prevent entry from either direction.'}</p>
  </section>`
}

export function editPolicy(item: Road | Zone, key: string, value: string | number | boolean) {
  const rule: PolicyRule = (item.policy ??= { exclude: [], from: 0, to: 0 })
  if (key === 'from' || key === 'to') rule[key] = Number(value)
  else if (value) rule.exclude = rule.exclude.filter((v) => v !== key)
  else rule.exclude.push(key as VehicleKind)
  if (!rule.exclude.length) delete item.policy
}
