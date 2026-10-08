<script setup>
import { onBeforeUnmount, ref, useId } from 'vue'
import { searchPlaces } from '@/services/geo'

/**
 * Address search box with suggestions (BR E.2, geocoding).
 *
 * Built as an ARIA combobox so it works from the keyboard and with a screen
 * reader: arrow keys move through suggestions, Enter picks one, Escape closes
 * the list. Requests are debounced and the previous one is cancelled, so fast
 * typing does not flood the API or let an old answer overwrite a newer one.
 */
const props = defineProps({
  label: { type: String, default: 'Search for an address' },
  placeholder: { type: String, default: 'Street, suburb or place name' }
})
const emit = defineEmits(['pick'])

const uid = useId()
const inputId = `place-${uid}`
const listId = `place-list-${uid}`

const text = ref('')
const results = ref([])
const active = ref(-1)
const open = ref(false)
const busy = ref(false)
const error = ref('')

let timer = null
let controller = null

function onInput() {
  error.value = ''
  clearTimeout(timer)
  if (text.value.trim().length < 3) {
    results.value = []
    open.value = false
    return
  }
  timer = setTimeout(run, 300)
}

async function run() {
  controller?.abort()
  controller = new AbortController()
  busy.value = true
  try {
    results.value = await searchPlaces(text.value, { signal: controller.signal })
    active.value = results.value.length ? 0 : -1
    open.value = true
  } catch (err) {
    if (err.name === 'AbortError') return
    error.value = err.message
    results.value = []
    open.value = false
  } finally {
    busy.value = false
  }
}

function pick(place) {
  text.value = place.name && !place.address.startsWith(place.name)
    ? `${place.name}, ${place.address}`
    : place.address || place.name
  open.value = false
  emit('pick', place)
}

function onKey(event) {
  if (!open.value || !results.value.length) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    active.value = (active.value + 1) % results.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = (active.value - 1 + results.value.length) % results.value.length
  } else if (event.key === 'Enter' && active.value >= 0) {
    event.preventDefault()
    pick(results.value[active.value])
  } else if (event.key === 'Escape') {
    open.value = false
  }
}

function onBlur() {
  // Delay so a click on a suggestion lands before the list closes.
  setTimeout(() => { open.value = false }, 150)
}

function clear() {
  text.value = ''
  results.value = []
  open.value = false
}

defineExpose({ clear })

onBeforeUnmount(() => {
  clearTimeout(timer)
  controller?.abort()
})
</script>

<template>
  <div class="place">
    <label :for="inputId">{{ props.label }}</label>
    <div class="place__field">
      <input
        :id="inputId"
        v-model="text"
        type="text"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        :aria-expanded="open"
        :aria-controls="listId"
        :aria-activedescendant="open && active >= 0 ? `${listId}-${active}` : undefined"
        :placeholder="props.placeholder"
        @input="onInput"
        @keydown="onKey"
        @blur="onBlur"
      />
      <span v-if="busy" class="place__busy mono" aria-hidden="true">...</span>
    </div>

    <ul v-show="open" :id="listId" class="place__list" role="listbox" :aria-label="props.label">
      <li
        v-for="(place, i) in results"
        :id="`${listId}-${i}`"
        :key="place.id"
        role="option"
        class="place__option"
        :class="{ 'place__option--active': i === active }"
        :aria-selected="i === active"
        @mousedown.prevent="pick(place)"
        @mouseenter="active = i"
      >
        <span class="place__name">{{ place.name }}</span>
        <span class="place__addr">{{ place.address }}</span>
      </li>
      <li v-if="!results.length" class="place__none" role="option" aria-disabled="true">
        No matching places in Australia.
      </li>
    </ul>

    <p v-if="error" class="place__error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.place {
  position: relative;
}

.place__field {
  position: relative;
}

.place__busy {
  position: absolute;
  right: 0.7rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--ink-faint);
}

.place__list {
  position: absolute;
  z-index: 15;
  left: 0;
  right: 0;
  margin: 0.25rem 0 0;
  padding: 0.25rem;
  list-style: none;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  box-shadow: var(--shadow-lg);
}

.place__option {
  display: flex;
  flex-direction: column;
  padding: 0.45rem 0.6rem;
  border-radius: 4px;
  cursor: pointer;
  line-height: 1.3;
}

.place__option--active {
  background: color-mix(in srgb, var(--sky) 10%, white);
}

.place__name {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.9rem;
  font-weight: 700;
}

.place__addr {
  font-size: 0.8rem;
  color: var(--ink-soft);
}

.place__none {
  padding: 0.45rem 0.6rem;
  font-size: 0.85rem;
  color: var(--ink-faint);
}

.place__error {
  margin: 0.4rem 0 0;
  font-size: 0.85rem;
  color: var(--ember);
}
</style>
