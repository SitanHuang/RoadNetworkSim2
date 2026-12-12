import { Game } from './game.ts'

// Only the selected checkpoint is expanded. The other saves remain compressed
// in inert script elements so the same file also works over file://.
export async function checkpoint(data: string) {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
  const decoded = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return Game.load(await new Response(decoded).json())
}
