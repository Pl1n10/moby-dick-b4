import { useSyncExternalStore } from 'react'

// Christmas dressing: a layer on top of the light/dark theme, not a third
// theme. On by itself from 1 December to 6 January, gone (toggle included)
// the rest of the year. Whoever does not want it turns it off from the
// header; the choice is per browser, like the changelog dot.
const STORAGE_KEY = 'kanbanops:xmas'

const now = new Date()
export const XMAS_SEASON = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6)

let enabled = XMAS_SEASON
try { if (localStorage.getItem(STORAGE_KEY) === 'off') enabled = false } catch { /* storage blocked: stays on */ }
const listeners = new Set()

// index.css keys the Christmas colors on <html data-xmas>.
function apply() {
  document.documentElement.toggleAttribute('data-xmas', enabled)
  listeners.forEach(fn => fn())
}
apply()

export function toggleXmas() {
  enabled = !enabled
  try { localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off') } catch { /* this tab only */ }
  apply()
}

export function useXmas() {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    () => enabled,
  )
}
