import type { AvatarId, Counts, OpInput, RejectReason, Result } from './types'

/** Las escrituras de la app: nombre → [entrada, salida]. Las implementa `src/firebase/writes.ts`. */
export interface Api {
  createSpace: [{ name: string; avatar: AvatarId }, { spaceId: string }]
  joinSpace: [{ code: string; name: string; avatar: AvatarId }, { spaceId: string }]
  renewInvite: [Record<string, never>, { code: string }]
  updateProfile: [{ name: string; avatar: AvatarId }, { ok: true }]
  startCompetition: [{ id: string; restaurant: string | null }, { competitionId: string }]
  setRestaurant: [{ competitionId: string; restaurant: string | null }, { ok: true }]
  applyOps: [{ competitionId: string; ops: OpInput[] }, ApplyOpsResult]
  finishCompetition: [{ competitionId: string; expected: Counts }, { discarded: boolean; result: Result | null }]
  reopenCompetition: [{ competitionId: string }, { ok: true }]
}

export interface ApplyOpsResult {
  counts: Counts
  rev: number
  /** Todo lo reciente que ya incluye `counts`, también lo que llegó por otra pestaña. */
  recentOpIds: string[]
  outcomes: { id: string; status: 'applied' | 'rejected'; reason: RejectReason | null }[]
}
