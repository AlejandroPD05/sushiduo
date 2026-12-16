/** Tipos del modelo de datos. Sin dependencias de Firebase. */

export type Seat = 'a' | 'b'
export const SEATS: readonly Seat[] = ['a', 'b']
export const otherSeat = (seat: Seat): Seat => (seat === 'a' ? 'b' : 'a')

export type Counts = Record<Seat, number>

export const AVATARS = ['nigiri', 'maki', 'ebi', 'tamago', 'onigiri', 'ikura', 'temaki', 'tako'] as const
export type AvatarId = (typeof AVATARS)[number]

export interface Member {
  seat: Seat
  name: string
  avatar: AvatarId
}

export interface Space<T = number> {
  memberUids: string[]
  members: Record<string, Member>
  activeCompetitionId: string | null
  /** El único que se puede reabrir. */
  lastFinishedId: string | null
  /** Caduca a las 48 horas de crearse. `null` cuando ya sois dos. */
  invite: { code: string; createdAt: T } | null
  createdAt: T
}

export type CompetitionStatus = 'active' | 'finished' | 'discarded'
export type Winner = Seat | 'tie'

export interface Result {
  winner: Winner
  diff: number
}

export interface Competition<T = number> {
  memberUids: string[]
  status: CompetitionStatus
  restaurant: string | null
  counts: Counts
  /** Sube en uno por cada lote aplicado: ordena respuestas y snapshots. */
  rev: number
  /** Número de operaciones registradas; da `seq` a la siguiente. */
  opCount: number
  /** De dónde partió el último lote. Solo lo usan las reglas, para comprobar cada operación. */
  batch: { seq: number; counts: Counts; at: T } | null
  /** Últimos identificadores procesados, para que el cliente no cuente dos veces lo pendiente. */
  recentOpIds: string[]
  result: Result | null
  startedAt: T
  startedBy: string
  finishedAt: T | null
  finishedBy: string | null
  /** Hora a la que se cerró antes de reabrirlo. */
  closedAt: T | null
  /** Quién envió el último lote, para no atribuir a la otra persona lo que contaste tú. */
  lastBy: string | null
}

export type OpInput =
  | { id: string; type: 'inc' | 'dec'; seat: Seat; clientAt: number }
  | { id: string; type: 'undo'; targetId: string; clientAt: number }

export type RejectReason = 'below-zero' | 'nothing-to-undo' | 'not-yours' | 'over-limit' | 'closed'

export interface OpRecord<T = number> {
  type: OpInput['type']
  seat: Seat | null
  targetId: string | null
  by: string
  delta: -1 | 0 | 1
  status: 'applied' | 'rejected'
  reason: RejectReason | null
  undoneBy: string | null
  /** Marcador resultante, para dibujar la comida sin recalcular. */
  after: Counts
  seq: number
  clientAt: number
  at: T
}
