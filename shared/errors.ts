export type AppErrorCode =
  | 'signed-out'
  | 'invalid-input'
  | 'no-space'
  | 'already-in-space'
  | 'invite-invalid'
  | 'invite-own'
  | 'space-full'
  | 'partner-missing'
  | 'already-active'
  | 'not-found'
  | 'counts-changed'
  | 'not-reopenable'

/** Motivo conocido por el que no se puede hacer lo pedido. */
export class AppError extends Error {
  readonly code: AppErrorCode
  constructor(code: AppErrorCode) {
    super(code)
    this.code = code
  }
}
