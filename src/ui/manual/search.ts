export type Pages = Record<string, [title: string, html: string]>

const ignored = new Set(
  'a an and are for how i in is of on or the to vs what do can my like between difference differences versus other want'.split(
    ' ',
  ),
)

export function fold(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

export function terms(query: string) {
  const words =
    fold(query)
      .replace(/\bfind out\b/g, '')
      .match(/[\p{L}\p{N}]+(?:\+[\p{L}\p{N}]+)*/gu) ?? []
  return [
    ...new Set(
      words
        .filter((w) => !ignored.has(w))
        .map((w) => (w.length > 4 ? w.replace(/(?<!s)s$/, '') : w)),
    ),
  ]
}

// The articles are static HTML. A section number is also the ordinal of its
// h3 in the rendered article, with zero reserved for the introduction.
function plain(html: string) {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replaceAll('&amp;', '&')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildIndex(pages: Pages) {
  return Object.entries(pages).map(([id, [title, body]]) => {
    const sections = body.split('<h3>').map((part, section) => {
      const text = plain(part)
      const heading = section ? fold(plain(part.split('</h3>')[0])) : ''
      const labels = Array.from(part.matchAll(/<b>(.*?)<\/b>|<tr><td>(.*?)<\/td>/g), (m) =>
        fold(plain(m[1] ?? m[2])),
      )
      const phrases = [heading, ...labels].map((value) => terms(value).join(' '))
      return { section, heading, text, labels, phrases, content: fold(text) }
    })
    return { id, title: fold(title), sections }
  })
}

function excerpt(text: string, offset: number) {
  const start = Math.max(0, text.lastIndexOf(' ', offset - 22) + 1)
  return (start ? '…' : '') + text.slice(start, start + 99) + (text.length > start + 99 ? '…' : '')
}

export function searchIndex(index: ReturnType<typeof buildIndex>, query: string) {
  const words = terms(query)
  if (!words.length) return []
  const results = []
  for (const { id, title, sections } of index) {
    const rest = words.filter((w) => !title.includes(w))
    if (rest.some((w) => !sections.some((s) => s.content.includes(w)))) continue
    const score = (s: (typeof sections)[number]) => {
      let total = words.length > 1 && s.phrases.some((p) => p.includes(words.join(' '))) ? 6 : 0
      for (const word of words) {
        if (s.heading.includes(word)) total += 4
        else if (s.labels.some((label) => label.includes(word))) total += 3
        else if (s.content.includes(word)) total++
      }
      return total
    }
    const best = sections.reduce((a, b) => (score(b) > score(a) ? b : a))
    const phrase = best.content.indexOf(words.join(' '))
    const offset =
      phrase >= 0
        ? phrase
        : Math.min(...words.map((w) => best.content.indexOf(w)).filter((n) => n >= 0))
    results.push({
      id,
      section: rest.length ? best.section : 0,
      score: 5 * (words.length - rest.length) + score(best),
      excerpt: excerpt(best.text, Number.isFinite(offset) ? offset : 0),
    })
  }
  return results.sort((a, b) => b.score - a.score)
}
