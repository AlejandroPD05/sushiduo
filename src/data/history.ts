import { collection, doc, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import type { Competition, OpRecord } from '../../shared/types'
import { getBackend } from '../firebase/app'
import { createStore } from '../lib/store'
import { plain } from './convert'

export type Meal = Competition & { id: string; finishedAt: number }

export type Loadable<T> = { status: 'loading' } | { status: 'offline' } | { status: 'error' } | { status: 'ready'; data: T }

/** Todos los encuentros terminados, del más reciente al más antiguo. Alimenta recuerdos y estadísticas. */
export const meals = createStore<Loadable<Meal[]>>({ status: 'loading' })

export function watchMeals(spaceId: string): () => void {
  const finished = query(
    collection(getBackend().db, 'spaces', spaceId, 'competitions'),
    where('status', '==', 'finished'),
    orderBy('finishedAt', 'desc'),
  )
  let timer = 0
  const stop = onSnapshot(
    finished,
    { includeMetadataChanges: true },
    (snap) => {
      window.clearTimeout(timer)
      // Una caché vacía no significa que no haya recuerdos. Se da un margen: casi siempre llega enseguida la respuesta.
      if (snap.empty && snap.metadata.fromCache) {
        timer = window.setTimeout(() => meals.set((now) => (now.status === 'loading' ? { status: 'offline' } : now)), 2000)
        return
      }
      meals.set({ status: 'ready', data: snap.docs.map((d) => ({ ...plain<Meal>(d.data()), id: d.id })) })
    },
    () => meals.set({ status: 'error' }),
  )
  return () => {
    window.clearTimeout(timer)
    stop()
    meals.set({ status: 'loading' })
  }
}

/** Se monta con `key` por duelo: cada id empieza de cero. */
export function useCompetition(spaceId: string, id: string): Loadable<Competition | null> {
  const [state, setState] = useState<Loadable<Competition | null>>({ status: 'loading' })
  useEffect(() => {
    return onSnapshot(
      doc(getBackend().db, 'spaces', spaceId, 'competitions', id),
      { includeMetadataChanges: true },
      (snap) => {
        const data = snap.data()
        if (!data && snap.metadata.fromCache) return setState((now) => (now.status === 'ready' ? now : { status: 'offline' }))
        const next = data ? plain<Competition>(data) : null
        // Un cambio solo de metadatos no debe volver a dibujar la etiqueta.
        setState((now) => (now.status === 'ready' && JSON.stringify(now.data) === JSON.stringify(next) ? now : { status: 'ready', data: next }))
      },
      () => setState({ status: 'error' }),
    )
  }, [spaceId, id])
  return state
}

export type LoggedOp = OpRecord & { id: string }

export function useOps(spaceId: string, competitionId: string): Loadable<LoggedOp[]> {
  const [state, setState] = useState<Loadable<LoggedOp[]>>({ status: 'loading' })
  useEffect(() => {
    return onSnapshot(
      query(collection(getBackend().db, 'spaces', spaceId, 'competitions', competitionId, 'ops'), orderBy('seq')),
      (snap) => setState({ status: 'ready', data: snap.docs.map((d) => ({ ...plain<OpRecord>(d.data()), id: d.id })) }),
      () => setState({ status: 'error' }),
    )
  }, [spaceId, competitionId])
  return state
}
