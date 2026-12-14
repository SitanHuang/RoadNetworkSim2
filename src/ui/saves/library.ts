import { describe } from '../../runtime/save-file.ts'
import type { Game } from '../../city/game.ts'
import { btn, clock, esc, head, icon, num, row } from '../html.ts'
import { files, storageStatus, download } from '../storage.ts'
import { checkpointLimit, intervals, type Entry } from './catalog.ts'
import type { SaveSession } from './session.ts'

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
const when = (entry: Entry) => date.format(entry.when)
const time = (entry: Entry) =>
  'Day ' + (Math.floor(entry.time / 86400) + 1) + ' · ' + clock(entry.time)
const title = (entry: Entry) =>
  entry.label ??
  (entry.timed ? 'Checkpoint' : entry.id === 'auto' || entry.latest ? 'Autosave' : 'Snapshot')
export { title as revisionTitle }
const key = (entry: Entry) => entry.cityId ?? 'legacy:' + entry.name
const size = (bytes: number) =>
  bytes < 1_048_576 ? num(bytes / 1024) + ' KB' : (bytes / 1_048_576).toFixed(1) + ' MB'
const button = (cmd: string, label: string, style = '') =>
  `<button type="button" data-save="${cmd}" class="${style}">${label}</button>`

function current(game: Game, interval: number) {
  return `<section class="save-current">
    <div class="line">${btn('examples', icon('plus', 14) + 'New city…')}${btn('open', 'Open file')}${btn('export', 'Export JSON')}${btn('history', 'City history')}
      <span class="space"></span><small>Autosave every 45 s during play</small>
    </div>
    <div class="save-fields">
      <label>City name<input data-field="cityName" maxlength="80" value="${esc(game.city.name)}"></label>
      <label>Snapshot name<input name="snapshot" maxlength="80" placeholder="Optional"></label>
      ${button('snapshot', icon('save', 14) + 'Save snapshot', 'solid')}
      <label>Checkpoints · real time<select name="checkpoint">${Object.entries(intervals)
        .map(
          ([value, label]) =>
            `<option value="${value}" ${+value === interval ? 'selected' : ''}>${label}</option>`,
        )
        .join('')}</select></label>
    </div>
    <small>Up to ${checkpointLimit} checkpoints are kept per city. Save a snapshot to keep a version longer.</small>
  </section>`
}

function cityButton(city: Entry, count: number, active: boolean, selected: boolean) {
  return `<button data-city="${esc(key(city))}" aria-pressed="${selected}">
    <b>${esc(city.name)}</b>
    <small>${active ? 'Current · ' : !city.cityId ? 'Legacy · ' : ''}${count} ${count === 1 ? 'version' : 'versions'}</small><small>${when(city)}</small>
  </button>`
}

function versionButton(entry: Entry, selected: boolean) {
  const badges = [entry.temporary && 'Tab only', entry.latest && 'Latest']
    .filter(Boolean)
    .join(' · ')
  return `<button data-version="${esc(entry.id)}" aria-pressed="${selected}">
    <span><b>${esc(title(entry))}</b><small>${badges}</small></span>
    <span><small>${when(entry)}</small><small>${time(entry)}</small></span>
    <span><small>${entry.stats ? num(entry.stats.residents) + ' residents' : 'Earlier format'}</small><small>${entry.bytes ? size(entry.bytes) : ''}</small></span>
  </button>`
}

function details(entry: Entry, compare: boolean, session: SaveSession) {
  const { stats } = entry
  const remove = entry.latest
    ? entry.timed || entry.label
      ? 'Remove bookmark…'
      : ''
    : 'Delete version…'
  const load =
    entry.id === session.head?.id
      ? entry.timed || entry.label
        ? 'Restore'
        : 'Resume'
      : entry.latest || !entry.cityId
        ? 'Open'
        : 'Restore'
  return `<h3>Version details</h3>
    <b>${esc(entry.name)}</b><div>${esc(title(entry))} · ${time(entry)}</div>
    <small>${when(entry)}${entry.temporary ? ' · Tab only' : ''}</small>
    <div class="save-stats">${
      stats
        ? [
            row('Residents', num(stats.residents)),
            row('Jobs', num(stats.jobs)),
            row('Roads', num(stats.roads)),
            row('Zones', num(stats.zones)),
            row('Lines', num(stats.lines)),
            row('Stops', num(stats.stops)),
            entry.bytes
              ? row(entry.cityId ? 'Compressed size' : 'Export size', size(entry.bytes))
              : '',
          ].join('')
        : button('inspect', 'Read counts from this version')
    }</div>
    ${
      compare
        ? ''
        : `<div class="buttons">${button('restore', load, 'solid')}${button('copy', 'Open as copy')}</div>
      <div class="buttons">${button('plan', 'Compare plans…')}${button('export', 'Export version')}</div>
      <div class="line save-remove">
        ${remove ? button('forget', remove, 'danger flat') : ''}
        ${entry.latest && entry.cityId !== session.cityId ? button('delete-city', 'Delete city…', 'danger flat') : ''}
      </div>`
    }
    `
}

function plan(slot: 'a' | 'b', entry: Entry | undefined, selected: boolean, game: Game) {
  return `<button data-plan="${slot}" aria-pressed="${selected}">
    <b>${slot === 'a' ? 'A · Reference' : 'B · Candidate'}</b>
    <span>${esc(entry?.name ?? game.city.name)} · ${entry ? esc(title(entry)) : 'Current map'}</span>
    <small>${entry ? when(entry) : 'Includes unsaved edits'}</small>
  </button>`
}

async function persistence(target: HTMLElement, request = false) {
  if (storageStatus.temporary) {
    target.textContent = 'Tab only · Export JSON before closing.'
    return
  }
  try {
    const store = navigator.storage
    if (!store?.persisted || !store.persist) {
      target.textContent = 'Persistent storage is unavailable. Keep a JSON copy.'
      return
    }
    const granted = request ? await store.persist() : await store.persisted()
    target.innerHTML = granted
      ? 'Persistent storage was granted. Clearing site data will still remove these saves.'
      : request
        ? 'Persistent storage was not granted. Keep a JSON copy.'
        : 'The browser may remove saves when space runs low. ' +
          button('persist', 'Request persistent storage')
  } catch (error) {
    target.textContent = 'Persistent storage unavailable. ' + String(error)
  }
}

export class Library {
  private session: SaveSession
  private open: (entry: Entry, copy: boolean) => Promise<void>
  private compare: (a: Entry, b?: Entry) => Promise<void>

  constructor(session: SaveSession, open: Library['open'], compare: Library['compare']) {
    this.session = session
    this.open = open
    this.compare = compare
  }

  async mount(root: HTMLElement, game: Game, compare = false, reference?: Entry) {
    const { session } = this
    root.innerHTML = `<div id="save-library">${head(compare ? 'Choose saved plans' : 'City files', 'close')}
      <div class="save-warning" role="alert"></div>
      ${
        compare
          ? `<section><div class="save-plans"></div>
        <div class="line"><small>Select A or B, then choose a version of the same city below.</small><span class="space"></span>${button('live', 'Use current map for B')}</div></section>`
          : current(game, session.interval)
      }
      <section class="save-tools line"><input type="search" name="search" aria-label="Search cities and snapshots" placeholder="Search cities and snapshots"><span class="space"></span><small class="save-count">Loading saves…</small></section>
      <div class="save-browser">
        <div><h3>Cities</h3><div class="save-list save-cities"></div></div>
        <div><h3>Versions · newest first</h3><div class="save-list save-versions"></div></div>
        <div class="save-detail"></div>
      </div>
      <section class="save-bottom line">
        ${compare ? btn(reference ? 'files' : 'trial/open', 'Back') + '<span class="space"></span>' + button('compare', 'Use these plans', 'solid') : '<div class="save-storage line"></div>'}
      </section>
      <div class="save-message" role="status"></div>
    </div>`
    const panel = root.querySelector<HTMLElement>('#save-library')!
    const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
      panel.querySelector<T>(selector)!
    const search = get<HTMLInputElement>('[name="search"]')
    const cities = get('.save-cities')
    const versions = get('.save-versions')
    const status = get('.save-message')
    panel.inert = true
    let rows = await files.entries().finally(() => {
      panel.inert = false
    })
    let selected = rows.find((r) => r.id === (reference?.id ?? session.head?.id)) ?? rows[0]
    let target: 'a' | 'b' = reference ? 'b' : 'a'
    const plans: { a: Entry; b?: Entry } = { a: selected }

    function warning() {
      get('.save-warning').innerHTML =
        esc(storageStatus.warning) +
        (storageStatus.recovery ? btn('recovery', 'Export unreadable autosave') : '')
    }

    const visible = new Map<string, Entry[]>()
    function draw() {
      const query = search.value.trim().toLocaleLowerCase()
      visible.clear()
      for (const entry of rows) {
        if (query && !(entry.name + ' ' + title(entry)).toLocaleLowerCase().includes(query))
          continue
        const id = key(entry)
        if (!visible.has(id)) visible.set(id, [])
        visible.get(id)!.push(entry)
      }
      const groupsShown = [...visible.values()]
      const group = (selected && visible.get(key(selected))) ?? groupsShown[0] ?? []
      if (!group.includes(selected)) selected = group[0]
      cities.innerHTML =
        groupsShown
          .map((g) => cityButton(g[0], g.length, g[0].cityId === session.cityId, g === group))
          .join('') || '<p>No matching cities.</p>'
      versions.innerHTML = group
        .map((r) => versionButton(r, r === (compare ? plans[target] : selected)))
        .join('')
      const detail = get('.save-detail')
      detail.innerHTML = selected ? details(selected, compare, session) : ''
      if (compare && selected && selected !== plans[target])
        detail.insertAdjacentHTML(
          'beforeend',
          button('assign', 'Use this version for ' + target.toUpperCase()),
        )
      detail.scrollTop = 0
      const count = groupsShown.reduce((sum, g) => sum + g.length, 0)
      get('.save-count').textContent =
        `${visible.size} ${visible.size === 1 ? 'city' : 'cities'} · ${count} ${count === 1 ? 'version' : 'versions'}`
      if (compare) {
        get('.save-plans').innerHTML =
          plan('a', plans.a, target === 'a', game) + plan('b', plans.b, target === 'b', game)
        get<HTMLButtonElement>('[data-save="compare"]').disabled = !plans.a
      }
    }

    function choose(entry: Entry) {
      selected = entry
      if (compare) plans[target] = entry
      draw()
    }

    async function refresh(id?: string) {
      rows = await files.entries()
      search.value = ''
      selected =
        rows.find((r) => r.id === id) ?? rows.find((r) => r.cityId === session.cityId) ?? rows[0]
      warning()
      draw()
      if (storageStatus.temporary) await persistence(get('.save-storage'))
    }

    const act = async (cmd: string) => {
      if (cmd === 'plan') return this.mount(root, game, true, selected)
      if (cmd === 'autosaved') {
        rows = await files.entries()
        // The current autosave changes when the tab is hidden. Keep named
        // choices and follow the new head only for a replaced autosave.
        function retained(entry?: Entry) {
          if (!entry) return
          return (
            rows.find((row) => row.id === entry.id) ??
            (entry.latest
              ? rows.find((row) => row.cityId === entry.cityId && row.latest)
              : undefined)
          )
        }
        selected = retained(selected) ?? rows[0]
        plans.a = retained(plans.a) ?? rows[0]
        plans.b = retained(plans.b)
        warning()
        draw()
        return
      }
      if (cmd === 'compare') return this.compare(plans.a, plans.b)
      if (cmd === 'assign') return choose(selected)
      if (cmd === 'live') {
        plans.b = undefined
        target = 'b'
        draw()
        return
      }
      if (cmd === 'persist') return persistence(get('.save-storage'), true)
      if (cmd === 'snapshot' || cmd === 'checkpoint') {
        const snapshot = get<HTMLInputElement>('[name="snapshot"]')
        if (cmd === 'checkpoint')
          session.interval = Number(get<HTMLSelectElement>('[name="checkpoint"]').value)
        const entry = await session.save(cmd === 'snapshot' ? snapshot.value : undefined)
        if (cmd === 'snapshot') snapshot.value = ''
        await refresh(entry.id)
        return
      }
      if (cmd === 'restore' || cmd === 'copy') return this.open(selected, cmd === 'copy')
      if (cmd === 'export' || cmd === 'inspect') {
        const save = await files.read(selected.id)
        if (!save) throw new Error('This version is no longer available.')
        if (cmd === 'inspect') {
          selected.stats = describe(save.state.city)
          selected.bytes = new Blob([JSON.stringify(save)]).size
          draw()
          return
        }
        download(
          selected.name + ' - ' + title(selected) + '.json',
          JSON.stringify(save),
          'application/json',
        )
      }
      if (cmd === 'forget') {
        const message = selected.latest
          ? 'Remove this bookmark? The latest version remains available until the next save.'
          : 'Delete this saved version?'
        if (!confirm(`${message}\n${selected.name} · ${title(selected)} · ${when(selected)}`))
          return
        await files.forget(selected.id)
        await refresh(rows.find((e) => e.cityId === selected.cityId && e.latest)?.id)
      }
      if (cmd === 'delete-city' && selected.latest && selected.cityId !== session.cityId) {
        if (
          !confirm(
            `Delete “${selected.name}” and all its saved versions from this browser? This cannot be undone.\nLast saved ${when(selected)}`,
          )
        )
          return
        await files.removeCity(selected.cityId!, selected.id)
        await refresh()
      }
    }

    async function run(cmd: string) {
      panel.inert = true
      status.textContent = 'Working…'
      status.classList.remove('bad')
      try {
        await act(cmd)
        status.textContent = ''
      } catch (error) {
        warning()
        status.textContent = error instanceof Error ? error.message : String(error)
        status.classList.add('bad')
      } finally {
        panel.inert = false
      }
    }

    panel.addEventListener('autosaved', () => void run('autosaved'))
    search.oninput = draw
    panel.onclick = (event) => {
      const b = (event.target as Element).closest('button')
      if (!b) return
      const { save, city, version, plan } = b.dataset
      if (save) return void run(save)
      if (city) {
        choose(visible.get(city)![0])
        versions.scrollTop = 0
        get('[data-city][aria-pressed=true]').focus({ preventScroll: true })
      }
      if (version) {
        choose(rows.find((e) => e.id === version)!)
        get('[data-version][aria-pressed=true]').focus({ preventScroll: true })
      }
      if (plan === 'a' || plan === 'b') {
        target = plan
        search.value = ''
        selected = plans[target] ?? selected
        draw()
        get('[data-plan][aria-pressed=true]').focus({ preventScroll: true })
        versions.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
        cities.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
      }
    }
    if (!compare) {
      get<HTMLInputElement>('[name="snapshot"]').onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) void run('snapshot')
      }
      get<HTMLSelectElement>('[name="checkpoint"]').onchange = () => void run('checkpoint')
    }
    warning()
    draw()
    if (!compare) await persistence(get('.save-storage'))
  }
}
