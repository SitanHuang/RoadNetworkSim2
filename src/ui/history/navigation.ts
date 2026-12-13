import { navigate, panBy, zoomBy } from '../../history/camera.ts'
import type { Extent } from '../../history/extent.ts'

export function bindMap(
  svg: SVGSVGElement,
  fit: HTMLButtonElement,
  update: (view: Extent) => void,
) {
  let view = navigate()
  let drag: { pointer: number; x: number; y: number } | undefined
  const point = (e: MouseEvent) =>
    new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())
  const show = (next: Extent) => {
    view = next
    svg.setAttribute('viewBox', [view.x, view.y, view.width, view.height].join(' '))
    fit.disabled = view.width === 1200
    update(view)
  }
  const reset = () => show(navigate())
  fit.onclick = reset
  svg.ondblclick = reset
  svg.onwheel = (e) => {
    e.preventDefault()
    const { x, y } = point(e)
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? svg.clientHeight : 1)
    const factor = Math.exp(-pixels * (e.ctrlKey ? 0.025 : 0.003))
    show(zoomBy(view, x, y, factor))
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0 && e.button !== 1) return
    e.preventDefault()
    const { x, y } = point(e)
    drag = { pointer: e.pointerId, x, y }
    svg.setPointerCapture(e.pointerId)
    svg.style.cursor = 'grabbing'
  }
  svg.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.pointer) return
    const { x, y } = point(e)
    show(panBy(view, x - drag.x, y - drag.y))
    const p = point(e)
    drag.x = p.x
    drag.y = p.y
  }
  svg.onlostpointercapture = () => {
    drag = undefined
    svg.style.cursor = 'grab'
  }
  reset()
}
