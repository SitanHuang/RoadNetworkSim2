import { Game } from '../city/game.ts'
import type { Scenario } from '../city/prepare.ts'
import type { Request } from './worker.ts'

declare const workerSource: string

export function startWorker() {
  const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
  try {
    return new Worker(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function populate(
  scenario: Scenario,
  dialog: HTMLDialogElement,
  progress: (minute: number) => void,
) {
  const worker = startWorker()
  const listeners = new AbortController()
  try {
    const state = await new Promise<ReturnType<Game['save']> | undefined>((resolve, reject) => {
      dialog.addEventListener('close', () => resolve(undefined), { signal: listeners.signal })
      worker.onerror = (event) => reject(new Error(event.message))
      worker.onmessage = ({ data }) => {
        if (data.type === 'progress') progress(data.minute)
        else resolve(data.state)
      }
      worker.postMessage({ type: 'prepare', scenario } satisfies Request)
    })
    if (state) return Game.load(state)
  } finally {
    listeners.abort()
    worker.terminate()
  }
}
