import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

const worker = await build({
  entryPoints: ['src/runtime/worker.ts'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  charset: 'utf8',
})
const bundle = await build({
  define: { workerSource: JSON.stringify(worker.outputFiles[0].text) },
  entryPoints: ['src/main.ts'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  charset: 'utf8',
})
const html = await readFile('src/index.html', 'utf8')
const checkpoints = await Promise.all(
  ['noon', 'rush', 'match', 'demand-noon', 'demand-rush', 'demand-match'].map(async (id) => {
    const data = await readFile('src/presets/chicago-' + id + '.json.gz', 'base64')
    return `<script id="chicago-${id}" type="application/octet-stream">${data}</script>`
  }),
)
const styles = [
  'src/ui/style.css',
  'src/ui/inspection.css',
  'src/ui/floating/style.css',
  'src/ui/saves/style.css',
  'src/ui/mobility/style.css',
  'src/ui/districts/style.css',
  'src/events/style.css',
  'src/region/style.css',
  'src/ui/roads/style.css',
  'src/ui/roads/corridor.css',
  'src/transit/matrix.css',
  'src/transit/line-panel.css',
]
const css = (await Promise.all(styles.map((path) => readFile(path, 'utf8')))).join('\n')
await writeFile(
  process.argv[2] ?? 'index.html',
  html
    .replace('<!-- checkpoints -->', () => checkpoints.join('\n'))
    .replace('/* styles */', () => css)
    .replace('/* app */', () => bundle.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')),
)
