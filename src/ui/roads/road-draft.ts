import {
  applyRoadEdit,
  corridorFor,
  exceptions,
  namedRoads,
  roadChain,
  stretch,
} from '../../city/road-corridors.ts'
import { cost } from '../../city/growth.ts'
import type { Game } from '../../city/game.ts'
import type { City, PolicyRule, Road, RoadDefaults, VehicleKind } from '../../core/model.ts'
import type { View } from '../view.ts'

export type Scope = 'section' | 'stretch' | 'named' | 'chain' | 'saved'

export class RoadDraft {
  readonly city: City
  readonly anchor: Road
  readonly group
  readonly chain
  readonly named
  readonly members
  scope: Scope
  ids = new Set<number>()
  roads: Road[] = []
  from: number
  to: number
  endpoint: 'from' | 'to' = 'from'
  focus?: number
  manual = false
  keep = true
  save = false
  name: string
  patch: RoadDefaults = {}
  access: 'keep' | 'set' | 'all' = 'keep'
  rule: PolicyRule

  constructor(city: City, road: Road) {
    this.city = city
    this.anchor = road
    this.group = corridorFor(city, road.id)
    this.members = this.group
      ? city.roads.filter((r) => r.corridor === this.group!.id).map((r) => r.id)
      : []
    this.chain = roadChain(city, road)
    this.named = namedRoads(city, road)
    this.name = this.group?.name ?? road.name
    this.from = road.a
    this.to = road.b
    this.rule = this.policyFor(this.group ? 'saved' : 'section')
    const alignment = new Set(this.chain.ids)
    const continuous = this.named.length > 1 && this.named.every((id) => alignment.has(id))
    this.scope = this.group ? 'saved' : continuous ? 'named' : 'chain'
    this.choose(this.scope)
  }

  get loop() {
    return this.chain.nodes[0] === this.chain.nodes.at(-1)
  }
  get editing() {
    return this.scope === 'saved' ? this.group : undefined
  }
  get saving() {
    return !!this.editing || this.save
  }
  get canSave() {
    return !this.roads.some((r) => r.corridor && r.corridor !== this.editing?.id)
  }

  private policyFor(scope: Scope) {
    const policy = scope === 'saved' ? this.group?.defaults.policy : this.anchor.policy
    return structuredClone(policy ?? { exclude: [], from: 0, to: 0 })
  }

  choose(scope: Scope) {
    if (scope !== this.scope) {
      this.save = false
      this.access = 'keep'
      this.rule = this.policyFor(scope)
    }
    this.scope = scope
    this.manual = false
    const options = {
      section: [this.anchor.id],
      named: this.named,
      chain: this.chain.ids,
      stretch: stretch(this.chain, this.from, this.to),
      saved: this.members,
    }
    this.ids = new Set(options[scope])
    this.refresh()
  }

  private refresh() {
    this.focus = undefined
    this.roads = this.city.roads.filter((r) => this.ids.has(r.id))
  }

  pick(id: number, whole: boolean) {
    const road = this.city.roads.find((r) => r.id === id)!
    if (road.roundabout) throw new Error('Roundabout links cannot be included in a corridor.')
    const add = whole ? roadChain(this.city, road).ids : [id]
    if (!whole && this.ids.has(id)) this.ids.delete(id)
    else {
      if (this.saving) {
        const adding = new Set(add)
        const linked = this.city.roads.find(
          (r) => adding.has(r.id) && r.corridor && r.corridor !== this.editing?.id,
        )
        if (linked)
          throw new Error(
            'A section already belongs to ' +
              corridorFor(this.city, linked.id)!.name +
              '. Remove it there first.',
          )
      }
      for (const i of add) this.ids.add(i)
    }
    this.manual = true
    this.refresh()
  }

  setEnd(key: 'from' | 'to', node: number) {
    this[key] = node
    this.endpoint = key === 'from' ? 'to' : 'from'
    this.choose('stretch')
  }

  fit(v: View) {
    const roads = this.scope === 'stretch' && !this.manual ? this.chain.ids : this.ids
    const byId = new Map(this.city.roads.map((r) => [r.id, r]))
    const points = Array.from(roads, (id) => byId.get(id)!.points).flat()
    if (points.length) v.fitPoints(points)
    this.focus = undefined
  }

  update(key: string, target: HTMLInputElement) {
    if (key === 'scope') this.choose(target.value as Scope)
    else if (key === 'from' || key === 'to') this.setEnd(key, Number(target.value.slice(1)))
    else if (key === 'pedestrians') {
      if (target.value === 'keep') delete this.patch.pedestrians
      else this.patch.pedestrians = target.value as RoadDefaults['pedestrians']
    } else if (key === 'access') this.access = target.value as RoadDraft['access']
    else if (key === 'keep' || key === 'save') this[key] = target.checked
    else if (key === 'name') this.name = target.value
    else if (key === 'speed' || key === 'lanes') {
      if (!target.value) delete this.patch[key]
      else this.patch[key] = target.valueAsNumber
    } else if (key === 'start' || key === 'end')
      this.rule[key === 'start' ? 'from' : 'to'] = target.valueAsNumber
    else if (key.startsWith('allow/')) {
      const type = key.slice(6) as VehicleKind
      this.rule.exclude = this.rule.exclude.filter((v) => v !== type)
      if (!target.checked) this.rule.exclude.push(type)
    }
  }

  private protectedFields(road: Road) {
    return this.keep && this.editing && road.corridor === this.editing.id
      ? exceptions(road, this.editing)
      : []
  }

  get charge() {
    const lanes = this.patch.lanes
    if (!lanes) return 0
    return Math.max(
      0,
      this.roads.reduce(
        (sum, r) =>
          this.protectedFields(r).includes('lanes') ? sum : sum + cost({ ...r, lanes }) - cost(r),
        0,
      ),
    )
  }

  apply(game: Game) {
    const patch = { ...this.patch }
    if (this.access === 'all') patch.policy = null
    if (this.access === 'set') {
      if (!this.rule.exclude.length)
        throw new Error('Uncheck at least one vehicle class, or choose Allow all.')
      patch.policy = this.rule
    }
    const save = this.saving
      ? { id: this.editing?.id, name: this.name, keep: this.keep }
      : undefined
    if (!Object.keys(patch).length && !save)
      throw new Error('Set a limit, change access or save the selection.')
    game.edit((city) => applyRoadEdit(city, this.ids, patch, save))
  }
}
