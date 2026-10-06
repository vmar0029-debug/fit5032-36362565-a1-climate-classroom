<script setup>
import { ref } from 'vue'
import { exportCsv, exportPdf } from '@/services/exporting'

/**
 * Export controls for a table (BR E.4).
 *
 * The rows come from the table's actions slot, which hands over the filtered
 * and sorted list rather than the raw collection. Export what you can see.
 */
const props = defineProps({
  rows: { type: Array, required: true },
  columns: { type: Array, required: true },
  name: { type: String, required: true },
  title: { type: String, default: 'Export' },
  subtitle: { type: String, default: '' }
})

const done = ref('')
let timer = null

function flash(label) {
  done.value = label
  clearTimeout(timer)
  timer = setTimeout(() => {
    done.value = ''
  }, 2500)
}

function csv() {
  exportCsv(props.rows, props.columns, props.name)
  flash('CSV downloaded')
}

function pdf() {
  exportPdf(props.rows, props.columns, {
    name: props.name,
    title: props.title,
    subtitle: props.subtitle
  })
  flash('PDF downloaded')
}
</script>

<template>
  <span class="export">
    <button
      class="btn btn--quiet export__btn"
      type="button"
      :disabled="rows.length === 0"
      @click="csv"
    >
      Export CSV
    </button>
    <button
      class="btn btn--quiet export__btn"
      type="button"
      :disabled="rows.length === 0"
      @click="pdf"
    >
      Export PDF
    </button>
    <span class="export__status mono" role="status" aria-live="polite">{{ done }}</span>
  </span>
</template>

<style scoped>
.export {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.export__btn {
  padding: 0.35rem 0.75rem;
  font-size: 0.78rem;
}

.export__status {
  font-size: 0.62rem;
  color: var(--moss);
  min-width: 7rem;
}
</style>
