export const themes = { system: 'Follow system', light: 'Light', dark: 'Dark' }
export type Theme = keyof typeof themes

export class Appearance {
  choice: Theme

  constructor(saved: string | null) {
    this.choice = (saved ?? 'system') as Theme
  }

  palette(systemDark: boolean) {
    if (this.choice === 'system') return systemDark ? 'dark' : 'light'
    return this.choice
  }
}
