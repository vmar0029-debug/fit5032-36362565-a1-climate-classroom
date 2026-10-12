import { computed, reactive, readonly } from 'vue'
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where
} from 'firebase/firestore'
import { COLLECTIONS, db } from '@/services/firebase'

/**
 * Saved resources ("Save for later"), for learners and educators.
 *
 * Same pattern as ratings: the document id is `${userId}_${resourceId}`, so a
 * resource can only be saved once per person, and saving is a single write
 * with no lookup first. Saves are private: the rules let only the owner read
 * them (plus coordinators, who clean them up when a resource is removed).
 */
const state = reactive({
  items: [],
  status: 'idle', // idle | loading | ready | error
  error: ''
})

let watching = null
let unsubscribe = null

function watchMine(userId) {
  if (!userId) return stop()
  if (watching === userId && unsubscribe) return
  stop()
  watching = userId
  state.status = 'loading'
  unsubscribe = onSnapshot(
    query(collection(db, COLLECTIONS.saves), where('userId', '==', userId)),
    (snapshot) => {
      state.items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      state.status = 'ready'
    },
    (error) => {
      state.error = error.message
      state.status = 'error'
    }
  )
}

function stop() {
  if (unsubscribe) unsubscribe()
  unsubscribe = null
  watching = null
  state.items = []
  state.status = 'idle'
}

const saveId = (userId, resourceId) => `${userId}_${resourceId}`

function isSaved(resourceId) {
  return state.items.some((s) => String(s.resourceId) === String(resourceId))
}

async function toggleSave(resourceId, userId) {
  if (!userId) throw new Error('Sign in to save resources.')
  const ref = doc(db, COLLECTIONS.saves, saveId(userId, resourceId))
  if (isSaved(resourceId)) {
    await deleteDoc(ref)
    return false
  }
  await setDoc(ref, { userId, resourceId: String(resourceId), createdAt: serverTimestamp() })
  return true
}

const mySaves = computed(() => state.items)

export function useSaves() {
  return {
    state: readonly(state),
    mySaves,
    watchMine,
    stop,
    isSaved,
    toggleSave
  }
}
