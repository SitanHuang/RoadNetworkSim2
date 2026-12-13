const paths: Record<string, string> = {
  residents:
    'M12 8a3.5 3.5 0 1 1 -7 0a3.5 3.5 0 0 1 7 0M2 20v-2a6.5 5 0 0 1 13 0v2M16 5a3 3 0 0 1 0 6M17 14a5 4 0 0 1 5 4v2',
  files: 'M2 6h8l2 2h10l-3 12H3zM3 9V4h6l2 2',
  expand: 'M14 4h6v6M20 4l-7 7M4 14v6h6M4 20l7-7',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M6 18L18 6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  inspect: 'M5 3l15 9-7 1-3 7z',
  road: 'M8 3L4 21M16 3l4 18M12 4v3m0 4v3m0 4v2',
  zone: 'M3 7l10-4 8 5v10l-11 3-7-5zM3 7l7 5 11-4M10 12v9',
  districts: 'M3 6l10-3 8 6-3 11-12 1zM13 3l-2 10-5 8m5-8 9-1',
  erase: 'M5 17l-2-2 11-12 7 7-10 11H9zM8 10l7 7M11 21h10',
  undo: 'M9 5l-6 6 6 6M4 11h10q6 0 6 7v1',
  redo: 'M15 5l6 6-6 6M20 11H10q-6 0-6 7v1',
  underground: 'M3 20h18M5 20v-8a7 7 0 0 1 14 0v8M9 20v-8a3 3 0 0 1 6 0v8',
  fit: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6M10 10h4v4h-4z',
  walk: 'M14 4a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M5 12l3-5h5l3 5h4M13 7l-3 7 5 3v5M10 14l-2 5-4 2',
  transit: 'M5 15V6Q5 3 12 3T19 6v9q0 3-3 3H8q-3 0-3-3M5 11h14M8 14h1m6 0h1M9 18l-3 3m9-3 3 3',
  terrain: 'M2 19L10 4l5 9 3-5 5 11zM7 10l3 2 3-2',
  trace: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15 8h1',
  stats: 'M3 3v18h18M7 16v-5M12 16V5M17 16V8',
  city: 'M2 21h20M4 21V9h7v12M11 9V3h9v18M7 13h1m-1 4h1m7-10h1m-1 4h1m-1 4h1',
  region: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
  events: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 15h3m3 0h2',
  save: 'M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-7h10v7',
  help: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17h.1',
  pause: 'M8 5v14M16 5v14',
  play: 'M6 4v16l13-8z',
  more: 'M4 5l7 7-7 7m10-14 7 7-7 7',
  locate: 'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  measure: 'M3 16L16 3l5 5L8 21zM6 13l2 2M10 9l2 2M14 5l2 2',
  route:
    'M5 16a3 3 0 1 0 0 6 3 3 0 1 0 0-6M19 2a3 3 0 1 0 0 6 3 3 0 1 0 0-6M5 16q0-4 4-4h6q4 0 4-4',
  next: 'M8 5l7 7-7 7',
  curve: 'M3 19Q3 4 21 4M3 16v5M18 4h4',
  straight: 'M4 19L20 5M3 18v2h2M19 4h2v2',
}

export const el = (id: string) => document.getElementById(id)!
export function esc(s: unknown) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
export function icon(key: string, size = 17) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="${key === 'pause' ? 4 : 1.75}" fill="${key === 'play' ? 'currentColor' : 'none'}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`
}
export function btn(action: string, label: string, style = '', hint = '') {
  return `<button data-action="${action}" class="${style}" ${hint ? `title="${esc(hint)}" aria-label="${esc(hint)}"` : ''}>${label}</button>`
}
export function head(title: string, action = 'inspect') {
  return `<div class="head"><h1>${esc(title)}</h1>${action ? btn(action, icon('close'), 'clear', 'Close') : ''}</div>`
}
export function row(key: string, value: string | number) {
  return `<div class="row"><span>${key}</span><span>${value}</span></div>`
}
export function metric(label: string, value: string | number, unit = '', extra = '') {
  return `<div class="metric"><span>${label}</span><b>${value}</b>${unit ? `<small>${unit}</small>` : ''}${extra}</div>`
}
export function input(key: string, label: string, value: string | number | boolean, attrs = '') {
  const type =
    typeof value === 'boolean' ? 'checkbox' : typeof value === 'number' ? 'number' : 'text'
  return `<label class="row"><span>${label}</span><input data-field="${key}" type="${type}" ${type === 'checkbox' ? (value ? 'checked' : '') : `value="${esc(value)}"`} ${attrs}></label>`
}
export function select(
  key: string,
  label: string,
  value: string | number,
  options: Record<string, string>,
) {
  const field = `<select data-field="${key}" aria-label="${label || key}">${Object.entries(options)
    .map(
      ([k, v]) =>
        `<option value="${k}" ${k === String(value) ? 'selected' : ''}>${esc(v)}</option>`,
    )
    .join('')}</select>`
  return label ? `<label class="row"><span>${label}</span>${field}</label>` : field
}
export function tabs(key: string, options: Record<string, string>, active: string) {
  return `<div class="tabs">${Object.entries(options)
    .map(([k, v]) => btn(key + '/' + k, v, active === k ? 'on' : ''))
    .join('')}</div>`
}
export const num = (n: number) => Math.round(n).toLocaleString('en-US')
export function clock(time: number) {
  return [Math.floor(time / 3600) % 24, Math.floor(time / 60) % 60]
    .map((x) => String(x).padStart(2, '0'))
    .join(':')
}
export const metres = (d: number) =>
  d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(2) + ' km'
let timer = 0
export function notify(text: string) {
  el('notice').textContent = text
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    el('notice').textContent = ''
  }, 4000)
}
export function report(error: unknown) {
  console.error(error)
  notify(error instanceof Error ? error.message : String(error))
}
