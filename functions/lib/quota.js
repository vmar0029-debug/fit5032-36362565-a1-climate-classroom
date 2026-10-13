/**
 * A simple daily allowance per person, so a callable function cannot be used
 * to send hundreds of emails or run up a Gemini bill.
 *
 * One document per person and kind (quotas/{kind}_{uid}) holds today's date
 * and a count. A transaction reads and bumps it, so two calls at the same
 * moment cannot both slip under the limit. The quotas collection is not
 * readable or writable from the browser (no rule matches it).
 */

/** Today's date in Melbourne, so the allowance resets at local midnight. */
export function today(now = new Date()) {
  return now.toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' })
}

/** Pure decision, kept separate so it can be unit tested without Firestore. */
export function nextQuota(stored, limit, day) {
  const used = stored && stored.day === day ? Number(stored.count) || 0 : 0
  if (used >= limit) return { allowed: false, used, remaining: 0 }
  return { allowed: true, used: used + 1, remaining: limit - used - 1 }
}

/**
 * Takes one unit from today's allowance. Returns { allowed, remaining }.
 * Nothing is written when the allowance is already used up.
 */
export async function takeQuota(db, uid, kind, limit) {
  const ref = db.collection('quotas').doc(`${kind}_${uid}`)
  const day = today()
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const result = nextQuota(snap.exists ? snap.data() : null, limit, day)
    if (result.allowed) tx.set(ref, { day, count: result.used, kind, uid })
    return result
  })
}
