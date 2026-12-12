export type Detail = 'auto' | 'individual' | 'roads'

export function individual(zoom:number,detail:Detail) {
  return detail==='individual' || detail==='auto' && zoom*7>=1.4
}

// Use the share of directional storage occupied by stationary vehicles.
// A single stop should not colour kilometres of nearly empty road.
export function corridorShade(queue:number,length:number,lanes:number,occupied=queue*7) {
  const share=occupied/(length*lanes)
  if(queue<2 || share<.04)return
  return share>.4?'#bd3a20':share>.18?'#da7027':'#d9a540'
}
