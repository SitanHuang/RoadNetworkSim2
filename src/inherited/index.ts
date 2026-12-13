import type { Scenario } from '../city/prepare.ts'
import { river, railway, coast, belt } from './layouts.ts'
import { Survey, type Origin } from './survey.ts'

export const origins: Record<string, Origin> = { river, railway, coast, belt }

export function surveyTown(kind: string, seed: number) {
  const origin = origins[kind]
  const survey = new Survey(seed, origin.label)
  const notes = origin.build(survey)
  const { city } = survey
  for (const node of city.nodes) node.offset = survey.int(0, node.cycle - 1)
  return { city, ...notes }
}

export function inheritedScenario(key: string): Scenario {
  const [, kind, seed] = key.split('-')
  const { city } = surveyTown(kind, Number(seed))
  return { city, minutes: 30, market: 'city', ongoingProjects: true, scale: origins[kind].demand }
}
