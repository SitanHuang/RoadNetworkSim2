import type { Step } from '../../transit/alternatives.ts'
import type { View } from '../view.ts'
import { dot, stroke, type Context } from './drawing.ts'

const colors = {
  car: '#374b56',
  walk: '#007966',
  park: '#87531c',
  wait: '#595f62',
  bus: '#ad5317',
  metro: '#2465a2',
  rail: '#82445a',
}

export function stepColor(step: Step) {
  return step.color ?? colors[step.mode]
}

export function drawJourney(ctx: Context, v: View) {
  const plan = v.comparison
  if (!plan?.current || plan.mode === 'car') return
  const z = v.zoom
  const steps = plan.current.steps
  ctx.save()
  for (const [i, step] of steps.entries()) {
    if (step.points.length < 2) continue
    ctx.globalAlpha = plan.focus === undefined || plan.focus === i ? 1 : 0.36
    const w = step.mode === 'walk' ? 3 : 4
    stroke(ctx, step.points, (w + 3) / z, '#ffffff')
    if (step.mode === 'walk') ctx.setLineDash([4 / z, 4 / z])
    stroke(ctx, step.points, w / z, stepColor(step))
    ctx.setLineDash([])
  }
  ctx.globalAlpha = 1
  for (const step of steps) {
    if (!step.line) continue
    for (const point of [step.points[0], step.points.at(-1)!]) {
      dot(ctx, point, 5 / z, stepColor(step))
      dot(ctx, point, 2.8 / z, 'white')
    }
  }
  if (plan.focus !== undefined) {
    const points = steps[plan.focus].points
    if (points.length) {
      dot(ctx, points[0], 7 / z, '#17272c')
      dot(ctx, points[0], 4 / z, 'white')
    }
  }
  ctx.restore()
}
