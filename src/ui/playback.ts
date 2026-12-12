import { btn, icon, el } from './html.ts'

const rates = [1, 2, 5, 10, 20, 60, 120, 300]

export class Playback {
  paused = false
  speed = 5
  private start = 0
  private simulationStart = 0

  toggle(time: number) {
    this.paused = !this.paused
    this.refresh(time)
  }

  shift(delta: number, time: number) {
    const i = rates.indexOf(this.speed) + delta
    this.select(rates[Math.max(0, Math.min(rates.length - 1, i))], time)
  }

  select(rate: number, time: number) {
    this.speed = rate
    this.paused = false
    this.refresh(time)
  }

  refresh(time: number) {
    const toggle = btn(
      'pause',
      icon(this.paused ? 'play' : 'pause'),
      this.paused ? 'on' : '',
      this.paused ? 'Play (Space)' : 'Pause (Space)',
    )
    const presets = rates.map((rate) => {
      const active = rate === this.speed && !this.paused
      const label =
        rate === 1 ? 'Resume in real time' : 'Resume at ' + rate + ' simulated seconds per second'
      return btn('rate/' + rate, rate + '×', active ? 'on' : '', label)
    })
    el('transport').innerHTML = toggle + presets.join('')
    this.start = performance.now()
    this.simulationStart = time
    el('pace').classList.remove('bad')
    el('pace').textContent = this.paused ? 'Paused' : ''
  }

  measure(now: number, time: number) {
    const elapsed = now - this.start
    if (this.paused || elapsed < 4000) return
    const actual = (1000 * (time - this.simulationStart)) / elapsed
    el('pace').textContent = actual.toFixed(actual < 10 ? 1 : 0) + '×'
    el('pace').classList.toggle('bad', actual < this.speed * 0.8)
    this.start = now
    this.simulationStart = time
  }
}
