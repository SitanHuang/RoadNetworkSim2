import { emptyCity } from '../src/core/model.ts'
export function corridor() {
  const c = emptyCity()
  for (let i = 0; i < 4; i++) {
    c.nodes.push({
      id: c.next++,
      x: i * 400,
      y: 0,
      control: 'free',
      cycle: 80,
      split: 0.5,
      offset: 0,
      banned: [],
    })
  }
  for (let i = 0; i < 3; i++)
    c.roads.push({
      id: c.next++,
      a: i + 1,
      b: i + 2,
      points: c.nodes.slice(i, i + 2),
      kind: 'street',
      lanes: 1,
      speed: 40,
      oneWay: false,
      closed: false,
      bridge: false,
      name: 'Main',
    })
  for (const [x, use] of [
    [0, 'housing'],
    [1200, 'office'],
  ] as const)
    c.zones.push({
      id: c.next++,
      polygon: [
        { x, y: 10 },
        { x: x + 30, y: 40 },
        { x: x - 30, y: 40 },
      ],
      capacity: 6000,
      occupied: 5000,
      name: use,
      use,
    })
  return c
}
