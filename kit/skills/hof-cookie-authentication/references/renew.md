# Renew

`SessionRenewer` renews the access token from the refresh cookie, **deduplicating** concurrent renewals: when several requests find the token expired at once, only the first hits the network; the rest await the same in-flight promise, held in `sessionStore.renewingPromise`.

```js
const sessionRenewer = SessionRenewer.create({ sessionStore, sessionClerk })

const renewal = await sessionRenewer.renewSession() // { accessToken, failure }
```

```js
async renewSession () {
  const runningPromise = this.sessionStore.renewingPromise.value

  if (runningPromise) {
    return runningPromise // join the in-flight renew, no second round-trip
  }

  const renewingPromise = this.renewAcrossTabs()
    .catch(() => ({
      accessToken: null,
      failure: this.Ctor.FAILURE.UNAVAILABLE, // a lock request the browser refused, for one
    }))

  this.sessionStore.renewingPromise.value = renewingPromise

  try {
    return await renewingPromise
  } finally {
    this.sessionStore.renewingPromise.value = null
  }
}
```

The rejection is caught before the promise is shared, so a caller that joined the renewal receives the same failure instead of the rejection.

A renewal resolves the new access token with `failure: null`, or `accessToken: null` with one of two failures, and the two lead to different screens ([refused or unavailable](#refused-or-unavailable)).

## One renewal at a time across the tabs

That promise deduplicates inside one tab only. Every tab of the origin holds a store of its own, while all of them share the one refresh cookie, which the backend rotates on every renewal ([[hor-cookie-authentication]]). Two tabs renewing at once present the same cookie, and the slower one presents a token already retired.

So the request runs under a lock of the Web Locks API (`navigator.locks`), requested by one name from every tab: **one tab renews at a time, and a tab that waited renews with the cookie the tab before it received.** A tab closed while its renewal is in flight releases the lock before its response lands, so the next tab may still present the retired cookie, and the backend answers that as reuse. The lock shares no access token between the tabs, so each still renews for itself, in turn.

```js
static get LOCK_NAME () {
  return 'sample-app-session-renewal' // one name per app: locks are scoped to the origin
}

static resolveRenewalLocks () {
  if (typeof window === 'undefined') {
    return null // Node has navigator.locks too, and every request on the server would queue on one lock
  }

  return navigator.locks
    ?? null
}

async renewAcrossTabs () {
  if (this.renewalLocks === null) {
    return this.settleConflict({
      renewal: await this.renewToken(), // no Web Locks API: deduplicated inside the tab only
    })
  }

  const renewal = await this.renewUnderLock()

  if (renewal.failure !== this.Ctor.FAILURE.CONFLICT) {
    return renewal
  }

  return this.settleConflict({
    renewal: await this.renewUnderLock(), // once more, in a new turn of the lock
  })
}

renewUnderLock () {
  return this.renewalLocks.request(
    this.Ctor.LOCK_NAME,
    () => this.renewToken() // held until this settles, a rejection included
  )
}
```

- **The lock manager is injected**, as `renewalLocks`, and `create()` defaults it to `resolveRenewalLocks()`. A test passes a fake, or `null` for the fallback.
- **`null` is a supported case.** The lock is taken in the browser only, and `navigator.locks` exists there only in a secure context. On the server, or in an insecure context, the renewal goes out at once, as it did before the lock.
- **The lock is held for one request and nothing else.** Nothing is awaited inside it but `renewToken()`, so each tab holds it for one round-trip, and a tab waits one round-trip for every tab queued ahead of it. A request that never answers holds the queue only until its timeout aborts it, as the section on a stalled renewal below shows.

The network call sends the refresh cookie with `credentials: 'include'`, then stores the new token through the clerk ([session-state](./session-state.md)). The renew launcher class is **injected** as `renewLauncherFactory` (defaults to the renewAccessToken client, [auth-clients](./auth-clients.md)), never a hard import — a session class importing a launcher that extends the app base launcher would form an ES-module cycle.

```js
buildRenewPayload () {
  return this.renewLauncherFactory.createPayload({
    variables: {},
    options: {
      credentials: 'include', // send the refresh cookie
    },
  })
}
```

## A renewal that never answers

The renewal payload bounds its own request, so a renewal that stalls cannot hold the lock and block every other tab. `@openreachtech/furo` 2 reads `timeoutMilliseconds` from the payload class. The launcher passes it to the fetcher, and the fetcher aborts the XHR request once the time runs out, a stalled body download included.

```js
// on the renewAccessToken payload class
static get timeoutMilliseconds () {
  return 10000 // the app picks it, well above one renewal round-trip
}
```

The abort reaches `renewToken()` as a capsule, never as a rejection. The launcher resolves a capsule whose `hasTimeoutError()` is true and whose `getErrorMessage()` returns `192.X000.003`. `renewToken()` stores a token only from a capsule without an error, so a timed-out renewal resolves a failure, the lock callback settles, and the next tab takes the lock.

```js
async renewToken () {
  const payload = this.buildRenewPayload()

  const capsule = await this.renewLauncherFactory.create()
    .launchRequest({
      payload,
    })

  if (capsule.hasError()) {
    return {
      accessToken: null,
      failure: this.resolveFailure({
        capsule,
      }),
    }
  }

  this.sessionClerk.saveToken({
    token: capsule.accessToken,
  })

  const accessToken = this.sessionClerk.retrieveToken()

  return {
    accessToken,
    failure: accessToken
      ? null
      : this.Ctor.FAILURE.UNAVAILABLE, // no token and no refusal code: a proxy's JSON 502, for one
  }
}
```

- **Abort the request instead of racing it.** A `Promise.race` between `renewToken()` and a timer settles the lock while the request is still in flight, which reopens the race between tabs that the lock exists to close. The payload timeout aborts the request itself, so the lock is released once the browser has stopped waiting.
- **The timeout bounds the HTTP wait, and the lock lasts until `renewToken()` settles.** The launcher still awaits its `afterRequest` hook after a timed-out request, so a renew launcher whose hook waits on something keeps the lock for that long. Keep the hook of the renew launcher free of anything that waits.
- **The abort stops the browser, and the backend may have finished.** A renewal that reached the backend before the timeout may already have rotated the cookie. Where the browser stored the new cookie before the abort, the next tab presents it and renews normally. Where it never received the new cookie, the next tab presents the retired one, and the backend answers it as reuse, the same outcome as a tab closed during its renewal.
- **A timed-out renewal counts as an unavailable one.** The backend never answered about the cookie, so the gateway shows the error page instead of the sign-in form ([gateway](./gateway.md)), and the request runner keeps the session ([request-healing](./request-healing.md)). Keep the timeout well above a normal renewal, so only a request that has truly stalled reaches it.
- **The timer starts in the fetcher, after the request and its body are built**, which is also after the launcher's `beforeRequest` hook. It stops once the whole response body has arrived or the request has failed. `0`, the furo default, waits without limit.
- **It needs `@openreachtech/furo` 2.0.0 or later**, which the boilerplate carries from release 3.2.1 (`@openreachtech/furo-nuxt` 3). The furo 1.x launcher has no timeout and ignores the getter, so on an older boilerplate a stalled renewal still holds the lock for as long as it hangs.

## Refused or unavailable

Only two answers mean the session is gone, and one more asks for another try ([a rotation another request won](#a-rotation-another-request-won)). The backend raises `Unauthenticated` when the refresh cookie is missing, expired or revoked, and `RefreshTokenReused` when a spent cookie comes back ([[hor-cookie-authentication]]). Every other failure says nothing about the cookie, which may still be valid: a timeout, no connection, a `502` from the same-origin proxy while the backend is down ([[hof-error-handling]]), or a backend error such as a data store it cannot reach.

```js
static get FAILURE () {
  return {
    REFUSED: 'refused', // the backend turned the cookie down: no session
    UNAVAILABLE: 'unavailable', // no verdict on the cookie: the session may still stand
    CONFLICT: 'conflict', // another request rotated the cookie first: never leaves the renewer
  }
}

resolveFailure ({ capsule }) {
  if (capsule.isUnauthenticated() || capsule.isRefreshTokenReused()) {
    return this.Ctor.FAILURE.REFUSED
  }

  if (capsule.isRefreshTokenRotationConflict()) {
    return this.Ctor.FAILURE.CONFLICT
  }

  return this.Ctor.FAILURE.UNAVAILABLE
}
```

- **List the refusals, never the outages.** The outages have no fixed set of codes, since a data-store error reaches the browser in whatever form the backend's error handling gives it. Two named codes are the only answer that can be checked, so everything else falls through to `UNAVAILABLE`, an answer without an error and without a token included. A proxy that answers `502` with a JSON body of its own parses without an error, and it says nothing about the cookie either.
- **Never read an outage as "no session".** Reloading a guarded page while the backend is down would land a signed-in user on an empty sign-in form, with nothing to say that the server is the problem, and the request runner would sign out a session that would have renewed a minute later.

## A rotation another request won

The backend raises `RefreshTokenRotationConflict` when the presented cookie was live as it read it, but another request spent or revoked it before the rotation ([[hor-cookie-authentication]]). Nothing is revoked and the cookie is left alone, so one more renewal ends in a fresh pair after a lost race, or in `Unauthenticated` after a revocation.

```js
settleConflict ({ renewal }) {
  if (renewal.failure !== this.Ctor.FAILURE.CONFLICT) {
    return renewal
  }

  return {
    accessToken: null,
    failure: this.Ctor.FAILURE.UNAVAILABLE, // a second conflict, or no lock to order the retry
  }
}
```

- **Renew once more, in a new turn of the lock, and never inside the callback that saw the conflict.** A retry sent while the browser still holds the cookie it first presented reads the spent row, and the backend answers it as reuse and revokes the series. A new turn of the lock is the earliest point at which the winning renewal's cookie can have landed.
- **Without the Web Locks API there is no retry.** Nothing orders the tabs, so nothing says when the winner's cookie has landed, and the conflict resolves `UNAVAILABLE`.
- **The conflict never leaves the renewer.** A second conflict, like the first one without a lock, resolves `UNAVAILABLE`, so the callers see only the two failures below and neither signs out nor revokes.
- **A winner that never stores its cookie still ends the series.** Where the winning request came from a tab closed during its renewal, its cookie may never land, and the retry presents the spent one. The backend answers it as reuse, as it answers the next tab after such a close today.

Each caller turns the two failures into a different outcome. The gateway ([gateway](./gateway.md)) sends a refused session to sign-in and an unavailable one to the error page, and the request runner ([request-healing](./request-healing.md)) revokes only a refused session.
