export type Detail = 'auto' | 'individual' | 'roads'

export function individual(zoom:number,detail:Detail) {
  return detail==='individual' || detail==='auto' && zoom*7>=.55
}

// Use the share of directional storage occupied by stationary vehicles.
// A single stop should not colour kilometres of nearly empty road.
export function corridorShade(queue:number,length:number,lanes:number) {
  const share=queue*7/(length*lanes)
  if(queue<2 || share<.04)return
  return share>.4?'#bd3a20':share>.18?'#da7027':'#d9a540'
}
