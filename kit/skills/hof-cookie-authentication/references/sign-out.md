# Sign-out

Sign-out revokes the server session **before** dropping the in-memory token, so a failed revoke never orphans a live server session behind a cleared client. `SessionRevoker` (a plain class) owns the mechanism; a UI control calls it.

```js
async revokeSession () {
  await this.sendSignOut()       // signOut mutation — server revokes the series and clears the cookie
  this.sessionClerk.clearToken() // then drop the in-memory access token
}

buildSignOutPayload () {
  return this.signOutLauncherFactory.createPayload({
    variables: {},
    options: {
      credentials: 'include', // send the refresh cookie so the server can revoke it
    },
  })
}
```

The signOut launcher class is injected as `signOutLauncherFactory` (defaults to the signOut client, [auth-clients](./auth-clients.md)), the same way and for the same reason as the renew launcher ([renew](./renew.md)). Its static `createPayload()` builds the payload, and its `create()` builds the launcher.

## UI trigger

A sign-out control (for example in `layouts/default`) calls `revokeSession()` then redirects — the redirect is the caller's, not the revoker's:

```js
await sessionRevoker.revokeSession()

await navigateTo(ROUTE_PATH.SIGN_IN)
```

Build the control and its context with [[hof-furo-context-patterns]]; keep the logic off the template ([[hof-prohibits]]).
