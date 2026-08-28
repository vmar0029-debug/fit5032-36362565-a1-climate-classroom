/**
 * Thin wrapper around localStorage.
 *
 * Private browsing and locked down devices can make localStorage throw on
 * access, so every call falls back to an in-memory map. The app keeps working
 * for the session either way.
 */
const memory = new Map()

function available() {
  try {
    const probe = '__cc_probe__'
    window.localStorage.setItem(probe, '1')
    window.localStorage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

const useBrowserStorage = typeof window !== 'undefined' && available()

export function load(key, fallback) {
  try {
    const raw = useBrowserStorage ? window.localStorage.getItem(key) : memory.get(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

export function save(key, value) {
  try {
    const raw = JSON.stringify(value)
    if (useBrowserStorage) window.localStorage.setItem(key, raw)
    else memory.set(key, raw)
  } catch {
    /* Saving is a convenience, never a requirement. */
  }
}

export function remove(key) {
  try {
    if (useBrowserStorage) window.localStorage.removeItem(key)
    else memory.delete(key)
  } catch {
    /* ignore */
  }
}
