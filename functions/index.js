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
 * The SendGrid key is a Secret Manager secret, so it never appears in the
 * browser bundle or the repository. Set it once with:
 *   firebase functions:secrets:set SENDGRID_API_KEY
 * It must NOT also be in functions/.env, or the deploy refuses the clash.
 *
 * Plain settings live in functions/.env (gitignored):
 *   SENDGRID_FROM_EMAIL  a sender verified in SendGrid
 *   SENDGRID_FROM_NAME   display name, defaults to Climate Classroom
 *   APP_URL              public URL for links, defaults to the Hosting URL
 */
import { setGlobalOptions } from 'firebase-functions/v2'
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore'
import { defineSecret, defineString } from 'firebase-functions/params'
import { logger } from 'firebase-functions'
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import sgMail from '@sendgrid/mail'
import { buildAlert, pickRecipients } from './lib/alerts.js'

initializeApp()
setGlobalOptions({ region: 'australia-southeast1', maxInstances: 5 })

const SENDGRID_API_KEY = defineSecret('SENDGRID_API_KEY')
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
