import { createContext, use } from 'react'
import type { Couple } from './session'

export const CoupleContext = createContext<Couple | null>(null)

export function useCouple(): Couple {
  const couple = use(CoupleContext)
  if (!couple) throw new Error('useCouple fuera del espacio')
  return couple
}
