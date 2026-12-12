import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

const bundle = await build({
  entryPoints: ['src/main.ts'],
  bundle: true, write: false, minify: true, target: 'es2022', charset: 'utf8'
})
const html = await readFile('src/index.html', 'utf8')
const css = await readFile('src/ui/style.css', 'utf8')
await writeFile('index.html', html.replace('/* styles */', () => css)
  .replace('/* app */', () => bundle.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')))
