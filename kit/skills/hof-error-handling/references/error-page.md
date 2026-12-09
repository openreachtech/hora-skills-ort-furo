# The Nuxt error page — `error.vue`

`error.vue` (repo root) receives the `NuxtError` prop and delegates to `ErrorPageContext` (`app/vue/contexts/ErrorPageContext.js`):

```js
const context = ErrorPageContext.create({
  props,
  componentContext,
})
  .setupComponent()
```

It renders `context.errorStatusCode` + `context.errorMessage` with a "return home" link. The label is a locale path rendered with `t('actions.returnHome')` so the page follows the active language — matching the [dictionaries](dictionaries.md).

**A `503` says that the session could not be checked for now and offers a reload.** It names no cause: the backend may be down, or it may have answered that another request rotated the session first. The session gateway raises it when a renewal gets no verdict on the cookie ([[hof-cookie-authentication]]). The session could not be checked, and it may still stand, so the reload, which runs the gateway again, is the way back. A link home would fail the same way, and the sign-in form would ask for a password the user may not need.
