// Public terrain API shared by the simulation, editor and save files.
export type { Extent, Paint, TerrainData } from './grid.ts'
export { dryConnection, grid, paint, raster, sample, visitWater } from './grid.ts'
export type { RoadProfile } from './profile.ts'
export { gradeAt, profile } from './profile.ts'
export { anchor, location, pointAt, radius } from './projection.ts'
