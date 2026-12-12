import { Game } from './game.ts'

// Only the selected checkpoint is expanded. The other saves remain compressed
// in inert script elements so the same file also works over file://.
async function decompress<T>(data: string): Promise<T> {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
  const decoded = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(decoded).json()
}

type Save = ReturnType<Game['save']>
type DemandRows = NonNullable<NonNullable<Save['roadHistory']>['demand']>
export async function checkpoint(data: string, parts: string[] = []) {
  const [save, ...rows] = await Promise.all([
    decompress<Save>(data),
    ...parts.map((part) => decompress<DemandRows>(part)),
  ] as const)
  if (rows.length) save.roadHistory!.demand = rows.flat()
  return Game.load(save)
}
