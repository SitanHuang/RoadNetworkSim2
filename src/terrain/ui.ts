import type { Game } from '../city/game.ts'
import type { View } from '../ui/view.ts'
import { notify } from '../ui/html.ts'
import { field, presets, rememberFields, terrainState, value } from './forms.ts'
import { downloadTerrain, importTerrain, region } from './import.ts'
import { anchor, paint, pointAt, sample } from './model.ts'
import type { TerrainData } from './model.ts'
import { panel, progress } from './panel.ts'

export { profileChart, roadReadout, terrainReadout } from './readouts.ts'

export function terrainPanel(game: Game, v: View) {
  const state = terrainState(game)
  rememberFields(state)
  return panel(state, v)
}

let jobId = 0

// Downloads may finish after a tool change or an undo. Only replace the
// terrain if the same region and download panel are still active.
async function download(
  game: Game,
  v: View,
  render: () => void,
  install: (map: TerrainData) => void,
) {
  const state = terrainState(game),
    previous = state.map
  const point = { lat: value('lat'), lon: value('lon') }
  const plan = region(point, value('size') * 1000)
  const job = {
    id: ++jobId,
    controller: new AbortController(),
    done: 0,
    total: plan.tiles.length * 2,
  }
  state.job = job
  render()
  const progressNode = () => document.querySelector(`[data-job="${job.id}"]`)
  try {
    const next = await downloadTerrain(plan, { x: v.x, y: v.y }, job.controller, (done, total) => {
      job.done = done
      job.total = total
      const node = progressNode()
      if (node) node.innerHTML = progress(job)
    })
    if (state.job !== job) return
    if (progressNode() && game.city.terrain === previous) {
      install(next)
      notify('Terrain added. Save the city for offline use.')
    } else state.ready = next
  } catch (error) {
    if (state.job !== job) return
    state.error =
      (error instanceof Error ? error.message : String(error)) +
      ' Terrain was kept. Check the connection or import local images.'
    throw error
  } finally {
    if (state.job === job) {
      state.job = undefined
      if (progressNode()) render()
    }
  }
}

function fit(map: TerrainData, v: View) {
  const w = map.cols * map.cell,
    h = map.rows * map.cell
  v.zoom = Math.max(0.003, Math.min(16, (v.width - 100) / w, (v.height - 100) / h))
  v.center({ x: map.x + w / 2, y: map.y + h / 2 })
}

export async function terrainAction(arg: string, game: Game, v: View, render: () => void) {
  const state = terrainState(game),
    map = state.map
  state.error = undefined
  if (arg === 'apply' && state.mode === 'align' && map?.location) arg = 'tie'
  function install(next?: TerrainData, zoom = false) {
    game.edit((city) => {
      city.terrain = next
    })
    v.points = []
    v.dirty = true
    if (next && zoom) fit(next, v)
  }
  switch (arg) {
    case 'world':
    case 'image':
    case 'flat':
    case 'edit':
    case 'align':
      state.mode = arg
      v.points = []
      break
    case 'water':
    case 'land':
    case 'level':
      state.tool = arg
      break
    case 'back':
      v.points.pop()
      break
    case 'clear':
      v.points = []
      break
    case 'fit':
      fit(map!, v)
      break
    case 'remove':
      install()
      break
    case 'apply':
      if (!map || state.mode !== 'edit' || state.job)
        throw new Error('Choose Edit on a terrain layer first.')
      if (v.points.length < 3) throw new Error('Choose at least three polygon corners.')
      if (state.tool === 'level') state.level = value('level')
      install(paint(map, v.points, state.tool, state.level))
      break
    case 'centre': {
      const width = value('width')
      field('x').value = (v.x - width / 2).toFixed(2)
      field('y').value = (v.y - (width * map!.rows) / map!.cols / 2).toFixed(2)
      return
    }
    case 'alignMap':
      install({ ...map!, x: value('x'), y: value('y'), cell: value('width') / map!.cols })
      break
    case 'locate':
    case 'tie': {
      const geo = { lat: value('tieLat'), lon: value('tieLon') }
      if (arg === 'locate') {
        const point = pointAt(map!, geo)
        if (!sample(map, point))
          throw new Error('These coordinates are outside the terrain region.')
        v.center(point)
        v.zoom = Math.max(0.5, v.zoom)
      } else {
        const p = v.points.at(-1)
        if (!p) throw new Error('Choose a landmark on the map first.')
        install(anchor(map!, geo, p))
        notify('Terrain aligned to the selected point.')
      }
      break
    }
    case 'display':
      install({ ...map!, relief: value('relief') / 100, contour: Number(field('contour').value) })
      break
    case 'preset': {
      const [lat, lon] = presets[field('place').value]
      Object.assign(state.world, { lat, lon })
      field('lat').value = String(lat)
      field('lon').value = String(lon)
      return
    }
    case 'create': {
      const height = field('height')?.files?.[0],
        mask = field('mask')?.files?.[0]
      if (state.mode === 'image' && !height && !mask)
        throw new Error('Choose a height map or a water mask.')
      const centre = { x: v.x, y: v.y }
      install(
        await importTerrain(
          centre,
          value('size') * 1000,
          value('min'),
          state.mode === 'image' ? value('max') : 0,
          height,
          mask,
        ),
        true,
      )
      break
    }
    case 'cancel':
      state.job?.controller.abort()
      state.job = undefined
      break
    case 'place':
      install(state.ready, true)
      state.ready = undefined
      break
    case 'discard':
      state.ready = undefined
      break
    case 'download':
      return download(game, v, render, (next) => install(next, true))
  }
  render()
}
