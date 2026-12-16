import type { Counts, Result } from './types'

export function decideResult({ a, b }: Counts): Result {
  return { winner: a === b ? 'tie' : a > b ? 'a' : 'b', diff: Math.abs(a - b) }
}
