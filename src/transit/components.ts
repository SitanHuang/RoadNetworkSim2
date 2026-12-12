import { esc, head, row } from '../ui/html.ts'

export const buttons = (...items: string[]) => `<div class="buttons">${items.join('')}</div>`
export const block = (title: string, content: string) =>
  `<div class="dock">${head(title, '')}${content}</div>`
export const ell = (text: string) => `<span class="ell" title="${esc(text)}">${esc(text)}</span>`
export function table(headings: string[], rows: string[][]) {
  return `<table><thead><tr>${headings.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
}

export const section = (...items: string[]) => '<section>' + items.join('') + '</section>'
export const paragraph = (text: string) => '<p>' + esc(text) + '</p>'
export const heading = (text: string) => '<h3>' + esc(text) + '</h3>'

export function values(pairs: [string, string | number][]) {
  return '<div class="values">' + pairs.map(([key, value]) => row(key, value)).join('') + '</div>'
}
