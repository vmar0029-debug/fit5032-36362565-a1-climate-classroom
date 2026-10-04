<script setup>
import { computed, ref, watch } from 'vue'

/**
 * Interactive data table (BR D.3).
 *
 * Sorting, searching and pagination all derive from one source array through
 * computed properties. Nothing is copied into a second list, so there is no
 * second copy to keep in sync: change a filter and the pipeline re-runs.
 *
 * The pipeline order matters. Filter first, then sort, then slice the page.
 * Sorting before filtering would waste work on rows about to be discarded, and
 * slicing before sorting would sort only the visible page, which looks correct
 * on page one and is wrong everywhere else.
 *
 * Columns are described as data rather than hard coded as markup, so the same
 * component renders accounts, resources and ratings without edits.
 */
const props = defineProps({
  /**
   * [{ key, label, type?, sortable?, searchable?, width?, format? }]
   * type: 'text' | 'number' | 'date'  (decides how the column sorts)
   */
  columns: { type: Array, required: true },
  rows: { type: Array, required: true },
  pageSize: { type: Number, default: 10 },
  caption: { type: String, default: '' },
  emptyMessage: { type: String, default: 'Nothing to show.' },
  rowKey: { type: String, default: 'id' }
})

const globalSearch = ref('')
const columnSearch = ref({})
const sort = ref({ key: '', direction: 'none' })
const page = ref(1)
const showColumnSearch = ref(false)

/** Reads a value, applying the column's own formatter when it has one. */
function cellValue(row, column) {
  const raw = row[column.key]
  return column.format ? column.format(raw, row) : raw
}

/** Searching and sorting both compare the displayed text, not the raw value,
 *  so a formatted date searches the way it looks on screen. */
function searchText(row, column) {
  return String(cellValue(row, column) ?? '').toLowerCase()
}

const searchableColumns = computed(() => props.columns.filter((c) => c.searchable !== false))

const filtered = computed(() => {
  const needle = globalSearch.value.trim().toLowerCase()
  const perColumn = Object.entries(columnSearch.value).filter(([, v]) => v && v.trim())

  return props.rows.filter((row) => {
    // Per column search: every active column filter must match (AND).
    for (const [key, value] of perColumn) {
      const column = props.columns.find((c) => c.key === key)
      if (!column) continue
      if (!searchText(row, column).includes(value.trim().toLowerCase())) return false
    }

    // Global search: any searchable column may match (OR).
    if (!needle) return true
    return searchableColumns.value.some((column) => searchText(row, column).includes(needle))
  })
})

const sorted = computed(() => {
  if (sort.value.direction === 'none' || !sort.value.key) return filtered.value

  const column = props.columns.find((c) => c.key === sort.value.key)
  if (!column) return filtered.value

  const factor = sort.value.direction === 'asc' ? 1 : -1

  // Copy before sorting: sort mutates, and mutating a computed's source would
  // reorder the caller's array as a side effect.
  return [...filtered.value].sort((a, b) => {
    const left = a[column.key]
    const right = b[column.key]

    if (column.type === 'number') return (Number(left) - Number(right)) * factor
    if (column.type === 'date') return (toTime(left) - toTime(right)) * factor

    return String(cellValue(a, column) ?? '').localeCompare(
      String(cellValue(b, column) ?? ''),
      'en',
      { numeric: true, sensitivity: 'base' }
    ) * factor
  })
})

function toTime(value) {
  if (!value) return 0
  if (typeof value.toMillis === 'function') return value.toMillis()
  const parsed = new Date(value).getTime()
  return Number.isNaN(parsed) ? 0 : parsed
}

const pageCount = computed(() => Math.max(1, Math.ceil(sorted.value.length / props.pageSize)))

const paged = computed(() => {
  const start = (page.value - 1) * props.pageSize
  return sorted.value.slice(start, start + props.pageSize)
})

const rangeLabel = computed(() => {
  if (sorted.value.length === 0) return 'No rows'
  const start = (page.value - 1) * props.pageSize + 1
  const end = Math.min(page.value * props.pageSize, sorted.value.length)
  return `${start} to ${end} of ${sorted.value.length}`
})

/** A filter that shortens the list can leave you past the last page. */
watch([filtered, sorted], () => {
  if (page.value > pageCount.value) page.value = pageCount.value
})

/** Three states rather than two: ascending, descending, then back to the
 *  original order, so a sort can be undone without reloading. */
function toggleSort(column) {
  if (column.sortable === false) return

  if (sort.value.key !== column.key) {
    sort.value = { key: column.key, direction: 'asc' }
  } else if (sort.value.direction === 'asc') {
    sort.value = { key: column.key, direction: 'desc' }
  } else {
    sort.value = { key: '', direction: 'none' }
  }
  page.value = 1
}

/** Mirrors the sort state into the attribute screen readers announce. */
function ariaSort(column) {
  if (sort.value.key !== column.key || sort.value.direction === 'none') return 'none'
  return sort.value.direction === 'asc' ? 'ascending' : 'descending'
}

function clearAll() {
  globalSearch.value = ''
  columnSearch.value = {}
  sort.value = { key: '', direction: 'none' }
  page.value = 1
}

const hasFilters = computed(
  () =>
    globalSearch.value.trim() !== '' ||
    Object.values(columnSearch.value).some((v) => v && v.trim() !== '')
)

/** Pages shown in the pager: always first and last, plus a window around the
 *  current page, with gaps marked so the control stays a fixed width. */
const pageList = computed(() => {
  const total = pageCount.value
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const current = page.value
  const pages = new Set([1, total, current, current - 1, current + 1])
  const shown = [...pages].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)

  const withGaps = []
  shown.forEach((n, i) => {
    if (i > 0 && n - shown[i - 1] > 1) withGaps.push('gap')
    withGaps.push(n)
  })
  return withGaps
})

function goTo(n) {
  page.value = Math.min(Math.max(1, n), pageCount.value)
}

defineExpose({ filtered, sorted })
</script>

<template>
  <div class="table-tool">
    <div class="toolbar">
      <div class="toolbar__search">
        <label class="visually-hidden" :for="`search-${caption}`">
          Search {{ caption || 'table' }}
        </label>
        <input
          :id="`search-${caption}`"
          v-model="globalSearch"
          type="search"
          placeholder="Search all columns"
          @input="page = 1"
        />
      </div>

      <div class="toolbar__actions">
        <button
          class="btn btn--quiet toolbar__btn"
          type="button"
          :aria-pressed="showColumnSearch"
          @click="showColumnSearch = !showColumnSearch"
        >
          {{ showColumnSearch ? 'Hide column filters' : 'Filter by column' }}
        </button>
        <button
          v-if="hasFilters || sort.key"
          class="btn btn--quiet toolbar__btn"
          type="button"
          @click="clearAll"
        >
          Reset
        </button>
        <slot name="actions" :rows="sorted" />
      </div>
    </div>

    <div class="scroller">
      <table class="table">
        <caption class="visually-hidden">
          {{ caption }}. {{ rangeLabel }}.
        </caption>

        <thead>
          <tr>
            <th
              v-for="column in columns"
              :key="column.key"
              scope="col"
              :style="column.width ? { width: column.width } : undefined"
              :aria-sort="ariaSort(column)"
            >
              <button
                v-if="column.sortable !== false"
                class="th-button"
                type="button"
                @click="toggleSort(column)"
              >
                {{ column.label }}
                <span class="th-arrow" aria-hidden="true">
                  <template v-if="sort.key === column.key && sort.direction === 'asc'">&#9650;</template>
                  <template v-else-if="sort.key === column.key && sort.direction === 'desc'">&#9660;</template>
                  <template v-else>&#8597;</template>
                </span>
              </button>
              <span v-else>{{ column.label }}</span>
            </th>
          </tr>

          <tr v-if="showColumnSearch" class="filter-row">
            <th v-for="column in columns" :key="`f-${column.key}`" scope="col">
              <template v-if="column.searchable !== false">
                <label class="visually-hidden" :for="`col-${caption}-${column.key}`">
                  Filter by {{ column.label }}
                </label>
                <input
                  :id="`col-${caption}-${column.key}`"
                  v-model="columnSearch[column.key]"
                  type="search"
                  class="filter-input"
                  :placeholder="column.label"
                  @input="page = 1"
                />
              </template>
            </th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="row in paged" :key="row[rowKey]">
            <td v-for="column in columns" :key="column.key" :data-label="column.label">
              <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]">
                {{ cellValue(row, column) }}
              </slot>
            </td>
          </tr>

          <tr v-if="paged.length === 0">
            <td :colspan="columns.length" class="empty">{{ emptyMessage }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <nav class="pager" :aria-label="`${caption} pages`">
      <p class="pager__range mono" aria-live="polite">{{ rangeLabel }}</p>

      <div class="pager__controls">
        <button
          class="btn btn--quiet pager__btn"
          type="button"
          :disabled="page === 1"
          @click="goTo(page - 1)"
        >
          Previous
        </button>

        <template v-for="(item, index) in pageList" :key="`p-${index}`">
          <span v-if="item === 'gap'" class="pager__gap" aria-hidden="true">&hellip;</span>
          <button
            v-else
            class="pager__page"
            :class="{ 'pager__page--on': item === page }"
            type="button"
            :aria-current="item === page ? 'page' : undefined"
            @click="goTo(item)"
          >
            {{ item }}
          </button>
        </template>

        <button
          class="btn btn--quiet pager__btn"
          type="button"
          :disabled="page === pageCount"
          @click="goTo(page + 1)"
        >
          Next
        </button>
      </div>
    </nav>
  </div>
</template>

<style scoped>
.table-tool {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.9rem 1rem;
  border-bottom: 1px solid var(--line);
}

.toolbar__search {
  flex: 1 1 14rem;
  min-width: 0;
}

.toolbar__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.toolbar__btn {
  padding: 0.35rem 0.75rem;
  font-size: 0.78rem;
}

.scroller {
  overflow-x: auto;
}

.table {
  width: 100%;
  border-collapse: collapse;
  min-width: 36rem;
}

.table th,
.table td {
  text-align: left;
  padding: 0.6rem 1rem;
  border-bottom: 1px solid var(--line);
  font-size: 0.9rem;
  vertical-align: middle;
}

.table thead th {
  background: var(--paper);
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.68rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-faint);
  white-space: nowrap;
}

.th-button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  color: inherit;
  cursor: pointer;
}

.th-button:hover {
  color: var(--sky);
}

.th-arrow {
  font-size: 0.7em;
  opacity: 0.6;
}

.filter-row th {
  padding-top: 0;
  padding-bottom: 0.6rem;
}

.filter-input {
  width: 100%;
  min-width: 6rem;
  padding: 0.3rem 0.45rem;
  font-size: 0.8rem;
  text-transform: none;
  letter-spacing: 0;
}

.table tbody tr:hover {
  background: color-mix(in srgb, var(--paper) 55%, white);
}

.empty {
  text-align: center;
  color: var(--ink-faint);
  font-style: italic;
  padding: 2rem 1rem;
}

.pager {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
}

.pager__range {
  margin: 0;
  font-size: 0.66rem;
  color: var(--ink-faint);
}

.pager__controls {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.pager__btn {
  padding: 0.3rem 0.7rem;
  font-size: 0.76rem;
}

.pager__page {
  min-width: 1.9rem;
  padding: 0.3rem 0.4rem;
  border: 1px solid transparent;
  border-radius: var(--radius);
  background: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.76rem;
  color: var(--ink-soft);
  cursor: pointer;
}

.pager__page:hover {
  border-color: var(--line-strong);
  color: var(--ink);
}

.pager__page--on {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--paper);
}

.pager__gap {
  color: var(--ink-faint);
  padding: 0 0.15rem;
}

/* Below 576px the table becomes a stack of labelled rows, because a six column
   table on a phone is unreadable however it scrolls. */
@media (max-width: 575.98px) {
  .table {
    min-width: 0;
  }

  .table thead {
    display: none;
  }

  .table tbody tr {
    display: block;
    border-bottom: 1px solid var(--line);
    padding: 0.5rem 0;
  }

  .table tbody td {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    border: 0;
    padding: 0.3rem 1rem;
  }

  .table tbody td::before {
    content: attr(data-label);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.62rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-faint);
    flex: 0 0 auto;
  }
}
</style>
