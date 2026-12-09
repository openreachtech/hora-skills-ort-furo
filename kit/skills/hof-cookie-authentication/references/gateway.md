# Route gateway

The global middleware ensures a session on guarded navigation. The decision lives in `SessionGatekeeper` (a testable class); the middleware is a thin Nuxt-context bridge.

```js
async establishSession () {
  if (this.sessionClerk.existsToken()) {
    return null // a token is already held: no failure
  }

  const renewal = await this.sessionRenewer.renewSession() // from the cookie ([renew](./renew.md))

  return renewal.failure
}
```

The in-memory token is lost on reload, so renewing here re-establishes the session across reload and direct-URL open. Renew happens **only when no token is held** — mid-session expiry is covered by the request runner's retry ([request-healing](./request-healing.md)), not by renewing on every navigation.

`establishSession()` resolves `null` once a session stands, or the failure of the renewal, refused or unavailable ([renew](./renew.md#refused-or-unavailable)).

## The middleware

```js
export default defineNuxtRouteMiddleware(async to => {
  if (isPublicRoute({ routeTo: to })) {
    return goNextAsIs()
  }

  const gatekeeper = createSessionGatekeeper() // builds store → clerk → renewer → gatekeeper

  const failure = await gatekeeper.establishSession()

  if (failure === null) {
    return goNextAsIs()
  }

  if (failure === SessionRenewer.FAILURE.UNAVAILABLE) {
    return abortNavigation(createError({
      statusCode: 503, // the error page, never the sign-in form: the session may still stand
      fatal: true, // without it, a client-side navigation aborts with no error page
    }))
  }

  return navigateTo(`${ROUTE_PATH.SIGN_IN}?redirect=${to.fullPath}`)
})
```

- **A refused session goes to sign-in.** The cookie is missing, expired or revoked, so signing in is the only way back.
- **An unavailable session goes to the error page.** Nothing was decided about the cookie, so the sign-in form would ask for a password the user does not need, with nothing to say that the server is the problem. `abortNavigation()` with a fatal error renders `error.vue` ([[hof-error-handling]]), which says that the server could not be reached and offers a reload of the whole page. The reload runs the gateway again, so once the backend answers, the user is back on the page they opened.

A public route is the sign-in path or one flagged `skipFilter` (furo `FuroMeta`). The sign-in path is a constant (`ROUTE_PATH.SIGN_IN`), not a literal, so it lives in one place ([[hof-nuxt]] for app constants and middleware).
