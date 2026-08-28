/**
 * Security helpers (BR C.4).
 *
 * Vue escapes everything rendered with {{ }}, so the app is not vulnerable to
 * XSS through normal interpolation. The functions here defend the layer below
 * that: what actually gets written into storage. If a malicious string never
 * enters the data, it cannot be rendered by any future template, including one
 * written by someone who reaches for v-html without thinking.
 */

/** Characters that carry meaning in HTML, replaced with their entities. */
const ENTITIES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ENTITIES[char])
}

/**
 * Cleans a string on its way into storage.
 *
 * Strips anything that looks like a tag, removes control characters, collapses
 * runs of whitespace and enforces a hard length cap so a single field cannot be
 * used to exhaust storage.
 */
export function sanitiseText(value, maxLength = 500) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

/**
 * Hashes a password with SHA-256 and a per-user random salt.
 *
 * This is a client side only application, so there is no server to hold a
 * secret and no way to run a slow hash like bcrypt or Argon2 safely in the
 * browser. SHA-256 with a salt is therefore a demonstration of the principle
 * (never store a password in readable form, never reuse a hash across users)
 * rather than production grade credential storage. A real deployment would
 * hash on the server with a purpose built algorithm.
 */
export async function hashPassword(password, salt) {
  const encoder = new TextEncoder()
  const data = encoder.encode(`${salt}:${password}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function createSalt() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Constant time string comparison, so a wrong password cannot be timed. */
export function safeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
