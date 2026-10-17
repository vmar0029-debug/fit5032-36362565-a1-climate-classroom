/**
 * Cloud Functions for Climate Classroom (BR E.1).
 *
 * syncPublicTitle    Firestore trigger. Keeps publicTitles (title and topic
 *                    only) in step with resources, so guests can browse
 *                    titles while full resources stay sign in only.
 *
 * notifySubscribers  Firestore trigger. When a resource is added, every
 *                    learner subscribed to its topic gets a short email with
 *                    a link to the new resource (F.1 bulk email).
 *
 * emailResourcePdf   Callable. Emails a resource as a PDF attachment (D.2).
 *                    Anyone signed in can send it to themselves; coordinators
 *                    can send it to any address.
 *
 * suggestLesson      Callable. Gemini drafts a summary and three discussion
 *                    questions for a new resource (F.1).
 *
 * api                HTTPS. Public read only REST API at /api (F.1).
 *
 * The SendGrid and Gemini keys are Secret Manager secrets, so it never appears in the
 * browser bundle or the repository. Set it once with:
 *   firebase functions:secrets:set SENDGRID_API_KEY
 *   firebase functions:secrets:set GEMINI_API_KEY
 * It must NOT also be in functions/.env, or the deploy refuses the clash.
 *
 * Plain settings live in functions/.env (gitignored):
 *   SENDGRID_FROM_EMAIL  a sender verified in SendGrid
 *   SENDGRID_FROM_NAME   display name, defaults to Climate Classroom
 *   APP_URL              public URL for links, defaults to the Hosting URL
 *   GEMINI_MODEL         defaults to gemini-3.8-flash
 */
import { setGlobalOptions } from 'firebase-functions/v2'
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore'
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https'
import { defineSecret, defineString } from 'firebase-functions/params'
import { logger } from 'firebase-functions'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import sgMail from '@sendgrid/mail'
import { appLinks, buildAlert, pickRecipients } from './lib/alerts.js'
import { buildResourceMail, cleanNote, resolveRecipient } from './lib/resourceMail.js'
import { resourceSheetPdf } from './lib/pdf.js'
import { takeQuota } from './lib/quota.js'
import { handleApi } from './lib/api.js'
import { suggestLesson as askGemini, validateInput } from './lib/gemini.js'

initializeApp()
setGlobalOptions({ region: 'australia-southeast1', maxInstances: 5 })

const SENDGRID_API_KEY = defineSecret('SENDGRID_API_KEY')
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY')
const GEMINI_MODEL = defineString('GEMINI_MODEL', { default: 'gemini-3.8-flash' })
const FROM_EMAIL = defineString('SENDGRID_FROM_EMAIL', {
  description: 'Sender address verified in SendGrid (Single Sender Verification)'
})
const FROM_NAME = defineString('SENDGRID_FROM_NAME', { default: 'Climate Classroom' })
const APP_URL = defineString('APP_URL', {
  description: 'Public URL of the app, used for links in emails',
  default: 'https://climate-classroom-b5c96.web.app'
})

/**
 * SendGrid's own explanation, not just "Forbidden": the status code plus the
 * first message from its response body, e.g. "403: The from address does not
 * match a verified Sender Identity".
 */
function describeSendGridError(err) {
  const code = err?.code || err?.response?.statusCode
  const detail = err?.response?.body?.errors?.[0]?.message || err?.message || String(err)
  return code ? `${code}: ${detail}` : detail
}

/**
 * Mirrors each resource's title and topic into publicTitles/{id}: written
 * when a resource is added or edited, deleted when it is removed. Guests
 * read only this collection; the rules keep them out of resources itself.
 */
export const syncPublicTitle = onDocumentWritten('resources/{resourceId}', async (event) => {
  const ref = getFirestore().collection('publicTitles').doc(event.params.resourceId)
  const after = event.data?.after
  if (!after?.exists) {
    await ref.delete()
    return
  }
  const data = after.data()
  await ref.set({
    title: data.title || 'Untitled',
    topic: data.topic || '',
    createdAt: data.createdAt || FieldValue.serverTimestamp()
  })
})

/** SendGrid allows many requests, but small batches keep one failure contained. */
const BATCH = 50

export const notifySubscribers = onDocumentCreated(
  { document: 'resources/{resourceId}', secrets: [SENDGRID_API_KEY], timeoutSeconds: 120 },
  async (event) => {
    const snap = event.data
    if (!snap) return

    const resource = { id: event.params.resourceId, ...snap.data() }
    const db = getFirestore()
    const log = {
      type: 'topic-alert',
      resourceId: resource.id,
      title: resource.title || '',
      topic: resource.topic || '',
      createdAt: FieldValue.serverTimestamp()
    }

    // One array-contains filter, role checked in code, so no composite index
    // is needed.
    const subscribed = await db.collection('users').where('topics', 'array-contains', resource.topic).get()
    const recipients = pickRecipients(
      subscribed.docs.map((d) => ({ id: d.id, ...d.data() })),
      resource
    )

    if (recipients.length === 0) {
      logger.info('No subscribers for topic', { topic: resource.topic, resourceId: resource.id })
      await db.collection('emailLog').add({ ...log, recipients: 0, sent: 0, failed: 0, status: 'no-subscribers' })
      return
    }

    sgMail.setApiKey(SENDGRID_API_KEY.value())
    const appUrl = APP_URL.value()

    // One email per person, so nobody sees anyone else's address.
    let sent = 0
    const failures = []
    for (let i = 0; i < recipients.length; i += BATCH) {
      const batch = recipients.slice(i, i + BATCH)
      const results = await Promise.allSettled(
        batch.map((person) => {
          const mail = buildAlert(resource, person, appUrl)
          return sgMail.send({
            to: { email: person.email, name: person.name },
            from: { email: FROM_EMAIL.value(), name: FROM_NAME.value() },
            subject: mail.subject,
            text: mail.text,
            html: mail.html,
            categories: ['topic-alert'],
            // Tracking rewrites links into redirect URLs and adds a hidden
            // pixel, both of which make spam filters more suspicious.
            trackingSettings: {
              clickTracking: { enable: false, enableText: false },
              openTracking: { enable: false }
            }
          })
        })
      )
      results.forEach((result, j) => {
        if (result.status === 'fulfilled') sent += 1
        else failures.push({ email: batch[j].email, error: describeSendGridError(result.reason) })
      })
    }

    if (failures.length) logger.error('Some alert emails failed', { resourceId: resource.id, failures })
    logger.info('Topic alerts sent', { resourceId: resource.id, topic: resource.topic, sent, failed: failures.length })

    await db.collection('emailLog').add({
      ...log,
      recipients: recipients.length,
      sent,
      failed: failures.length,
      status: failures.length === 0 ? 'sent' : sent ? 'partial' : 'failed',
      // The first reason is enough to diagnose; addresses are left out of the log.
      ...(failures.length ? { error: failures[0].error.slice(0, 300) } : {})
    })
  }
)

// ------------------------------------------------------------------ shared --

/** The caller's profile, or an HttpsError when they are not signed in. */
async function callerProfile(request) {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.')
  const snap = await getFirestore().collection('users').doc(uid).get()
  const profile = snap.exists ? snap.data() : {}
  return {
    id: uid,
    name: profile.name || request.auth.token?.name || 'A Climate Classroom user',
    email: profile.email || request.auth.token?.email || '',
    role: profile.role || 'learner'
  }
}

/** Firestore Timestamps become ISO strings, so JSON stays plain. */
function iso(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  return String(value)
}

// -------------------------------------------------------- D.2: PDF by email --

/** Per person per day. Coordinators share with schools, so they get more. */
const PDF_LIMIT = { coordinator: 30, other: 5 }

export const emailResourcePdf = onCall(
  { secrets: [SENDGRID_API_KEY], timeoutSeconds: 60 },
  async (request) => {
    const caller = await callerProfile(request)
    const resourceId = String(request.data?.resourceId || '').trim()
    if (!resourceId || resourceId.length > 128) throw new HttpsError('invalid-argument', 'Which resource?')

    const recipient = resolveRecipient({ caller, requested: request.data?.to })
    if (recipient.error) throw new HttpsError('invalid-argument', recipient.error)
    // Only coordinators can add a note, because only they send to other people.
    const note = caller.role === 'coordinator' ? cleanNote(request.data?.note) : ''

    const db = getFirestore()
    const snap = await db.collection('resources').doc(resourceId).get()
    if (!snap.exists) throw new HttpsError('not-found', 'That resource no longer exists.')
    const resource = { id: snap.id, ...snap.data() }

    const limit = caller.role === 'coordinator' ? PDF_LIMIT.coordinator : PDF_LIMIT.other
    const quota = await takeQuota(db, caller.id, 'pdf', limit)
    if (!quota.allowed) {
      throw new HttpsError('resource-exhausted', `You can send ${limit} PDFs a day. Try again tomorrow.`)
    }

    const appUrl = APP_URL.value()
    const pdf = await resourceSheetPdf(resource, { appLink: appLinks(appUrl, resource.id).resource })
    const mail = buildResourceMail({ resource, recipient, sender: caller, note, appUrl })

    const log = {
      type: 'resource-pdf',
      resourceId: resource.id,
      title: resource.title || '',
      topic: resource.topic || '',
      sentBy: caller.name,
      sentById: caller.id,
      // Only the domain is logged, so the log does not become a list of addresses.
      toDomain: recipient.email.split('@')[1],
      self: Boolean(recipient.self),
      recipients: 1,
      createdAt: FieldValue.serverTimestamp()
    }

    sgMail.setApiKey(SENDGRID_API_KEY.value())
    try {
      await sgMail.send({
        to: { email: recipient.email, name: recipient.name },
        from: { email: FROM_EMAIL.value(), name: FROM_NAME.value() },
        replyTo: recipient.self ? undefined : { email: caller.email, name: caller.name },
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        categories: ['resource-pdf'],
        attachments: [
          {
            content: pdf.toString('base64'),
            filename: mail.filename,
            type: 'application/pdf',
            disposition: 'attachment'
          }
        ],
        trackingSettings: {
          clickTracking: { enable: false, enableText: false },
          openTracking: { enable: false }
        }
      })
    } catch (err) {
      const reason = describeSendGridError(err)
      logger.error(`PDF email failed: ${reason}`, { resourceId: resource.id })
      await db.collection('emailLog').add({ ...log, sent: 0, failed: 1, status: 'failed', error: reason.slice(0, 300) })
      throw new HttpsError('internal', 'The email could not be sent. Please try again later.')
    }

    await db.collection('emailLog').add({ ...log, sent: 1, failed: 0, status: 'sent', bytes: pdf.length })
    logger.info('PDF email sent', { resourceId: resource.id, by: caller.id, bytes: pdf.length })
    return { ok: true, to: recipient.self ? 'you' : recipient.email, filename: mail.filename, remaining: quota.remaining }
  }
)

// ------------------------------------------------------- F.1: Gemini helper --

const GEMINI_DAILY_LIMIT = 20

export const suggestLesson = onCall(
  { secrets: [GEMINI_API_KEY], timeoutSeconds: 60 },
  async (request) => {
    const caller = await callerProfile(request)
    // The same people who can share a resource, which is where this is used.
    if (!['educator', 'coordinator'].includes(caller.role)) {
      throw new HttpsError('permission-denied', 'Only educators and coordinators can use the lesson helper.')
    }
    const checked = validateInput(request.data)
    if (checked.error) throw new HttpsError('invalid-argument', checked.error)

    const quota = await takeQuota(getFirestore(), caller.id, 'gemini', GEMINI_DAILY_LIMIT)
    if (!quota.allowed) {
      throw new HttpsError('resource-exhausted', `The helper can be used ${GEMINI_DAILY_LIMIT} times a day. Try again tomorrow.`)
    }

    try {
      const suggestion = await askGemini(checked.input, { apiKey: GEMINI_API_KEY.value(), model: GEMINI_MODEL.value() })
      logger.info(`Gemini suggestion from ${suggestion.model}`, { by: caller.id, topic: checked.input.topic })
      return { summary: suggestion.summary, questions: suggestion.questions, remaining: quota.remaining }
    } catch (err) {
      // The reason goes in the text itself, so `firebase functions:log` shows it.
      // The key is never part of the message (it is only sent in a header).
      logger.error(`Gemini failed: ${err.message}`)
      // Coordinators run the site, so they see the real reason to fix it.
      // Everyone else gets a plain message.
      const reason = caller.role === 'coordinator' ? ` (${String(err.message).slice(0, 200)})` : ''
      if (err.busy) {
        // Google's servers are overloaded. It passes, so say so plainly.
        throw new HttpsError('unavailable', `Gemini is very busy right now. Please try again in a minute, or write the summary yourself.${reason}`)
      }
      throw new HttpsError('unavailable', `The lesson helper is not available right now. You can still write the summary yourself.${reason}`)
    }
  }
)

// ------------------------------------------- coordinator deletes an account --

/**
 * Deletes a user's sign in (Firebase Auth) and their profile (Firestore).
 * Only a coordinator can do this, and never to their own account. The Auth
 * account can only be removed with the Admin SDK, which is why this runs on
 * the server rather than in the browser.
 */
export const deleteAccount = onCall(async (request) => {
  const caller = await callerProfile(request)
  if (caller.role !== 'coordinator') {
    throw new HttpsError('permission-denied', 'Only coordinators can delete accounts.')
  }
  const userId = String(request.data?.userId || '')
  if (!userId) throw new HttpsError('invalid-argument', 'Choose an account to delete.')
  if (userId === caller.id) throw new HttpsError('failed-precondition', 'You cannot delete your own account.')

  try {
    await getAuth().deleteUser(userId)
  } catch (err) {
    // A profile with no sign in left (for example seeded data) can still be removed.
    if (err?.code !== 'auth/user-not-found') {
      logger.error(`Account delete failed: ${err.message}`)
      throw new HttpsError('internal', 'That account could not be deleted.')
    }
  }
  await getFirestore().collection('users').doc(userId).delete()
  logger.info('Account deleted', { by: caller.id, userId })
  return { ok: true }
})

// ----------------------------------------------------- F.1: public REST API --

export const api = onRequest({ invoker: 'public', cors: false, timeoutSeconds: 20 }, async (req, res) => {
  const db = getFirestore()
  const source = {
    titles: async () =>
      (await db.collection('publicTitles').get()).docs.map((d) => {
        const t = d.data()
        return { id: d.id, title: t.title, topic: t.topic, createdAt: iso(t.createdAt) }
      }),
    // Only the two fields the summaries need, so no names or comments leave.
    ratings: async () =>
      (await db.collection('ratings').select('resourceId', 'score').get()).docs.map((d) => d.data()),
    venues: async () =>
      (await db.collection('locations').get()).docs.map((d) => ({ id: d.id, ...d.data() }))
  }

  try {
    const out = await handleApi({ method: req.method, path: req.path, query: req.query }, source, { appUrl: APP_URL.value() })
    res.set(out.headers).status(out.status)
    if (out.body === null || req.method === 'HEAD') res.end()
    else res.send(JSON.stringify(out.body, null, 2))
  } catch (err) {
    logger.error('API error', { path: req.path, message: err.message })
    res.status(500).set('Content-Type', 'application/json').send(JSON.stringify({ error: { status: 500, code: 'internal', message: 'Something went wrong.' } }))
  }
})
