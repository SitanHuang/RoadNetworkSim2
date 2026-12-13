import type { Game } from '../../city/game.ts'
import { growthBalance } from '../../city/development.ts'
import { Book, openPlan, type Archive } from '../../history/book.ts'
import { combined } from '../../history/extent.ts'
import { mapFrame, animatedMap } from '../../history/map.ts'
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
    <div class="row" style="font-family:var(--mono)"><b id="history-date"></b><span id="history-total"></span></div>
    <svg viewBox="0 0 1200 600" role="img" aria-label="Historical street and rail plan" style="display:block;background:#fafaf8;width:100%;height:min(49vh,465px);border:1px solid var(--rule)"></svg>
    <div class="row">
      <span>Housing in green · Industry in ochre · Other uses in blue · Rail in purple</span>
      <label title="Show the streets that have changed since the selected plan"><input type="checkbox" id="history-overlay"> Compare roads with latest</label>
    </div>
    <p id="history-key" hidden>Removed or changed roads appear in dashed orange. New alignments and changes appear in blue.</p>
    <div style="display:flex;gap:8px;align-items:center">
      <button id="history-play" style="min-width:70px">Replay</button>
      <button id="history-prev" title="Previous plan" aria-label="Previous plan">‹</button>
      <input aria-label="Historical plan" id="history-index" type="range" min="0" max="${last}" value="${last}" style="flex:1;min-width:120px">
      <button id="history-next" title="Next plan" aria-label="Next plan">›</button>
      <span style="font-family:var(--mono)" id="history-counter"></span>
    </div>
    <p>${last === 0 ? 'This is the first layout. Change a road or let the town grow, then return to see both plans.' : 'Plans are recorded on save, including autosaves. Older plans are spaced farther apart as the history fills.'}</p>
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
  const map = pane.querySelector('svg[role=img]')!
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
    const frame = frames[index]
    const city = index === last ? today : (await openPlan(frame)).city
    if (!active() || request !== serial) return
    const { residents, jobs } = growthBalance(city)
    const number = (value: number) => Math.round(value).toLocaleString('en-US')
    map.innerHTML = mapFrame(city, box, overlay.checked ? today : undefined)
    find('date').textContent =
      `Day ${1 + Math.floor(frame.time / 86400)} · ${clock(frame.time)} · Plan ${frame.number}`
    find('total').textContent =
      `${number(residents)} residents · ${number(jobs)} jobs · ${city.roads.length} road sections · ${city.transit?.stops.length ?? 0} stops`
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
  overlay.onchange = () => {
    find('key').hidden = !overlay.checked
    seek(slider.valueAsNumber)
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
      download(today.name + '-history.svg', await animatedMap(frames), 'image/svg+xml')
    } catch (error) {
      report(error)
    } finally {
      target.disabled = false
      target.textContent = 'Export animated SVG'
    }
  }
  slider.disabled = button('play').disabled = button('export').disabled = !last
  await paint(last)
}
