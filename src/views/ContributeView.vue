<script setup>
import ContributeForm from '@/components/ContributeForm.vue'
import { useLibrary } from '@/composables/useLibrary'
import { useAuth } from '@/composables/useAuth'
import { ref } from 'vue'
import { useRouter } from 'vue-router'

const { addResource } = useLibrary()
const { currentUser } = useAuth()
const router = useRouter()
const added = ref(null)

const saving = ref(false)
const failed = ref('')

async function handleAdd(record) {
  saving.value = true
  failed.value = ''
  try {
    added.value = await addResource(record, currentUser.value)
  } catch (error) {
    failed.value = error.message || 'The resource could not be saved.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="page shell narrow">
    <h1>Share a resource</h1>

    <div v-if="added" class="banner">
      <p><strong>{{ added.title }}</strong> is in the library.</p>
      <RouterLink class="btn" :to="`/resource/${added.id}`">Open it</RouterLink>
    </div>

    <p v-if="failed" class="banner banner--error" role="alert">{{ failed }}</p>

    <ContributeForm :saving="saving" @add="handleAdd" />
  </div>
</template>

<style scoped>
.page { padding-top: 2.5rem; }
.narrow { max-width: 42rem; }
.banner {
  border-left: 3px solid var(--moss);
  background: var(--card);
  padding: 0.9rem 1rem;
  border-radius: var(--radius);
  margin-top: 1.25rem;
}
.banner .btn { margin-top: 0.6rem; }
.banner--error {
  border-left-color: var(--ember);
  background: var(--warn-bg);
}
</style>
