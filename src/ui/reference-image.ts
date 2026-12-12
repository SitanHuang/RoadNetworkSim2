import type { Underlay } from '../city/game.ts'
import type { View } from './view.ts'

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export async function referenceImage(file: File, view: View): Promise<Underlay> {
  const image = new Image()
  image.src = await readImage(file)
  await image.decode()
  const width = (view.width * 0.88) / view.zoom
  const height = (width * image.naturalHeight) / image.naturalWidth
  return { src: image.src, width, opacity: 0.5, x: view.x - width / 2, y: view.y - height / 2 }
}
