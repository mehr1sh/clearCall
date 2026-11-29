import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Android back-button handlers. The most recently mounted handler runs first; returning
 * true means it handled the press. App.tsx falls back to its own navigation otherwise.
 */
const handlers: (() => boolean)[] = []

export function runBackHandlers(): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i]()) return true
  return false
}

export function useBackHandler(fn: () => boolean) {
  const ref = useRef(fn)
  useLayoutEffect(() => { ref.current = fn })
  useEffect(() => {
    const h = () => ref.current()
    handlers.push(h)
    return () => { handlers.splice(handlers.indexOf(h), 1) }
  }, [])
}
