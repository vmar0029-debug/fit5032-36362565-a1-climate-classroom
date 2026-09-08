<template>
  <div class="page shell narrow">
    <p class="eyebrow mono">404</p>
    <h1>That page is not here</h1>
    <p class="lede">The address does not match anything in the app.</p>
    <RouterLink class="btn" to="/">Back to the library</RouterLink>
  </div>
</template>

<style scoped>
.page { padding-top: 3rem; }
.narrow { max-width: 34rem; }
.eyebrow { color: var(--ink-faint); font-size: 0.68rem; margin: 0 0 0.4rem; }
.btn { margin-top: 0.75rem; }
</style>
