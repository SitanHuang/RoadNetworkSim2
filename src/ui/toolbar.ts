import { editing } from '../transit/editor.ts'
import { btn, el, icon } from './html.ts'
import { isLandMetric } from './land/maps.ts'
import { tools, layers } from './view.ts'
import type { Tool } from './view.ts'
import type { Editor } from './editor.ts'

export const hints: Record<Tool, string> = {
  inspect: 'Click to inspect   ·   Drag to pan or move a junction   ·   Wheel to zoom',
  road: 'Click to build   ·   Shift locks angle   ·   Alt releases snap   ·   Right-click ends a road',
  zone: 'Click to assign land use   ·   Enter finishes a zone',
  districts: 'Select a district or draw a new boundary   ·   Enter applies   ·   Esc cancels',
  route: 'Choose two junctions to compare travel modes and costs',
  walk: 'Click a path or trace a walk   ·   Enter applies   ·   Right-click clears',
  transit: 'Add stops or select a line   ·   Enter saves   ·   Backspace removes the last stop',
  terrain: 'Download a region or draw a polygon   ·   Enter applies   ·   Right-click clears',
  measure: 'Click points to measure   ·   Right-click to clear',
  trace: 'Drag to position the image   ·   Middle-drag to pan',
  erase: 'Click a road or zone to remove it   ·   Ctrl + Z to undo',
  search: 'Find a road, zone or district by name',
}
const hotkeys: Record<string, Tool> = {
  v: 'inspect',
  r: 'road',
  z: 'zone',
  a: 'districts',
  d: 'erase',
  p: 'route',
  m: 'measure',
  i: 'trace',
  w: 'walk',
  u: 'transit',
  g: 'terrain',
}

export function initBar() {
  for (const i of document.querySelectorAll<HTMLElement>('[data-icon]'))
    i.innerHTML = icon(i.dataset.icon!)
  el('nav').innerHTML = Object.entries({
    city: 'City',
    region: 'Region',
    residents: 'Residents',
    events: 'Events',
    stats: 'Statistics',
    help: 'Help',
  })
    .map(([key, title]) =>
      btn(
        key,
        `<i>${icon(key)}</i>${title}`,
        '',
        key === 'help'
          ? 'Search the wiki · F1 for the current tool'
          : key === 'region'
            ? 'Region · Set demand and compare routes beyond the map'
            : title,
      ),
    )
    .join('')
  el('edit').innerHTML =
    btn('undo', icon('undo', 16), '', 'Undo (Ctrl+Z)') +
    btn('redo', icon('redo', 16), '', 'Redo (Ctrl+Y)')
  el('tools').innerHTML = Object.entries(tools)
    .map(([key, title]) => {
      const hot =
        Object.keys(hotkeys)
          .find((k) => hotkeys[k] === key)
          ?.toUpperCase() ?? 'Ctrl+F'
      const short: Record<string, string> = {
        inspect: 'Select',
        road: 'Road',
        zone: 'Zone',
        districts: 'Districts',
        erase: 'Erase',
        route: 'Route',
        measure: 'Measure',
        terrain: 'Terrain',
        walk: 'Walk',
        transit: 'Transit',
        trace: 'Trace',
        search: 'Find',
      }
      return (
        (key === 'route' ? '<div class="divider"></div>' : '') +
        btn(
          'tool/' + key,
          icon(key, 17) + '<span>' + short[key] + '</span>',
          '',
          title + ' (' + hot + ')',
        )
      )
    })
    .join('')
  el('layers').innerHTML = Object.entries(layers)
    .map(([k, l]) => btn('layer/' + k, l))
    .join('')
  el('zoom').innerHTML =
    btn('underground', icon('underground'), '', 'Toggle underground roads (H)') +
    btn('fit', icon('fit'), '', 'Fit map (F)') +
    btn('out', icon('minus'), '', 'Zoom out') +
    btn('in', icon('plus'), '', 'Zoom in')
}

function helpTopic(editor: Editor) {
  if (editor.v.roadEdit) return 'roads'
  if (editor.v.catchment) return 'access'
  const { tool, selection, layer } = editor.v
  if (tool === 'transit') {
    const tx = editing(editor.game)
    if (tx.draft)
      return tx.draft.guide !== undefined ||
        (tx.draft.mode !== 'bus' && tx.draft.stops.length >= 2 && tx.warning)
        ? 'rail'
        : 'lines'
    if (tx.stop || tx.placing || tx.page === 'stops') return 'stations'
    if (tx.page === 'matrix') return 'transfers'
    if (tx.section === 'edit') return 'schedule'
    if (tx.line || tx.run || tx.page === 'journeys') return 'riders'
    return 'transit'
  }
  if (tool === 'inspect') {
    if (layer === 'mobility' && (!selection || selection.type === 'zone')) return 'mobility'
    if (selection)
      return { node: 'junctions', road: 'traffic', car: 'vehicles', zone: 'town', walker: 'walk' }[
        selection.type
      ]
    if (editor.v.demandSector) return 'growth'
    if (layer === 'growth') return isLandMetric(editor.v.growthMetric) ? 'land' : 'growth'
    if (layer === 'zones') return 'town'
    if (layer !== 'network') return 'stats'
    return 'index'
  }
  return {
    road: 'roads',
    zone: 'town',
    districts: 'districts',
    erase: 'roads',
    route: 'route',
    measure: 'route',
    walk: 'walk',
    terrain: 'maps',
    trace: 'trace',
    search: 'controls',
  }[tool]
}

export function bindShortcuts(
  editor: Editor,
  dialog: HTMLDialogElement,
  execute: (command: string) => void,
  render: () => void,
) {
  const v = editor.v
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return
    const key = e.key.toLowerCase()
    if (key === 'f1' && !dialog.open) {
      e.preventDefault()
      execute('help/' + helpTopic(editor))
      return
    }
    if (v.laneEdit && !dialog.open) {
      if (key === 'escape') {
        e.preventDefault()
        execute('junction/lane-cancel')
        return
      }
      if (key === 'delete' || key === 'backspace') return
    }
    if (v.roadEdit && !dialog.open) {
      if (key === 'escape' || (key === 'enter' && e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        execute(key === 'escape' ? 'road-edit/cancel' : 'road-edit/apply')
        return
      }
      if (key === 'delete' || key === 'backspace') return
    }
    if (v.section && !dialog.open) {
      if (key === 'escape' || (key === 'enter' && !(e.target instanceof HTMLButtonElement))) {
        e.preventDefault()
        execute(key === 'escape' ? 'section/cancel' : 'section/apply')
        return
      }
      if (key === 'delete' || key === 'backspace') return
    }
    if (
      key === 'enter' &&
      v.tool === 'route' &&
      e.target instanceof HTMLInputElement &&
      e.target.id.startsWith('route-')
    ) {
      e.preventDefault()
      execute('replan')
      return
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
      if (key === 'enter' || key === 'escape') e.target.blur()
      return
    }
    if (dialog.open) {
      if (key === 'backspace' && !el('report-back').hidden) {
        e.preventDefault()
        execute('previous-report')
      }
      return
    }
    if (e.ctrlKey || e.metaKey) {
      const cmd: Record<string, string> = {
        s: e.shiftKey ? 'files/named' : 'save',
        z: e.shiftKey ? 'redo' : 'undo',
        y: 'redo',
        f: 'tool/search',
        o: 'open',
      }
      if (cmd[key]) {
        e.preventDefault()
        execute(cmd[key])
      }
      return
    }
    if (key === ' ') {
      e.preventDefault()
      if (!e.repeat) execute('pause')
      return
    }
    if (key === 'backspace' && !el('inspection-back').hidden) {
      e.preventDefault()
      editor.back()
      return
    }
    if (v.tool === 'districts') {
      const shortcut: Record<string, string> = {
        enter: 'apply',
        escape: 'cancel',
        backspace: 'undo',
        delete: 'delete',
      }
      if (
        v.boundary &&
        shortcut[key] &&
        !(key === 'enter' && e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault()
        execute('district/' + shortcut[key])
        return
      }
      if (!v.boundary && v.district && (key === 'escape' || key === 'backspace')) {
        e.preventDefault()
        execute('district/list')
        return
      }
    }
    if (v.tool === 'transit' && (key === 'backspace' || key === 'enter')) {
      e.preventDefault()
      execute(key === 'enter' ? 'tx/save' : 'tx/back')
      return
    }
    if (v.stationWalk && key === 'escape') {
      e.preventDefault()
      if (v.points.length) execute('walk/clear')
      else execute(v.tool === 'walk' ? 'study/return' : 'study/close')
      return
    }
    if (v.timeline !== undefined && v.tool === 'inspect' && ['escape', 'delete'].includes(key)) {
      e.preventDefault()
      if (key === 'escape') execute('timeline/close')
      return
    }
    if (v.catchment && ['escape', 'backspace', 'delete'].includes(key)) {
      e.preventDefault()
      if (key !== 'delete') execute('reach/close')
      return
    }
    if (key === 'escape') {
      editor.tool(v.points.length ? v.tool : 'inspect')
      return
    }
    if (key === 'enter' && v.points.length) {
      e.preventDefault()
      execute(v.tool === 'terrain' || v.tool === 'walk' ? v.tool + '/apply' : 'finish')
      return
    }
    if (key === 'backspace' && v.points.length) {
      e.preventDefault()
      v.points.pop()
      render()
      return
    }
    if (key === 'delete') execute('remove')
    if (key === 'f') execute('fit')
    if (key === 't') execute(v.layer === 'speed' ? 'layer/network' : 'layer/speed')
    if (key === '[' || key === ']') execute(key === ']' ? 'shift/1' : 'shift/-1')
    if (key === 'h' && !e.repeat && !e.altKey) execute('underground')
    if ((key === 'b' || key === 'n') && v.tool === 'road' && !e.repeat) {
      const field = key === 'b' ? 'bridge' : 'tunnel'
      editor.change(field, !v[field])
    }
    if (key === 'c' && v.tool === 'road')
      execute(
        'shape/' +
          ({ line: 'curve', curve: 'arc', arc: 'line' } as Record<string, string>)[v.shape],
      )
    if (hotkeys[key]) editor.tool(hotkeys[key])
  })
}
