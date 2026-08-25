# Climate Classroom

A small library of climate literacy teaching resources. Built with Vue 3 and Vite.

## Running it

```bash
npm install
npm run dev        # development server, usually http://localhost:5173
npm run build      # production build into dist/
npm run preview    # serve the production build
```

## Files

```
index.html
vite.config.js
public/data/resources.json      the catalogue, fetched at runtime
src/
  main.js                       app entry
  App.vue                       fetch, filtering, sorting, layout
  assets/main.css               design tokens and responsive breakpoints
  components/
    ResourceCard.vue            presentational card, receives a prop
    ContributeForm.vue          validated form, emits the new resource
```

## How each requirement is met

**A.1 Vue 3.** Single file components using the Composition API with `<script setup>`.
Uses `ref` and `reactive` for state, `computed` for derived data, `onMounted` for the
initial load, `v-for` and `v-if` for rendering, `v-model` on every control, props down
to `ResourceCard`, and an emit back up from `ContributeForm`. Presentation, form logic
and data handling are kept in separate components rather than one file.

**A.2 Responsiveness.** Hand written CSS with media queries at 576px, 768px, 992px,
1200px and 1400px. The card grid runs one column, then two at 576, three at 992 and
four at 1400. The filter bar and the form's three column row collapse the same way, and
the shell widens at 1200 and 1400 so text does not stretch on large displays.

**B.1 Validations.** Four types on the same form:

- required fields (title, summary, topic, year level, minutes, email)
- minimum length (title 8 characters, summary 30, with a live character counter)
- number range (year level 1 to 12, duration 5 to 240 minutes)
- email format, checked against a pattern

All rules sit in one `computed` object so messages update as the person types, but a
message only appears once the field has been left or the form has been submitted. Each
input is wired with `aria-invalid` and `aria-describedby`, and the summary banner uses
`role="alert"`.

**B.2 Dynamic data.** Nothing is hardcoded in a component. `App.vue` fetches
`public/data/resources.json` on mount, with loading, error and retry states. Search,
topic filtering, three sort orders and the summary statistics are all derived with
computed properties, and a resource added through the form appears in the same list
immediately.
