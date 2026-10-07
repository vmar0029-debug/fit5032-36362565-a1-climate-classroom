/**
 * Security helpers (BR C.4).
 *
 * Vue escapes everything rendered with {{ }}, so the app is not vulnerable to
 * XSS through normal interpolation. The functions here defend the layer below
 * that: what actually gets written into Firestore. If a malicious string never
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
