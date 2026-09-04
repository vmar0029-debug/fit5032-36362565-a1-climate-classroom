<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  modelValue: { type: Number, default: 0 },
  readonly: { type: Boolean, default: false },
  label: { type: String, default: 'Rating' },
  size: { type: String, default: 'normal' } // normal | small | large
})

const emit = defineEmits(['update:modelValue'])

const hover = ref(0)

/** What the stars show right now: the hovered value wins while pointing. */
const shown = computed(() => hover.value || props.modelValue)

function pick(value) {
  if (props.readonly) return
  emit('update:modelValue', value)
}
</script>

<template>
  <div class="stars" :class="[`stars--${size}`, { 'stars--readonly': readonly }]">
    <template v-if="readonly">
      <span class="stars__row" aria-hidden="true">
        <span
          v-for="n in 5"
          :key="n"
          class="star"
          :class="{ 'star--on': n <= Math.round(modelValue) }"
        >&#9733;</span>
      </span>
      <span class="visually-hidden">{{ label }}: {{ modelValue }} out of 5</span>
    </template>

    <template v-else>
      <span class="visually-hidden">{{ label }}</span>
      <span class="stars__row" @mouseleave="hover = 0">
        <button
          v-for="n in 5"
          :key="n"
          type="button"
          class="star star--button"
          :class="{ 'star--on': n <= shown }"
          :aria-pressed="n === modelValue"
          @click="pick(n)"
          @mouseenter="hover = n"
          @focus="hover = n"
          @blur="hover = 0"
        >
          <span class="visually-hidden">{{ n }} out of 5</span>
          <span aria-hidden="true">&#9733;</span>
        </button>
      </span>
    </template>
  </div>
</template>

<style scoped>
.stars {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.stars__row {
  display: inline-flex;
  gap: 0.1rem;
}

.star {
  color: var(--line-strong);
  line-height: 1;
  font-size: 1rem;
}

.star--on {
  color: var(--ember);
}

.star--button {
  border: 0;
  background: transparent;
  padding: 0.1rem;
  cursor: pointer;
  font-size: 1.6rem;
  transition: transform 0.12s ease;
}

.star--button:hover {
  transform: scale(1.15);
}

.stars--small .star {
  font-size: 0.85rem;
}

.stars--large .star {
  font-size: 1.35rem;
}
</style>
