import type { Game } from '../../city/game.ts'
import { navigate, visibleTotals } from '../../history/camera.ts'
import { bindMap } from './navigation.ts'
import { Book, openPlan, type Archive } from '../../history/book.ts'
import { combined } from '../../history/extent.ts'
import { mapFrame, animatedMap, colors } from '../../history/map.ts'
import { clock, head } from '../html.ts'
import { download } from '../storage.ts'

const books = new WeakMap<Game, Book>()
export function cityHistory(game: Game) {
  if (!books.has(game)) books.set(game, new Book())
  return books.get(game)!
}

export async function openHistory(
  root: HTMLElement,
  game: Game,
  branch: (game: Game, history: Archive) => Promise<void>,
  report: (error: unknown) => void,
) {
  const book = cityHistory(game)
  const pane = document.createElement('div')
  pane.innerHTML = head('City history', 'close') + '<section>Loading city plans…</section>'
  root.replaceChildren(pane)
  const frames = await book.capture(game)
  const last = frames.length - 1
  const box = combined(frames.map((f) => f.extent))
  const today = (await openPlan(frames[last])).city
  const dialog = root.closest('dialog')!
  const active = () => pane.isConnected && dialog.open
  if (!active()) return
  pane.innerHTML =
    head('City history · ' + today.name, 'close') +
    `
    <section>
    <div class="row" style="font-family:var(--mono)"><b id="history-date"></b><span id="history-total" title="Counts include zones whose centres are in view. Arrows compare the selected plan with the latest layout."></span></div>
    <div style="display:flex;justify-content:center;background:var(--field);border:1px solid var(--line)">
      <svg viewBox="0 0 1200 600" role="img" aria-label="Historical street and rail plan" style="filter:none;display:block;width:min(100%,92vh);aspect-ratio:2;cursor:grab;touch-action:none;user-select:none"></svg>
    </div>
    <div style="display:flex;align-items:center;gap:12px;margin:6px 0;flex-wrap:wrap">
      <span id="history-key" style="display:flex;gap:12px;flex-wrap:wrap" title="In comparison, color intensity represents the change in residents or jobs relative to zone capacity."></span>
      <label style="margin-left:auto" title="Include metro and regional rail lines and stations in the map and animated export"><input type="checkbox" id="history-transit" checked> Show transit</label>
      <label title="Overlay changes between this plan and the latest"><input type="checkbox" id="history-overlay"> Compare with latest</label>
      <span style="color:var(--mute)">Wheel to zoom · Drag to pan</span>
      <button id="history-fit" title="Double-click the map to fit all plans">Fit</button>
    </div>
    <div style="display:flex;gap:8px;align-items:center">
      <button id="history-play" style="min-width:70px">Replay</button>
      <button id="history-prev" title="Previous plan" aria-label="Previous plan">‹</button>
      <input aria-label="Historical plan" id="history-index" type="range" min="0" max="${last}" value="${last}" style="flex:1;min-width:120px">
      <button id="history-next" title="Next plan" aria-label="Next plan">›</button>
      <span style="font-family:var(--mono)" id="history-counter"></span>
      <button id="history-opening" title="Jump to the previous rail opening or extension, then wrap to the latest">Rail openings</button>
    </div>
    <p id="history-note" class="ell"></p>
    </section>
    <section><div class="buttons">
    <button id="history-branch" title="Save the current city and start a separate game from this plan">Branch from this plan…</button>
    <button id="history-export" title="Download a looping map to open in a browser">Export animated SVG</button>
    </div>
    <p>A branch keeps the streets, land use, service plans and city settings of that date. Traffic starts fresh. The original city is saved separately.</p>
    </section>`
  const find = (id: string) => pane.querySelector<HTMLElement>('#history-' + id)!
  const button = (id: string) => find(id) as HTMLButtonElement
  const slider = find('index') as HTMLInputElement
  const overlay = find('overlay') as HTMLInputElement
  const transit = find('transit') as HTMLInputElement
  const palette = () =>
    document.documentElement.dataset.theme === 'dark' ? colors.dark : colors.light
  let c = palette()
  const openings = frames.flatMap((frame, i) => (frame.opening ? [i] : []))
  const opening = button('opening')
  if (!openings.length) opening.remove()
  const legend = (ink: string, label: string, dash = false) =>
    `<span style="white-space:nowrap"><i style="display:inline-block;width:20px;vertical-align:middle;border-top:4px ${dash ? 'dashed' : 'solid'} ${ink}"></i> ${label}</span>`
  function key() {
    find('key').innerHTML = overlay.checked
      ? legend(c.old, 'Removed', true) +
        legend(c.new, 'Added') +
        legend(c.gain, 'Occupancy up') +
        legend(c.loss, 'Down')
      : legend(c.housing, 'Housing') +
        legend(c.industry, 'Industry') +
        legend(c.other, 'Other uses') +
        (transit.checked ? legend(c.rail, 'Rail') : '')
  }
  key()
  const map = pane.querySelector<SVGSVGElement>('svg[role=img]')!
  map.style.background = c.surface
  let current = today
  let frame = frames[last]
  function draw() {
    map.innerHTML = mapFrame(
      current,
      box,
      overlay.checked ? today : undefined,
      c,
      frame.opened,
      transit.checked,
    )
    const note =
      transit.checked && frame.opening
        ? frame.opening + ' · highlighted in purple'
        : last === 0
          ? 'This is the first layout. Change a road or let the town grow, then return to see both plans.'
          : overlay.checked
            ? 'Blue and orange mark changes to ' +
              (transit.checked ? 'roads and rail.' : 'roads.') +
              ' The totals compare the selected plan with the latest.'
            : 'Plans are recorded on save and when rail services open or extend. Stronger shading means higher occupancy.'
    find('note').textContent = note
    find('note').title = note
  }
  const observer = new MutationObserver(() => {
    if (!active() || c === palette()) return
    c = palette()
    map.style.background = c.surface
    key()
    draw()
  })
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  dialog.addEventListener('close', () => observer.disconnect(), { once: true })
  let view = navigate()
  const finalTotals = visibleTotals(today, box)
  let totals = finalTotals
  const number = (n: number) => Math.round(n).toLocaleString('en-US')
  function summarize() {
    const start = totals(view),
      end = finalTotals(view)
    const metric = (n: number, m: number) =>
      overlay.checked ? number(n) + ' → ' + number(m) : number(n)
    find('total').textContent =
      (view.width === 1200 ? 'City' : 'In view') +
      ' · ' +
      metric(start.residents, end.residents) +
      ' residents · ' +
      metric(start.jobs, end.jobs) +
      ' jobs'
  }
  bindMap(map, button('fit'), (next) => {
    view = next
    summarize()
  })
  let serial = 0
  let playing = false
  let timer = 0
  const stop = () => {
    playing = false
    clearTimeout(timer)
    button('play').textContent = slider.valueAsNumber === last ? 'Replay' : 'Play'
  }

  async function paint(index: number) {
    const request = ++serial
    slider.valueAsNumber = index
    button('prev').disabled = index === 0
    button('next').disabled = index === last
    button('branch').disabled = true
    const city = index === last ? today : (await openPlan(frames[index])).city
    if (!active() || request !== serial) return
    totals = index === last ? finalTotals : visibleTotals(city, box)
    summarize()
    current = city
    frame = frames[index]
    draw()
    find('date').textContent =
      `Day ${1 + Math.floor(frame.time / 86400)} · ${clock(frame.time)} · Plan ${frame.number}`
    find('counter').textContent = index + 1 + ' / ' + frames.length
    if (playing && index < last) {
      timer = window.setTimeout(() => {
        if (active()) paint(index + 1).catch(report)
      }, 900)
    } else stop()
    button('branch').disabled = playing
  }
  function seek(index: number) {
    stop()
    paint(index).catch(report)
  }
  button('play').onclick = () => {
    if (playing) {
      seek(slider.valueAsNumber)
      return
    }
    playing = true
    button('play').textContent = 'Pause'
    paint(slider.valueAsNumber === last ? 0 : slider.valueAsNumber + 1).catch(report)
  }
  button('next').onclick = () => seek(slider.valueAsNumber + 1)
  button('prev').onclick = () => seek(slider.valueAsNumber - 1)
  slider.oninput = () => seek(slider.valueAsNumber)
  transit.onchange = () => {
    opening.hidden = !transit.checked
    key()
    draw()
  }
  overlay.onchange = () => {
    key()
    seek(overlay.checked && slider.valueAsNumber === last ? last - 1 : slider.valueAsNumber)
  }
  opening.onclick = () => {
    seek(openings.findLast((i) => i < slider.valueAsNumber) ?? openings.at(-1)!)
  }
  button('branch').onclick = async () => {
    const index = slider.valueAsNumber
    if (
      !confirm(
        'Save the current city and start a branch from plan ' +
          frames[index].number +
          ' with fresh traffic?',
      )
    )
      return
    pane.inert = true
    try {
      const next = await book.branch(frames, index)
      if (active()) await branch(next.game, next.history)
    } catch (error) {
      report(error)
    } finally {
      pane.inert = false
    }
  }
  button('export').onclick = async () => {
    const target = button('export')
    target.disabled = true
    target.textContent = 'Preparing animation…'
    try {
      download(
        today.name + '-history.svg',
        await animatedMap(frames, transit.checked),
        'image/svg+xml',
      )
    } catch (error) {
      report(error)
    } finally {
      target.disabled = false
      target.textContent = 'Export animated SVG'
    }
  }
  overlay.disabled = slider.disabled = button('play').disabled = button('export').disabled = !last
  await paint(last)
}
