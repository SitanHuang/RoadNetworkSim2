import { Game } from '../../city/game.ts'
import { experimentPanel, loadTrialPlans } from '../../experiment/ui.ts'
import type { Save, StoredSave } from '../../runtime/archive.ts'
import { el, notify } from '../html.ts'
import { files, type Entry } from '../storage.ts'
import { Library, revisionTitle } from './library.ts'
import { SaveSession } from './session.ts'

type Load = (game: Game, camera?: Save['camera'], history?: Save['history']) => void
type Show = (key: string, html: string) => void

async function read(entry: Entry) {
  const save = await files.read(entry.id)
  if (!save) throw new Error('Reopen City files to select an available save.')
  return save
}

async function trialPlan(entry: Entry) {
  const label = [revisionTitle(entry), new Date(entry.when).toLocaleString()].join(' · ')
  return { save: await read(entry), label }
}

export class CityFiles {
  private game: () => Game
  private load: Load
  private show: Show
  private switching?: Promise<void>
  private session: SaveSession

  constructor(game: () => Game, capture: () => Promise<StoredSave>, load: Load, show: Show) {
    this.game = game
    this.load = load
    this.show = show
    this.session = new SaveSession(game, capture)
  }

  async start(first: () => Game) {
    const saved = await files.restoreAuto()
    this.session.activate(saved?.entry)
    this.load(saved?.game ?? first(), saved?.camera, saved?.history)
  }

  async save(automatic = true) {
    if (automatic && this.switching) return
    await this.switching
    const current = this.session.cityId
    const row = await this.session.save(automatic ? undefined : '')
    document.getElementById('save-library')?.dispatchEvent(new Event('autosaved'))
    if (row.temporary) notify('Saved in this tab only. Export JSON before closing.')
    else if (row.cityId !== current)
      notify('Another tab changed this city. Your edits are saved in a separate copy.')
    else if (!automatic) notify('Snapshot saved in this browser.')
  }

  async browse(mode = '') {
    await this.switching
    if (!this.session.head) await this.save()
    await this.session.idle()
    const library = new Library(
      this.session,
      async (entry, copy) => {
        if (!copy && !entry.label && !entry.timed && entry.id === this.session.head?.id) {
          document.querySelector('dialog')!.close()
          return
        }
        const data = await read(entry)
        await this.switchTo(
          Game.load(data.state),
          data.camera,
          data.history,
          copy ? undefined : entry,
        )
      },
      async (a, b) => {
        const [reference, alternative] = await Promise.all([trialPlan(a), b && trialPlan(b)])
        loadTrialPlans(this.game(), reference, alternative)
        this.show('trial', experimentPanel(this.game()))
      },
    )
    this.show('files', '')
    await library.mount(el('modal'), this.game(), mode === 'compare')
    if (mode === 'named') el('modal').querySelector<HTMLInputElement>('[name=snapshot]')?.focus()
  }

  async switchTo(next: Game, camera?: Save['camera'], history?: Save['history'], entry?: Entry) {
    if (this.switching) return
    let complete: () => void
    this.switching = new Promise<void>((resolve) => {
      complete = resolve
    })
    try {
      const restore = !!entry?.cityId && (!entry.latest || entry.id === this.session.head?.id)
      await this.session.save()
      const head = restore
        ? (await files.entries()).find((row) => row.cityId === entry.cityId && row.latest)
        : entry
      this.session.activate(head)
      this.load(next, camera, history)
      await this.session.save(undefined, restore)
    } finally {
      this.switching = undefined
      complete!()
    }
  }
}
