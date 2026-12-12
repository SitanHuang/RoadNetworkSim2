import type { Line } from './model.ts'

const tones = {
  bus: ['#9b4e20', '#994331', '#92561a'],
  metro: ['#116394', '#1f4f84', '#177390'],
  rail: ['#176558', '#276246', '#326652'],
}

export function colour(line: Pick<Line, 'id' | 'mode' | 'color'>) {
  // Imported files supply this value to both canvas and inline CSS.
  if (line.color && /^#[0-9a-f]{6}$/i.test(line.color)) return line.color
  return tones[line.mode][line.id % 3]
}
