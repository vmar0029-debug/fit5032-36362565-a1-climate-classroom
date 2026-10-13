/**
 * Pure helpers for the "email a resource as a PDF" feature (BR D.2).
 * No Firebase or SendGrid in here, so they can be unit tested.
 */
import { appLinks, escapeHtml } from './alerts.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const NOTE_MAX = 500

/** Lower case, trimmed, and checked. Returns '' when it is not an email. */
export function cleanEmail(value) {
  const email = String(value || '').trim().toLowerCase()
  return EMAIL_PATTERN.test(email) && email.length <= 254 ? email : ''
}

/** Strips tags and control characters and caps the length of a short note. */
export function cleanNote(value, max = NOTE_MAX) {
  return String(value || '')
    .replace(/<[^>]*>/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max)
}

/** "Build a working rain gauge" -> "build-a-working-rain-gauge.pdf" */
export function pdfFileName(title) {
  const slug = String(title || 'resource')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${slug || 'resource'}.pdf`
}

/**
 * Decides who the email goes to.
 *   - A coordinator can send to any valid address (sharing with a school).
 *   - Anyone else can only send to their own account email ("Email me this").
 * Returns { email, name } or { error } with a plain message.
 */
export function resolveRecipient({ caller, requested }) {
  const own = cleanEmail(caller.email)
  if (caller.role !== 'coordinator') {
    if (!own) return { error: 'Your account has no email address to send to.' }
    return { email: own, name: caller.name || 'there', self: true }
  }
  const email = cleanEmail(requested?.email) || own
  if (!email) return { error: 'Enter a valid email address.' }
  const name = cleanNote(requested?.name, 80) || (email === own ? caller.name : '') || 'there'
  return { email, name, self: email === own }
}

/** Subject, text and HTML for one email that carries the PDF. */
export function buildResourceMail({ resource, recipient, sender, note, appUrl }) {
  const links = appLinks(appUrl, resource.id)
  const subject = recipient.self
    ? `Your PDF: ${resource.title}`
    : `${sender.name} shared a resource with you: ${resource.title}`
  const intro = recipient.self
    ? 'Here is the resource you asked for. The PDF is attached, so you can print it or keep it for later.'
    : `${sender.name} from Climate Classroom thought you would find this resource useful. The PDF is attached.`

  const text = [
    `Hi ${recipient.name},`,
    '',
    intro,
    ...(note ? ['', `Note from ${sender.name}: ${note}`] : []),
    '',
    resource.title,
    `${resource.topic}, year ${resource.level}, ${resource.minutes} minutes`,
    '',
    `View it online: ${links.resource}`,
    '',
    'Climate Classroom'
  ].join('\n')

  const e = escapeHtml
  const html = `<!doctype html>
<html lang="en">
<body style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#14232b;">
  <p>Hi ${e(recipient.name)},</p>
  <p>${e(intro)}</p>
  ${note ? `<p style="border-left:3px solid #2e6b4e;padding-left:10px;color:#3d5560;">${e(note)}<br><span style="font-size:13px;">${e(sender.name)}</span></p>` : ''}
  <p><strong>${e(resource.title)}</strong><br>${e(resource.topic)}, year ${e(resource.level)}, ${e(resource.minutes)} minutes</p>
  <p><a href="${e(links.resource)}">View it online</a> (you will be asked to sign in)</p>
  <p>Climate Classroom</p>
</body>
</html>`

  return { subject, text, html, filename: pdfFileName(resource.title) }
}
