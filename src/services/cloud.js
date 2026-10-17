import { httpsCallable } from 'firebase/functions'
import { functions } from '@/services/firebase'

/**
 * One way to call a callable Cloud Function from the browser.
 *
 * The functions turn every failure into an HttpsError with a plain message
 * (for example "You can send 5 PDFs a day"), so that message is shown as is.
 * Network and unknown errors get a general fallback instead of a stack trace.
 */
const FALLBACK = {
  'functions/unauthenticated': 'Please sign in again and try once more.',
  'functions/unavailable': 'The service is not available right now. Please try again later.',
  'functions/deadline-exceeded': 'That took too long. Please try again.',
  'functions/internal': 'Something went wrong on our side. Please try again later.'
}

export async function callFunction(name, data) {
  try {
    const result = await httpsCallable(functions, name)(data)
    return result.data
  } catch (error) {
    const known = error?.code && error.code !== 'functions/internal' && error.message && error.message !== 'internal'
    throw new Error(known ? error.message : FALLBACK[error?.code] || 'Something went wrong. Please try again.')
  }
}

/** D.2: emails a resource as a PDF. Non coordinators always get it themselves. */
export const emailResourcePdf = (resourceId, options = {}) =>
  callFunction('emailResourcePdf', { resourceId, ...options })

/** F.1: Gemini drafts a summary and discussion questions. */
export const suggestLesson = (details) => callFunction('suggestLesson', details)

/** Coordinator only: removes an account's sign in and profile. */
export const deleteAccount = (userId) => callFunction('deleteAccount', { userId })
