<script setup>
import { computed, ref } from 'vue'

/**
 * Bar chart drawn as inline SVG (BR F.1, interactive charts).
 *
 * Hand drawn rather than pulled from a charting library, for two reasons: the
 * app only needs one chart form, and a library would add more weight than the
 * rest of the bundle for features that go unused.
 *
 * The data's job here is magnitude, so the colour is sequential: one hue, more
 * is darker. Categorical colour would imply the categories are the subject,
 * when actually the comparison is.
 *
 * A table of the same numbers sits behind a toggle, so the figures are
 * reachable without reading the picture at all (BR E.3).
 */
const props = defineProps({
  /** [{ label, value, hint? }] */
  data: { type: Array, required: true },
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  orientation: { type: String, default: 'horizontal' }, // horizontal | vertical
  valueLabel: { type: String, default: 'Count' },
  formatValue: { type: Function, default: (v) => String(v) }
})

/**
 * Sequential ramp stepped from the app's own sky hue, light to dark.
 * Validated for monotone lightness, visible step gaps, a single hue, and a
 * light end that still clears 2:1 against the white card it sits on.
 */
const RAMP = ['#8dbccd', '#6ba5ba', '#4a8da6', '#2a7490', '#0b5a77']

const hovered = ref(-1)
const showTable = ref(false)

const max = computed(() => Math.max(1, ...props.data.map((d) => d.value)))
const total = computed(() => props.data.reduce((sum, d) => sum + d.value, 0))

/** Darker means larger, so the colour reinforces the length rather than
 *  competing with it. */
function colourFor(value) {
  if (max.value === 0) return RAMP[0]
  const index = Math.round((value / max.value) * (RAMP.length - 1))
  return RAMP[Math.max(0, Math.min(RAMP.length - 1, index))]
}

function share(value) {
  return total.value === 0 ? 0 : Math.round((value / total.value) * 100)
}

// --- horizontal geometry ---------------------------------------------------
const ROW_HEIGHT = 30
const BAR_HEIGHT = 16
const LABEL_WIDTH = 120
const VALUE_WIDTH = 46

const chartHeight = computed(() => props.data.length * ROW_HEIGHT)
const trackWidth = computed(() => 420 - LABEL_WIDTH - VALUE_WIDTH)

function barWidth(value) {
  return Math.max(value > 0 ? 3 : 0, (value / max.value) * trackWidth.value)
}

// --- vertical geometry -----------------------------------------------------
const PLOT_HEIGHT = 150
const PLOT_WIDTH = 420

/** Columns divide a fixed width rather than setting it, so a five column chart
 *  and a twelve column chart render their labels at the same size. */
const COL_WIDTH = computed(() => PLOT_WIDTH / Math.max(1, props.data.length))
const vWidth = computed(() => PLOT_WIDTH)

function columnHeight(value) {
  return Math.max(value > 0 ? 3 : 0, (value / max.value) * PLOT_HEIGHT)
}

/** Gridlines at sensible intervals rather than at every integer. */
const ticks = computed(() => {
  const step = max.value <= 5 ? 1 : max.value <= 10 ? 2 : Math.ceil(max.value / 5)
  const out = []
  for (let v = 0; v <= max.value; v += step) out.push(v)
  if (out[out.length - 1] !== max.value) out.push(max.value)
  return out
})
</script>

<template>
  <figure class="chart">
    <figcaption class="chart__head">
      <div>
        <h3 class="chart__title">{{ title }}</h3>
        <p v-if="subtitle" class="chart__subtitle">{{ subtitle }}</p>
      </div>
      <button
        class="chart__toggle mono"
        type="button"
        :aria-pressed="showTable"
        @click="showTable = !showTable"
      >
        {{ showTable ? 'Chart' : 'Table' }}
      </button>
    </figcaption>

    <div v-if="!showTable" class="chart__body">
      <!-- Horizontal: long category names stay readable without rotation. -->
      <svg
        v-if="orientation === 'horizontal'"
        class="chart__svg"
        :viewBox="`0 0 420 ${chartHeight}`"
        role="img"
        :aria-label="`${title}. ${data.map((d) => `${d.label}: ${formatValue(d.value)}`).join('. ')}`"
      >
        <g
          v-for="(item, index) in data"
          :key="item.label"
          @mouseenter="hovered = index"
          @mouseleave="hovered = -1"
        >
          <!-- Transparent band so the whole row is a hit target, not just the bar. -->
          <rect :x="0" :y="index * ROW_HEIGHT" :width="420" :height="ROW_HEIGHT" fill="transparent" />

          <text
            :x="LABEL_WIDTH - 10"
            :y="index * ROW_HEIGHT + ROW_HEIGHT / 2"
            text-anchor="end"
            dominant-baseline="central"
            class="chart__label"
          >
            {{ item.label }}
          </text>

          <rect
            :x="LABEL_WIDTH"
            :y="index * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2"
            :width="trackWidth"
            :height="BAR_HEIGHT"
            rx="3"
            class="chart__track"
          />

          <rect
            :x="LABEL_WIDTH"
            :y="index * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2"
            :width="barWidth(item.value)"
            :height="BAR_HEIGHT"
            rx="3"
            :fill="colourFor(item.value)"
            :opacity="hovered === -1 || hovered === index ? 1 : 0.45"
            class="chart__bar"
          />

          <text
            :x="LABEL_WIDTH + trackWidth + 10"
            :y="index * ROW_HEIGHT + ROW_HEIGHT / 2"
            dominant-baseline="central"
            class="chart__value"
          >
            {{ formatValue(item.value) }}
          </text>
        </g>
      </svg>

      <!-- Vertical: an ordered scale reads better left to right. -->
      <svg
        v-else
        class="chart__svg"
        :viewBox="`0 0 ${vWidth} ${PLOT_HEIGHT + 34}`"
        role="img"
        :aria-label="`${title}. ${data.map((d) => `${d.label}: ${formatValue(d.value)}`).join('. ')}`"
      >
        <line
          v-for="tick in ticks"
          :key="`t-${tick}`"
          :x1="0"
          :x2="vWidth"
          :y1="PLOT_HEIGHT - (tick / max) * PLOT_HEIGHT"
          :y2="PLOT_HEIGHT - (tick / max) * PLOT_HEIGHT"
          class="chart__grid"
        />

        <g
          v-for="(item, index) in data"
          :key="item.label"
          @mouseenter="hovered = index"
          @mouseleave="hovered = -1"
        >
          <rect
            :x="index * COL_WIDTH"
            :y="0"
            :width="COL_WIDTH"
            :height="PLOT_HEIGHT + 34"
            fill="transparent"
          />

          <rect
            :x="index * COL_WIDTH + COL_WIDTH * 0.22"
            :y="PLOT_HEIGHT - columnHeight(item.value)"
            :width="COL_WIDTH * 0.56"
            :height="columnHeight(item.value)"
            rx="3"
            :fill="colourFor(item.value)"
            :opacity="hovered === -1 || hovered === index ? 1 : 0.45"
            class="chart__bar"
          />

          <text
            :x="index * COL_WIDTH + COL_WIDTH / 2"
            :y="PLOT_HEIGHT - columnHeight(item.value) - 7"
            text-anchor="middle"
            class="chart__value"
          >
            {{ formatValue(item.value) }}
          </text>

          <text
            :x="index * COL_WIDTH + COL_WIDTH / 2"
            :y="PLOT_HEIGHT + 20"
            text-anchor="middle"
            class="chart__label"
          >
            {{ item.label }}
          </text>
        </g>
      </svg>

      <p class="chart__readout mono" role="status" aria-live="polite">
        <template v-if="hovered > -1">
          <strong>{{ data[hovered].label }}</strong>
          {{ formatValue(data[hovered].value) }} &middot; {{ share(data[hovered].value) }}% of total
          <template v-if="data[hovered].hint"> &middot; {{ data[hovered].hint }}</template>
        </template>
        <template v-else>Point at a bar to read its value</template>
      </p>
    </div>

    <table v-else class="chart__table">
      <caption class="visually-hidden">{{ title }}</caption>
      <thead>
        <tr>
          <th scope="col">Category</th>
          <th scope="col">{{ valueLabel }}</th>
          <th scope="col">Share</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in data" :key="`row-${item.label}`">
          <th scope="row">{{ item.label }}</th>
          <td>{{ formatValue(item.value) }}</td>
          <td>{{ share(item.value) }}%</td>
        </tr>
      </tbody>
    </table>
  </figure>
</template>

<style scoped>
.chart {
  margin: 0;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  padding: 1.1rem 1.15rem 0.9rem;
  box-shadow: var(--shadow-sm);
}

.chart__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.9rem;
}

.chart__title {
  font-size: 0.98rem;
  margin: 0;
}

.chart__subtitle {
  margin: 0.2rem 0 0;
  font-size: 0.8rem;
  color: var(--ink-faint);
}

.chart__toggle {
  flex: 0 0 auto;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: transparent;
  color: var(--ink-soft);
  padding: 0.22rem 0.6rem;
  font-size: 0.62rem;
  cursor: pointer;
}

.chart__toggle:hover {
  border-color: var(--sky);
  color: var(--sky);
}

.chart__svg {
  width: 100%;
  height: auto;
  overflow: visible;
}

/* Text wears ink tokens, never the series colour. */
.chart__label {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 11px;
  fill: var(--ink-soft);
}

.chart__value {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  fill: var(--ink);
}

.chart__track {
  fill: var(--paper);
}

.chart__grid {
  stroke: var(--line);
  stroke-width: 1;
}

.chart__bar {
  transition: opacity 0.12s ease;
}

.chart__readout {
  margin: 0.7rem 0 0;
  padding-top: 0.6rem;
  border-top: 1px solid var(--line);
  font-size: 0.62rem;
  color: var(--ink-faint);
  min-height: 1.6rem;
}

.chart__readout strong {
  color: var(--ink);
  margin-right: 0.35rem;
}

.chart__table {
  width: 100%;
  border-collapse: collapse;
}

.chart__table th,
.chart__table td {
  text-align: left;
  padding: 0.4rem 0.5rem;
  border-bottom: 1px solid var(--line);
  font-size: 0.85rem;
}

.chart__table thead th {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.62rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}

.chart__table tbody th {
  font-weight: 400;
}
</style>
