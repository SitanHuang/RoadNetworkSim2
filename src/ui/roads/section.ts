import { cost } from '../../city/growth.ts'
import type { Game } from '../../city/game.ts'
import { at, length, project } from '../../core/geometry.ts'
import type { Point, Road } from '../../core/model.ts'
import { minimumRoadLength as min, slice, splitRoad } from '../../core/network.ts'
import { btn, el, esc, head, input, num, row, tabs } from '../html.ts'
import { accent, dot, stroke, type Context } from '../map/drawing.ts'
import { pavement } from '../roadways.ts'
import { width } from '../scale.ts'
import type { View } from '../view.ts'

export function sectionTool(road: Road) {
  if (road.roundabout) return ''
  if (length(road.points) < 2 * min)
    return '<p>A split needs at least ' + min + ' m on each side.</p>'
  return btn(
    'section/open',
    'Split section…',
    'wide',
    'Choose a length from either end and set the lanes on that part',
  )
}

export class SectionDraft {
  road: Road
  total: number
  from: 'a' | 'b' = 'b'
  metres: number
  lanes: number
  private points: Point[]
  private span: number

  constructor(game: Game, road: Road) {
    this.points = pavement(game.sim.graph, road)
    this.span = length(this.points)
    this.road = road
    this.total = length(road.points)
    this.metres = Math.floor(this.total / 2)
    this.lanes = road.lanes
  }

  // The taper of a highway ramp can differ from its surveyed centreline.
  // Use the same distance fraction on the pavement as the vehicle renderer.
  get position() {
    return ((this.from === 'a' ? this.metres : this.total - this.metres) * this.span) / this.total
  }

  private get max() {
    return Math.floor(this.total - min)
  }

  frame(v: View) {
    const xs = this.points.map((p) => p.x),
      ys = this.points.map((p) => p.y)
    const left = Math.min(...xs),
      top = Math.min(...ys)
    const w = Math.max(...xs) - left,
      h = Math.max(...ys) - top
    v.center({ x: left + w / 2, y: top + h / 2 })
    v.zoom = Math.min(6, (v.width * 0.68) / w, (v.height * 0.68) / h)
  }

  pick(p: Point, v: View) {
    const hit = project(this.points, p)
    if (hit.distance * v.zoom > 12 + width(this.road, v.zoom, v.lanesVisible) / 2) return false
    const d = ((this.from === 'a' ? hit.along : this.span - hit.along) * this.total) / this.span
    this.metres = Math.max(min, Math.min(this.max, Math.round(d)))
    return true
  }

  private summary(game: Game) {
    const r = this.road
    const extra = ((cost({ ...r, lanes: this.lanes }) - cost(r)) * this.metres) / this.total
    const charge = game.policy.mode === 'budget' ? row('Construction', num(Math.max(0, extra))) : ''
    const warn =
      (r.kind === 'street' || r.kind === 'avenue') &&
      !r.bridge &&
      Math.min(this.metres, this.total - this.metres) < 32
    return (
      row(
        'Other section',
        (this.total - this.metres).toFixed(1) + ' m · ' + r.lanes + ' per direction',
      ) +
      charge +
      (warn
        ? '<p>Sections under 32 m have no driveways. Check access for nearby districts.</p>'
        : '')
    )
  }

  panel(game: Game) {
    const r = this.road
    return (
      head('Split section', 'section/cancel') +
      `<section><h3>${esc(r.name || 'Road ' + r.id)}</h3>
       ${row('Current section', this.total.toFixed(1) + ' m · ' + r.lanes + ' per direction')}
       <p>Choose the end to edit. Click along the road to move the cut or enter a length.</p>
       ${tabs('section', { a: 'A · ' + r.a, b: 'B · ' + r.b }, this.from)}
       ${input('section/metres', 'Length from ' + this.from.toUpperCase() + ' (m)', this.metres, `required min="${min}" max="${this.max}" step="1"`)}
       ${input('section/lanes', 'Lanes per direction', this.lanes, 'required min="1" max="6" step="1"')}
       <p>${r.oneWay ? 'One-way traffic continues from A to B.' : 'The lane count applies to both directions.'} The highlighted section will be selected after the split.</p>
       <div id="section-summary">${this.summary(game)}</div>
       <div class="buttons">${btn('section/apply', 'Apply split', 'solid')}${btn('section/cancel', 'Cancel')}</div></section>
       <section><h3>After construction</h3><p>Traffic readings start again for both sections. To compare the same departures, choose <b>Statistics → Compare plans → Use previous layout</b> before the next edit.</p></section>`
    )
  }

  update(game: Game) {
    const field = (key: string) =>
      document.querySelector<HTMLInputElement>(`[data-field="section/${key}"]`)!
    const metres = field('metres'),
      lanes = field('lanes')
    if (!metres.validity.valid || !lanes.validity.valid) {
      el('section-summary').textContent = metres.validationMessage || lanes.validationMessage
      return false
    }
    this.metres = metres.valueAsNumber
    this.lanes = lanes.valueAsNumber
    el('section-summary').innerHTML = this.summary(game)
    return true
  }

  apply(game: Game) {
    let id = this.road.id
    game.edit((city) => {
      id = splitRoad(city, id, this.from, this.metres, this.lanes).id
    })
    return id
  }

  draw(ctx: Context, v: View) {
    const z = v.zoom,
      points = this.points
    const selected =
      this.from === 'a' ? slice(points, 0, this.position) : slice(points, this.position, this.span)
    const w = width({ ...this.road, lanes: this.lanes }, z, v.lanesVisible)
    ctx.save()
    ctx.lineCap = 'butt'
    stroke(ctx, selected, (w + 4) / z, accent + 'bd')
    ctx.setLineDash([5 / z, 4 / z])
    stroke(ctx, selected, 1.5 / z, 'white')
    ctx.setLineDash([])
    const mark = at(points, this.position)
    dot(ctx, mark, 6 / z, 'white')
    dot(ctx, mark, 4 / z, accent)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold ' + 12 / z + 'px sans-serif'
    for (const end of ['a', 'b'] as const) {
      const p = end === 'a' ? points[0] : points.at(-1)!
      dot(ctx, p, 11 / z, 'white')
      dot(ctx, p, 10 / z, end === this.from ? accent : '#39464c')
      ctx.fillStyle = 'white'
      ctx.fillText(end.toUpperCase(), p.x, p.y)
    }
    ctx.restore()
  }
}
