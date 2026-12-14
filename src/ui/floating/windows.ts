import type { Game } from '../../city/game.ts'
import { btn, el, icon } from '../html.ts'
import { bindPreviews, previewPlace } from '../preview.ts'
import type { View } from '../view.ts'
import { target } from './target.ts'
import { currentTarget, FloatingReport } from './report.ts'

const local =
  /^(district\/period|district-window|road-window|roadstats|od-mode|od-view|od-purpose|tx\/(section|group|period|window))\//
const hint = 'Shift-click a linked place or service to open another window.'
const margin = 8

function position(node: HTMLElement, left: number, top: number) {
  node.style.left = Math.max(margin, Math.min(left, innerWidth - node.offsetWidth - margin)) + 'px'
  node.style.top = Math.max(margin, Math.min(top, innerHeight - node.offsetHeight - margin)) + 'px'
}

function drag(node: HTMLElement, bar: HTMLElement) {
  bar.onpointerdown = (e) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return
    const bounds = node.getBoundingClientRect()
    const x = e.clientX - bounds.left,
      y = e.clientY - bounds.top
    bar.setPointerCapture(e.pointerId)
    bar.onpointermove = (move) => position(node, move.clientX - x, move.clientY - y)
  }
  bar.onlostpointercapture = () => {
    bar.onpointermove = null
  }
}

// Reuse the report markup, but keep controls scoped to their own window.
// No edit command or form field may operate on the sidebar selection.
function display(root: HTMLElement, html: string) {
  const groups = Array.from(root.querySelectorAll('details'), (d) => d.open)
  const offsets = Array.from(root.querySelectorAll('.tx-intent'), (el) => el.scrollTop)
  const next = document.createElement('template')
  next.innerHTML = html
  const body = next.content
  body
    .querySelectorAll('input,select,textarea,button[data-action="tx/section/edit"]')
    .forEach((el) => el.remove())
  body.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  for (const element of body.querySelectorAll<HTMLElement>('[data-action]')) {
    const action = element.dataset.action!
    delete element.dataset.action
    const command = target(action)
    if (command) {
      element.dataset.link = command
      element.dataset.preview = command
      element.title = 'Open in another window'
    } else if (local.test(action)) element.dataset.option = action
    else if (element instanceof HTMLButtonElement) {
      if (element.matches('.ref,.flat')) element.replaceWith(...element.childNodes)
      else element.remove()
    }
  }
  body.querySelectorAll('details').forEach((item, i) => (item.open = groups[i] ?? false))
  root.replaceChildren(body)
  root.querySelectorAll('.tx-intent').forEach((el, i) => (el.scrollTop = offsets[i] ?? 0))
}

type WindowState = {
  node: HTMLElement
  report: FloatingReport
  body: HTMLElement
  heading: HTMLElement
  previous?: string
  collapsed: boolean
}

export class FloatingWindows {
  private windows = new Set<WindowState>()
  private order = 10
  private nextRefresh = 0
  private dialog: HTMLDialogElement
  private view: View
  private render: () => void
  private watch: (ids: number[], passengers: number[]) => void

  constructor(
    dialog: HTMLDialogElement,
    view: View,
    render: () => void,
    watch: (ids: number[], passengers: number[]) => void,
  ) {
    this.dialog = dialog
    this.view = view
    this.render = render
    this.watch = watch
    dialog.addEventListener('close', () => {
      let count = 0
      for (const { node } of this.windows)
        if (node.parentElement === dialog) {
          document.body.append(node)
          const right = el('map').getBoundingClientRect().right
          position(
            node,
            Math.min(node.offsetLeft, right - node.offsetWidth - margin - count * 28),
            node.offsetTop + count * 22,
          )
          count++
        }
    })
    window.addEventListener('resize', () => {
      for (const { node } of this.windows) position(node, node.offsetLeft, node.offsetTop)
    })
  }

  clear() {
    for (const { node } of this.windows) node.remove()
    this.windows.clear()
  }

  decorate(game: Game) {
    const command = currentTarget(game, this.view)
    if (!command || el('panel').querySelector('.float-button')) return
    el('panel')
      .querySelector('.head h1')
      ?.insertAdjacentHTML(
        'afterend',
        btn(
          'float/' + command,
          icon('expand', 14) + ' Float',
          'clear float-button',
          'Keep this report in a movable window. ' + hint,
        ),
      )
  }

  handle(game: Game, action: string, shift: boolean) {
    const command = action.startsWith('float/') ? action.slice(6) : shift && target(action)
    if (!command) return false
    this.open(game, command)
    return true
  }

  private endpoints() {
    const ids = new Set<number>(),
      passengers = new Set<number>()
    for (const { report, collapsed } of this.windows) {
      if (!collapsed && report.passenger !== undefined) passengers.add(report.passenger)
      const id = report.endpoint
      if (!collapsed && id !== undefined) ids.add(id)
    }
    this.watch([...ids], [...passengers])
  }

  refresh(force = false) {
    if (!this.windows.size || (!force && performance.now() < this.nextRefresh)) return
    this.nextRefresh = performance.now() + 500
    for (const w of this.windows) {
      if (
        !w.collapsed &&
        !w.body.querySelector('button:hover,button:focus-visible,svg:hover,summary:hover')
      )
        this.paint(w)
    }
  }

  private paint(w: WindowState) {
    const reading = w.report.read()
    const html = reading?.html ?? '<section>This object is no longer available.</section>'
    w.heading.textContent = reading?.title ?? 'Unavailable'
    w.heading.title = w.heading.textContent
    w.node.setAttribute('aria-label', w.heading.textContent)
    if (w.previous !== html) display(w.body, html)
    w.previous = html
  }

  private open(game: Game, command: string) {
    const report = new FloatingReport(game, this.view, command)
    const node = document.createElement('div')
    node.className = 'floating'
    node.role = 'region'
    const place = previewPlace(game, this.view, command)
    node.innerHTML = `<div class="head">
      <b class="ell" data-preview="${command}"></b>
      ${place ? '<button class="clear" data-float="centre" title="Centre on map" aria-label="Centre on map">' + icon('locate', 15) + '</button>' : ''}
      <button class="clear" data-float="collapse" title="Collapse" aria-label="Collapse" aria-expanded="true">${icon('minus', 15)}</button>
      <button class="clear" data-float="close" title="Close window" aria-label="Close window">${icon('close', 15)}</button>
    </div><div class="floating-body"></div>`
    const bar = node.querySelector<HTMLElement>('.head')!
    const body = node.querySelector<HTMLElement>('.floating-body')!
    const heading = bar.querySelector('b')!
    const w: WindowState = { node, report, body, heading, collapsed: false }
    this.paint(w)
    node.addEventListener('pointerleave', () => {
      if (!w.collapsed && node.isConnected) this.paint(w)
    })
    const front = () => (node.style.zIndex = String(++this.order))
    node.tabIndex = -1
    node.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        bar.querySelector<HTMLButtonElement>('[data-float="close"]')!.click()
      }
      if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
    }
    node.onpointerdown = (e) => {
      front()
      if (!(e.target as Element).closest('button,summary')) node.focus({ preventScroll: true })
    }
    node.addEventListener('focusin', front)
    drag(node, bar)
    bindPreviews(node, () => game, this.view, this.render)
    node.onclick = (e) => {
      const button = (e.target as Element).closest<HTMLElement>(
        '[data-float],[data-option],[data-link]',
      )
      if (!button) return
      const { float, option, link } = button.dataset
      if (float === 'close') {
        this.windows.delete(w)
        node.remove()
      } else if (float === 'centre') {
        const location = previewPlace(game, this.view, command)
        if (location) {
          this.view.follow = false
          this.view.center(location.point)
          this.render()
        }
      } else if (float === 'collapse') {
        w.collapsed = !w.collapsed
        node.classList.toggle('collapsed', w.collapsed)
        button.innerHTML = icon(w.collapsed ? 'plus' : 'minus', 15)
        button.title = w.collapsed ? 'Expand' : 'Collapse'
        button.setAttribute('aria-label', button.title)
        button.setAttribute('aria-expanded', String(!w.collapsed))
        if (!w.collapsed) this.paint(w)
        position(node, node.offsetLeft, node.offsetTop)
      } else if (option) {
        node.focus({ preventScroll: true })
        report.change(option)
        this.paint(w)
      } else if (link) this.open(game, link)
      this.endpoints()
    }
    const parent = this.dialog.open ? this.dialog : document.body
    parent.append(node)
    const right = this.dialog.open ? innerWidth : el('map').getBoundingClientRect().right
    const step = node.offsetWidth + margin
    const columns = Math.max(1, Math.floor((right - margin) / step))
    const count = Array.from(this.windows).filter((w) => w.node.parentElement === parent).length
    const offset = (Math.floor(count / columns) % 6) * 26
    position(node, right - step * ((count % columns) + 1) - offset, 80 + offset)
    front()
    this.windows.add(w)
    if (!this.dialog.open) node.focus({ preventScroll: true })
    this.endpoints()
  }
}
