/**
 * Pure helpers for topic alert emails. No Firebase or SendGrid in here, so
 * they can be unit tested with plain objects (see test/alerts.test.js).
 */

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Resource text comes from users, so it is escaped before going into HTML. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c])
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Who should hear about a new resource:
 *   - learners only (the alert feature belongs to that role)
 *   - subscribed to this exact topic
 *   - with a usable email address
 *   - never the person who added it
 * Each address appears once, even if two profiles somehow share it.
 */
export function pickRecipients(users, resource) {
  const seen = new Set()
  const list = []
  for (const user of users) {
    const email = String(user.email || '').trim().toLowerCase()
    if (user.role !== 'learner') continue
    if (!Array.isArray(user.topics) || !user.topics.includes(resource.topic)) continue
    if (!EMAIL_PATTERN.test(email)) continue
    if (user.id && user.id === resource.contributorId) continue
    if (seen.has(email)) continue
    seen.add(email)
    list.push({ id: user.id, email, name: String(user.name || '').trim() || 'there' })
  }
  return list
}

/**
 * Links into the app. The resource link uses /r/:id, a route that requires
 * sign in: the reader signs in first and then lands on the resource.
 * The router uses hash URLs (#/...).
 */
export function appLinks(appUrl, resourceId) {
  const base = String(appUrl || '').replace(/\/+$/, '')
  return {
    resource: `${base}/#/r/${encodeURIComponent(resourceId)}`,
    dashboard: `${base}/#/dashboard`
  }
}

/**
 * Builds one email for one recipient: a short notice and a link to the new
 * resource. Kept plain on purpose: short, personal, one link, no images or
 * attachments, which is what spam filters treat most kindly.
 */
export function buildAlert(resource, recipient, appUrl) {
  const links = appLinks(appUrl, resource.id)
  const subject = `New on Climate Classroom: ${resource.title}`

  const text = [
    `Hi ${recipient.name},`,
    '',
    `A new resource has been added on ${resource.topic}, a topic you follow:`,
    '',
    resource.title,
    '',
    `View it here: ${links.resource}`,
    '',
    'Climate Classroom',
    '',
    `You get these emails because you turned on alerts for ${resource.topic}. You can change this on your dashboard: ${links.dashboard}`
  ].join('\n')

  const e = escapeHtml
  const html = `<!doctype html>
<html lang="en">
<body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#14232b;">
  <p>Hi ${e(recipient.name)},</p>
  <p>A new resource has been added on ${e(resource.topic)}, a topic you follow:</p>
  <p><strong>${e(resource.title)}</strong></p>
  <p><a href="${e(links.resource)}">View the resource</a></p>
  <p>Climate Classroom</p>
  <p style="font-size:12px;color:#6c8189;">You get these emails because you turned on alerts for ${e(resource.topic)}. <a href="${e(links.dashboard)}">Change your alerts</a>.</p>
</body>
</html>`

  return { subject, text, html }
}
