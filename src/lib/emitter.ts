export function createEmitter<T>() {
  const listeners = new Set<(event: T) => void>()
  return {
    emit: (event: T) => listeners.forEach((listener) => listener(event)),
    on(listener: (event: T) => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
