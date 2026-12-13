export interface Market {
  id: number
  name: string
  profile: 'commuter' | 'intercity'
  /** Potential daily trips in the morning direction. Each has a matching reverse demand. */
  inbound: number
  outbound: number
  links: MarketLink[]
}

export interface MarketLink {
  id: number
  kind: 'road' | 'rail' | 'metro' | 'air'
  /** Junction, line or airport district ID. */
  ref: number
  /** Rail or metro boundary platform. */
  stop?: number
  /** Generalised minutes outside the map, including terminal time. */
  minutes: number
  /** Flight seats per direction per day. */
  seats?: number
}

export interface MarketFlow {
  inbound: number
  outbound: number
  transit: number
  completed: number
  cost: number
}

export interface MarketReport {
  since: number
  requests: number
  unavailable: number
  full: number
  links: Record<number, MarketFlow>
}
