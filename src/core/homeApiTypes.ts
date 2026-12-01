/** Patch action of a planned fix, text by Claude, untrusted */
export interface HomeAction {
  decisionId: number
  action: string
}

/** Answer of GET /api/home */
export interface HomeResponse {
  actions: HomeAction[] // newest decisions first, at most MAX_HOME_ACTIONS
}

export const MAX_HOME_ACTIONS = 2000
