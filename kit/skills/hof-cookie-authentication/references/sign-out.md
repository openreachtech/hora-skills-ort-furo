# Sign-out

Sign-out revokes the server session **before** dropping the in-memory token, and drops it only once the server has answered that no session stands, so a failed revoke never orphans a live server session behind a cleared client. `SessionRevoker` (a plain class) owns the mechanism; a UI control calls it.

```js
async revokeSession () {
  const capsule = await this.sendSignOut() // signOut mutation — server revokes the series and clears the cookie

  if (!this.confirmsSignOut({ capsule })) {
    return {
      signedOut: false, // the token stays, so the user can try again
      capsule,
    }
  }

  this.sessionClerk.clearToken()

  return {
    signedOut: true,
    capsule,
  }
}

confirmsSignOut ({ capsule }) {
  if (!capsule.hasError()) {
    return true
  }

  return capsule.isUnauthenticated() // the cookie was already gone: no session to revoke
    || capsule.isRefreshTokenReused()
}

async sendSignOut () {
  const payload = this.buildSignOutPayload()

  return this.signOutLauncherFactory.create()
    .launchRequest({
      payload,
    })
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

**Read the answer before the token is cleared.** The furo launcher resolves a capsule for a request that never reached the server, a timeout or a lost connection included, so awaiting `sendSignOut()` says nothing about the session. Clearing the token on such a capsule leaves the refresh cookie live while the page reads as signed out, and the next reload signs the user back in. Only an answer without an error, or one of the two refusals ([error-codes](./error-codes.md)), confirms that no session stands.

The signOut launcher class is injected as `signOutLauncherFactory` (defaults to the signOut client, [auth-clients](./auth-clients.md)), the same way and for the same reason as the renew launcher ([renew](./renew.md)). Its static `createPayload()` builds the payload, and its `create()` builds the launcher.

## UI trigger

A sign-out control (for example in `layouts/default`) calls `revokeSession()` then redirects — the redirect is the caller's, not the revoker's:

```js
const signOut = await sessionRevoker.revokeSession()

if (!signOut.signedOut) {
  this.signOutErrorCodeRef.value = signOut.capsule.getErrorMessage() // stay on the page
  return
}

await navigateTo(ROUTE_PATH.SIGN_IN)
```

When the server could not be reached, the control stays where it is and shows the capsule's code through the error dictionary ([[hof-error-handling]]), which says that the sign-out did not go through and can be tried again. The session is still live on both ends, so the page keeps working.

Build the control and its context with [[hof-furo-context-patterns]]; keep the logic off the template ([[hof-prohibits]]).
