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

**It replaces the boilerplate's `middleware/000.gateway.global.js`, in that file.** The boilerplate's
gateway lets a navigation through only when `AccessTokenClerk.create().existsToken()` finds a token
in local storage, and this skill writes none there. Nuxt runs every global middleware, so an app that
keeps that file beside this one sends a signed-in user to the sign-in page on every guarded
navigation. Overwrite that gateway file with the middleware below rather than adding a second one,
whatever number it carries (an app laid out as /hof-nuxt describes names it `001.gateway.global.js`),
and keep it ahead of every global middleware that reads the session. Search the app for any other
`AccessTokenClerk` call left behind.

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

  return navigateTo({
    path: ROUTE_PATH.SIGN_IN,
    query: {
      redirect: to.fullPath, // encoded whole, its own query and hash included
    },
  })
})
```

- **A refused session goes to sign-in.** The cookie is missing, expired or revoked, so signing in is the only way back.
- **The target rides `query`, never a concatenated string.** `?redirect=${to.fullPath}` leaves the target unencoded, so `/orders?state=open&page=2#history` comes back as `/orders?state=open`, its `page` read as a parameter of the sign-in page and its hash dropped.
- **An unavailable session goes to the error page.** Nothing was decided about the cookie, so the sign-in form would ask for a password the user does not need, with nothing to say why. `abortNavigation()` with a fatal error renders `error.vue` ([[hof-error-handling]]), which says that the session could not be checked for now and offers a reload of the whole page. It names no cause, because a rotation conflict reaches it as well as a server that could not be reached. The reload runs the gateway again, so once the backend answers, the user is back on the page they opened.

A public route is the sign-in path or one flagged `skipFilter` (furo `FuroMeta`). The sign-in path is a constant (`ROUTE_PATH.SIGN_IN`), not a literal, so it lives in one place ([[hof-nuxt]] for app constants and middleware).
