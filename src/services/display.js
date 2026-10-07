/**
 * Small presentation helpers shared across views.
 *
 * These are pure functions of their input, so they stay out of the components
 * and can be reused wherever a person or a topic is displayed.
 */

const AVATAR_TONES = ['sky', 'moss', 'ember', '']

/** "Venkata Anirudh" -> "VA". Falls back to a single letter, then a dash. */
export function initials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return '—'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

/**
 * Picks a stable colour for a person from their id, so the same account always
 * gets the same disc without storing a colour against it.
 */
export function avatarTone(seed) {
  const text = String(seed || '')
  let total = 0
  for (let i = 0; i < text.length; i += 1) total += text.charCodeAt(i)
  return AVATAR_TONES[total % AVATAR_TONES.length]
}

const TOPIC_VARS = {
  'Climate science': 'var(--topic-climate)',
  Water: 'var(--topic-water)',
  Energy: 'var(--topic-energy)',
  Biodiversity: 'var(--topic-biodiversity)',
  Waste: 'var(--topic-waste)'
}

export function topicColour(topic) {
  return TOPIC_VARS[topic] || 'var(--topic-default)'
}

/**
 * Formats a date for display.
 *
 * Firestore returns a Timestamp object rather than a Date, and a document
 * written with serverTimestamp() briefly reports null on the writer's own
 * device before the server value comes back. This handles all three cases so
 * no view has to.
 */
export function formatDate(value) {
  if (!value) return 'Just now'

  const date =
    typeof value.toDate === 'function'
      ? value.toDate()
      : value instanceof Date
        ? value
        : new Date(value)

  if (Number.isNaN(date.getTime())) return 'Unknown'

  return date.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
}

/** Milliseconds since epoch, for sorting mixed timestamp shapes. */
export function toMillis(value) {
  if (!value) return Date.now()
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (value instanceof Date) return value.getTime()
  const parsed = new Date(value).getTime()
  return Number.isNaN(parsed) ? 0 : parsed
}
