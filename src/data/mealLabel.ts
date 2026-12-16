import type { Seat } from '../../shared/types'
import { composeLabel, type LabelArt } from '../art/compose'
import { formatDay, formatShort } from '../lib/format'
import type { Meal } from './history'
import type { Couple } from './session'

export const seatNames = (couple: Couple): Record<Seat, string> => ({
  a: couple.bySeat.a?.name ?? '—',
  b: couple.bySeat.b?.name ?? '—',
})

export function mealLabel(meal: Pick<Meal, 'id' | 'counts' | 'result' | 'restaurant' | 'finishedAt'>, names: Record<Seat, string>): LabelArt {
  return composeLabel({
    id: meal.id,
    counts: meal.counts,
    winner: meal.result?.winner ?? 'tie',
    restaurant: meal.restaurant,
    date: formatShort(meal.finishedAt),
    names,
  })
}

export function describeMeal(meal: Pick<Meal, 'counts' | 'result' | 'restaurant' | 'finishedAt'>, names: Record<Seat, string>): string {
  const { winner, diff } = meal.result!
  const outcome = winner === 'tie' ? 'Empate' : `Gana ${names[winner]} por ${diff}`
  const place = meal.restaurant ? `, ${meal.restaurant}` : ''
  return `${formatDay(meal.finishedAt)}${place}. ${names.a} ${meal.counts.a}, ${names.b} ${meal.counts.b}. ${outcome}.`
}
