# Sign-out

Sign-out revokes the server session **before** dropping the in-memory token, and drops it only once the server has answered that it signed out, so a failed revoke never orphans a live server session behind a cleared client. `SessionRevoker` (a plain class) owns the mechanism; a UI control calls it.

```js
async revokeSession ({ isRefused = false } = {}) {
  await this.sessionStore.renewingPromise.value // a renewal in flight lands first; it never rejects

  const capsule = await this.sendSignOut() // signOut mutation — server revokes the series and clears the cookie

  if (!isRefused && !this.confirmsSignOut({ capsule })) {
    return {
      signedOut: false, // the token stays, so the user can try again
      capsule,
    }
  }

  this.sessionStore.signOutSequence.value += 1 // a renewal still in flight drops its token
  this.sessionClerk.clearToken()

  return {
    signedOut: true,
    capsule,
  }
}

confirmsSignOut ({ capsule }) {
  if (capsule.hasError()) {
    return false
  }

  return capsule.isSignedOut === true // a proxy's JSON 502 parses without an error, and says nothing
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

**Read the answer before the token is cleared.** The furo launcher resolves a capsule for a request that never reached the server, a timeout or a lost connection included, so awaiting `sendSignOut()` says nothing about the session. Clearing the token on such a capsule leaves the refresh cookie live while the page reads as signed out, and the next reload signs the user back in. Only `isSignedOut: true` confirms it. The backend answers a missing or unmatched cookie with success as well ([[hor-cookie-authentication]]), so a sign-out never needs a refusal code to count as done.

**Let a renewal in flight land before the sign-out goes out.** A renewal answered after the token was cleared would write it back ([renew](./renew.md#a-renewal-answered-during-a-sign-out)). Waiting for it also means the sign-out presents the cookie that renewal rotated to, so the backend revokes the live series. The wait is as long as the renewal, which its payload timeout bounds on `@openreachtech/furo` 2 ([renew](./renew.md#a-renewal-that-never-answers)); on furo 1.x a stalled renewal stalls the sign-out with it.

**A refused session drops the token whatever the sign-out answers.** The request runner passes `isRefused: true` once the backend has refused the renewal ([request-healing](./request-healing.md)). The session is already gone on the server, so the sign-out only clears the cookie, and a token kept after a lost answer would let the gateway pass a page whose every request fails.

The revoker takes `sessionStore` beside `sessionClerk`, to wait on `renewingPromise` and to count `signOutSequence`. The signOut launcher class is injected as `signOutLauncherFactory` (defaults to the signOut client, [auth-clients](./auth-clients.md)), the same way and for the same reason as the renew launcher ([renew](./renew.md)). Its static `createPayload()` builds the payload, and its `create()` builds the launcher.

## UI trigger

A sign-out control (for example in `layouts/default`) calls `revokeSession()` then redirects — the redirect is the caller's, not the revoker's:

```js
const signOut = await sessionRevoker.revokeSession()

if (!signOut.signedOut) {
  this.signOutErrorCodeRef.value = signOut.capsule.getErrorMessage()
    ?? signOut.capsule.Ctor.networkErrorCode // an answer without isSignedOut carries no code
  return
}

await navigateTo(ROUTE_PATH.SIGN_IN)
```

When the sign-out is not confirmed, the control stays where it is and shows the capsule's code through the error dictionary ([[hof-error-handling]]), which says that the sign-out did not go through and can be tried again. The session is still live on both ends, so the page keeps working.

Build the control and its context with [[hof-furo-context-patterns]]; keep the logic off the template ([[hof-prohibits]]).
