import { btn, el, esc, head, icon } from './html.ts'
import { groups, pages, related } from './manual/catalog.ts'
import { buildIndex, fold, searchIndex, terms } from './manual/search.ts'

const index = buildIndex(pages).filter((page) => page.id !== 'index')

function navigation(query: string) {
  if (!query.trim()) {
    return Object.entries(groups)
      .map(
        ([group, ids]) =>
          '<strong>' +
          group +
          '</strong>' +
          ids.map((id) => btn('help/' + id, pages[id][0])).join(''),
      )
      .join('')
  }
  const hits = searchIndex(index, query)
  if (!hits.length) return '<p>No matching articles. Try a shorter term or a control name.</p>'
  return (
    '<strong>' +
    hits.length +
    (hits.length === 1 ? ' article' : ' articles') +
    '</strong>' +
    hits
      .map(({ id, excerpt, section }) =>
        btn(
          'help/' + id + '#' + section,
          esc(pages[id][0]) + '<small>' + esc(excerpt) + '</small>',
        ),
      )
      .join('')
  )
}

function highlight(root: HTMLElement, query: string) {
  const words = terms(query)
  if (!words.length) return
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  for (const node of nodes) {
    if (node.parentElement?.closest('math,button')) continue
    const text = node.data
    const parts = text.split(/([\p{L}\p{N}+]+)/gu)
    if (parts.length < 3) continue
    node.replaceWith(
      ...parts.map((part) => {
        if (!words.some((word) => fold(part).includes(word))) return part
        const mark = document.createElement('mark')
        mark.textContent = part
        return mark
      }),
    )
  }
}

export function manual() {
  return (
    '<div class="wiki-shell">' +
    head('Help · Road Network Sim', 'close') +
    `
  <div class="manual">
    <div class="wiki-sidebar">
      <label>${icon('search')}<input id="wiki-query" type="search" aria-label="Search the wiki" placeholder="Search the wiki" autocomplete="off" title="Search titles and article text (Ctrl+F)"></label>
      <nav id="wiki-topics" aria-label="Wiki articles"></nav>
    </div>
    <div class="wiki-reader">
      <div class="wiki-toolbar">
        <button id="wiki-back" title="Back" aria-label="Back">${icon('next', 14)}</button>
        <button id="wiki-forward" title="Forward" aria-label="Forward">${icon('next', 14)}</button>
        ${btn('help/index', 'Contents', 'clear')}
        <span id="wiki-group"></span>
      </div>
      <article tabindex="0" aria-labelledby="wiki-title"></article>
    </div>
  </div></div>`
  )
}

type Visit = { id: string; query: string; top?: number; section: number }

export class ManualReader {
  private input = el('wiki-query') as HTMLInputElement
  private topics = el('wiki-topics')
  private article = document.querySelector<HTMLElement>('.manual article')!
  private back = el('wiki-back') as HTMLButtonElement
  private forward = el('wiki-forward') as HTMLButtonElement
  private history: Visit[] = []
  private current = -1

  constructor(id = 'index') {
    this.back.onclick = () => this.visit(this.current - 1)
    this.forward.onclick = () => this.visit(this.current + 1)
    this.input.oninput = () => this.queryChanged()
    this.article.onclick = (event) => {
      const target = (event.target as Element).closest<HTMLElement>('[data-heading]')
      if (target) this.jump(Number(target.dataset.heading))
    }
    this.input.closest<HTMLElement>('.wiki-shell')!.onkeydown = (e) => this.keydown(e)
    this.open(id)
    this.input.focus()
  }

  open(target: string) {
    const [id, section] = target.split('#')
    const previous = this.history[this.current]
    if (previous && !previous.query) previous.query = this.input.value
    this.history.splice(this.current + 1, Infinity, {
      id,
      section: Number(section ?? 0),
      query: section === undefined ? '' : this.input.value,
    })
    this.visit(this.current + 1)
  }

  private visit(position: number) {
    const previous = this.history[this.current]
    if (previous) previous.top = this.article.scrollTop
    this.current = position
    this.back.disabled = !position
    this.forward.disabled = position === this.history.length - 1
    const { id, query, section, top } = this.history[position]
    this.input.value = query
    this.filter()
    const [title, html] = pages[id]
    const group = Object.keys(groups).find((name) => groups[name].includes(id))!
    el('wiki-group').textContent = id === 'index' ? '' : ' / ' + group
    const links = related[id]?.map((key) => btn('help/' + key, pages[key][0], 'wiki-link')).join('')
    this.article.innerHTML =
      '<h2 id="wiki-title">' +
      esc(title) +
      '</h2>' +
      html +
      (links ? '<div class="wiki-related"><strong>See also</strong>' + links + '</div>' : '')
    const headings = Array.from(this.article.querySelectorAll('h3'))
    if (headings.length > 1) {
      const shortcuts = headings.map(
        (heading, i) =>
          '<button class="wiki-link" data-heading="' +
          (i + 1) +
          '">' +
          esc(heading.textContent) +
          '</button>',
      )
      el('wiki-title').insertAdjacentHTML(
        'afterend',
        '<div class="wiki-jumps">' + shortcuts.join('') + '</div>',
      )
    }
    highlight(this.article, query)
    if (top !== undefined) this.article.scrollTop = top
    else this.jump(section)
    this.article.focus({ preventScroll: true })
  }

  private jump(section: number) {
    const heading = this.article.querySelectorAll('h3')[section - 1]
    this.article.scrollTop = heading ? heading.offsetTop - 12 : 0
  }

  private queryChanged() {
    const entry = this.history[this.current]
    if (!this.input.value) entry.query = ''
    for (const mark of this.article.querySelectorAll('mark')) mark.replaceWith(mark.textContent!)
    this.article.normalize()
    this.filter()
  }

  private filter() {
    const scroll = this.topics.scrollTop
    this.topics.innerHTML = navigation(this.input.value)
    const current = this.history[this.current].id
    const active = this.topics.querySelector(
      `button[data-action="help/${current}"],button[data-action^="help/${current}#"]`,
    )
    active?.setAttribute('aria-current', 'page')
    this.topics.scrollTop = this.input.value ? 0 : scroll
    active?.scrollIntoView({ block: 'nearest' })
  }

  private keydown(e: KeyboardEvent) {
    if (e.isComposing) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      this.input.focus()
      this.input.select()
      return
    }
    if (e.key === 'Escape' && this.input.value) {
      e.preventDefault()
      this.input.value = ''
      this.queryChanged()
      this.input.focus()
      return
    }
    const fromInput = e.target === this.input
    if (!fromInput && !this.topics.contains(e.target as Node)) return
    const buttons = Array.from(this.topics.querySelectorAll('button'))
    if (fromInput && e.key === 'Enter') {
      e.preventDefault()
      buttons[0]?.click()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = buttons.indexOf(e.target as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : -1)
      if (next < 0) this.input.focus()
      else buttons[next]?.focus()
    }
  }
}
