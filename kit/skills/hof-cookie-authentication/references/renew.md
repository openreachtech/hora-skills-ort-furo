# Renew

`SessionRenewer` renews the access token from the refresh cookie, **deduplicating** concurrent renewals: when several requests find the token expired at once, only the first hits the network; the rest await the same in-flight promise, held in `sessionStore.renewingPromise`.

```js
const sessionRenewer = SessionRenewer.create({ sessionStore, sessionClerk })

const renewal = await sessionRenewer.renewSession() // { accessToken, failure, errorCode, holdsRenewals }
```

```js
async renewSession ({ sentAtSequence = null } = {}) {
  const settledRenewal = this.sessionStore.settledRenewal.value

  if (this.answersFromSettledRenewal({ settledRenewal, sentAtSequence })) {
    return this.reuseSettledRenewal({ settledRenewal })
  }

  const runningPromise = this.sessionStore.renewingPromise.value

  if (runningPromise) {
    return runningPromise // join the in-flight renew, no second round-trip
  }

  const signOutSequence = this.sessionStore.signOutSequence.value // read before it queues on the lock

  const renewingPromise = this.renewAcrossTabs({ signOutSequence })
    .catch(() => ({
      accessToken: null,
      failure: this.Ctor.FAILURE.UNAVAILABLE, // a lock request the browser refused, for one
      errorCode: null,
      holdsRenewals: false,
    }))

  this.sessionStore.renewingPromise.value = renewingPromise

  try {
    const renewal = await renewingPromise

    this.sessionStore.settledRenewal.value = {
      sequence: this.settledSequence + 1,
      failure: renewal.failure,
      errorCode: renewal.errorCode,
      holdsRenewals: renewal.holdsRenewals,
      heldToken: renewal.holdsRenewals
        ? this.sessionClerk.retrieveToken() // the token the conflict found
        : null,
    }

    return renewal
  } finally {
    this.sessionStore.renewingPromise.value = null
  }
}

answersFromSettledRenewal ({ settledRenewal, sentAtSequence }) {
  if (sentAtSequence === null || !settledRenewal) {
    return false // the gateway renews afresh
  }

  return this.holdsRenewals({ settledRenewal })
    || settledRenewal.sequence > sentAtSequence
}

holdsRenewals ({ settledRenewal }) {
  return settledRenewal.holdsRenewals
    && settledRenewal.heldToken === this.sessionClerk.retrieveToken() // a new sign-in releases it
}

get settledSequence () {
  return this.sessionStore.settledRenewal.value?.sequence
    ?? 0
}

reuseSettledRenewal ({ settledRenewal }) {
  return {
    accessToken: settledRenewal.failure
      ? null
      : this.sessionClerk.retrieveToken(),
    failure: settledRenewal.failure,
    errorCode: settledRenewal.errorCode,
    holdsRenewals: settledRenewal.holdsRenewals,
  }
}
```

The rejection is caught before the promise is shared, so a caller that joined the renewal receives the same failure instead of the rejection.

A renewal resolves the new access token with `failure: null`, or `accessToken: null` with one of two failures, and the two lead to different screens ([refused or unavailable](#refused-or-unavailable)). `errorCode` is the code the renewal failed with, for the request runner to hand on. `holdsRenewals` is true for a rotation conflict alone ([a rotation another request won](#a-rotation-another-request-won)).

**One renewal answers every request sent before it settled.** A request that went out before a renewal and finds its token expired only after the renewal settled passes `sentAtSequence`, the `settledSequence` it read before it went out, and receives the settled outcome instead of renewing again. Without it, two requests of one page that both find the token expired, one answered after the other's renewal settled, renew twice, and after a rotation conflict the second renewal may present the spent cookie, which the backend answers as reuse. The gateway passes nothing, so the renewal of a reload runs afresh.

## One sign-out per refused renewal

The request runner revokes a refused session, and every request that shared the refusal reaches that branch together. The store keeps the sequence of the renewal whose session was revoked, so the first request claims the sign-out and the rest return at once.

```js
claimRefusalRevocation () {
  const sequence = this.settledSequence

  if (this.sessionStore.revokedSequence.value === sequence) {
    return false // another request already signs this refusal out
  }

  this.sessionStore.revokedSequence.value = sequence

  return true
}
```

The claim reads and writes in one synchronous step, so two requests resumed from the same renewal cannot both win it.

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

async renewAcrossTabs ({ signOutSequence }) {
  if (this.renewalLocks === null) {
    return this.renewToken({ signOutSequence }) // no Web Locks API: deduplicated inside the tab only
  }

  return this.renewalLocks.request(
    this.Ctor.LOCK_NAME,
    () => this.renewToken({ signOutSequence }) // held until this settles, a rejection included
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
async renewToken ({ signOutSequence = this.sessionStore.signOutSequence.value } = {}) {
  const payload = this.buildRenewPayload()

  const capsule = await this.renewLauncherFactory.create()
    .launchRequest({
      payload,
    })

  if (this.sessionStore.signOutSequence.value !== signOutSequence) {
    return {
      accessToken: null,
      failure: this.Ctor.FAILURE.UNAVAILABLE, // a sign-out cleared the token while it waited: an answer of the old session
      errorCode: capsule.Ctor.networkErrorCode,
      holdsRenewals: false,
    }
  }

  if (capsule.hasError()) {
    return {
      accessToken: null,
      failure: this.resolveFailure({
        capsule,
      }),
      errorCode: capsule.getErrorMessage(),
      holdsRenewals: capsule.isRefreshTokenRotationConflict(),
    }
  }

  const accessToken = capsule.accessToken
    ?? null

  if (!accessToken) {
    return {
      accessToken: null,
      failure: this.Ctor.FAILURE.UNAVAILABLE, // no token and no refusal code: a proxy's JSON 502, for one
      errorCode: capsule.Ctor.networkErrorCode,
      holdsRenewals: false,
    }
  }

  this.sessionClerk.saveToken({
    token: accessToken,
  })

  return {
    accessToken,
    failure: null,
    errorCode: null,
    holdsRenewals: false,
  }
}
```

- **Abort the request instead of racing it.** A `Promise.race` between `renewToken()` and a timer settles the lock while the request is still in flight, which reopens the race between tabs that the lock exists to close. The payload timeout aborts the request itself, so the lock is released once the browser has stopped waiting.
- **The timeout bounds the HTTP wait, and the lock lasts until `renewToken()` settles.** The launcher still awaits its `afterRequest` hook after a timed-out request, so a renew launcher whose hook waits on something keeps the lock for that long. Keep the hook of the renew launcher free of anything that waits.
- **The abort stops the browser, and the backend may have finished.** A renewal that reached the backend before the timeout may already have rotated the cookie. Where the browser stored the new cookie before the abort, the next tab presents it and renews normally. Where it never received the new cookie, the next tab presents the retired one, and the backend answers it as reuse, the same outcome as a tab closed during its renewal.
- **A timed-out renewal counts as an unavailable one.** The backend never answered about the cookie, so the gateway shows the error page instead of the sign-in form ([gateway](./gateway.md)), and the request runner keeps the session ([request-healing](./request-healing.md)). Keep the timeout well above a normal renewal, so only a request that has truly stalled reaches it.
- **The timer starts in the fetcher, after the request and its body are built**, which is also after the launcher's `beforeRequest` hook. For XHR it still covers reading that body back out of the request, which `XMLHttpFetcher` does before it sends. It stops once the whole response body has arrived or the request has failed. `0`, the furo default, waits without limit.
- **It needs `@openreachtech/furo` 2.0.0 or later**, which the boilerplate carries from release 3.2.1 (`@openreachtech/furo-nuxt` 3). The furo 1.x launcher has no timeout and ignores the getter, so on an older boilerplate a stalled renewal still holds the lock for as long as it hangs.

## A renewal answered during a sign-out

A sign-out that begins while a renewal is in flight must not see that renewal's token land after it. Without a check, the sign-out clears the token, the renewal answers a moment later and saves its own, and a route guard that checks for a token lets the signed-out user back in.

- **The sign-out waits for a renewal already in flight** before it sends ([sign-out](./sign-out.md)). That renewal saves its token first, and the sign-out clears it.
- **The sign-out counts itself in `sessionStore.signOutSequence` as it clears the token**, and only then. A sign-out the server did not confirm keeps the token, so it counts nothing.
- **A renewal reads `signOutSequence` before it queues on the lock**, and once it is answered, reads it again before anything else. A changed sequence means a sign-out cleared the token while the renewal waited, so the answer belongs to the old session: a token is dropped, and a refusal is not read as one. Either way the renewal resolves as unavailable, so the request runner neither retries the old request with a new sign-in's token nor revokes the new session.
- **The check covers this tab only.** A renewal in another tab still runs under the renewal lock, and that tab clears its own token once its next request finds the session revoked.

## Refused or unavailable

Only two answers mean the session is gone. A rotation another request won is not one of them ([a rotation another request won](#a-rotation-another-request-won)). The backend raises `Unauthenticated` when the refresh cookie is missing, expired or revoked, and `RefreshTokenReused` when a spent cookie comes back ([[hor-cookie-authentication]]). Every other failure says nothing about the cookie, which may still be valid: a timeout, no connection, a `502` from the same-origin proxy while the backend is down ([[hof-error-handling]]), or a backend error such as a data store it cannot reach.

```js
static get FAILURE () {
  return {
    REFUSED: 'refused', // the backend turned the cookie down: no session
    UNAVAILABLE: 'unavailable', // no verdict on the cookie: the session may still stand
  }
}

resolveFailure ({ capsule }) {
  if (capsule.isUnauthenticated() || capsule.isRefreshTokenReused()) {
    return this.Ctor.FAILURE.REFUSED
  }

  return this.Ctor.FAILURE.UNAVAILABLE
}
```

- **List the refusals, never the outages.** The outages have no fixed set of codes, since a data-store error reaches the browser in whatever form the backend's error handling gives it. Two named codes are the only answer that can be checked, so everything else falls through to `UNAVAILABLE`, an answer without an error and without a token included. A proxy that answers `502` with a JSON body of its own parses without an error, and it says nothing about the cookie either.
- **Never read an outage as "no session".** Reloading a guarded page while the backend is down would land a signed-in user on an empty sign-in form, with nothing to say that the server is the problem, and the request runner would sign out a session that would have renewed a minute later.

## A rotation another request won

The backend raises `RefreshTokenRotationConflict` when the presented cookie was live as it read it, but another request spent or revoked it before the rotation ([[hor-cookie-authentication]]). Nothing is revoked and the cookie is left alone. It is no refusal, so `resolveFailure()` lets it fall through to `UNAVAILABLE`.

- **Never resend the renewal on its own, at once or after a delay, and never sign out on it.** The code says nothing about whether the winner's next cookie has reached this browser. A resend that still carries the cookie both requests presented reads a spent row, and the backend answers it as reuse and revokes the series for every tab, the winner's included.
- **Hold every renewal a request asks for until the page reloads.** Nothing tells the tab when the winner's `Set-Cookie` has landed, and a page that polls or sends one request after another would otherwise renew right after the conflict, with the cookie it just presented. The settled conflict carries `holdsRenewals`, and `renewSession()` answers every later request from it, so each one hands the screen the conflict's code. A reload empties the store, and its gateway renews afresh. A sign-in in the same tab replaces the token the conflict found, and that releases the hold. The store keeps the rest of the settled renewal, so a request of the previous session still answered late reads its outcome instead of renewing for the new one.
- **The next renewal comes from that reload**, under the renewal lock, and presents whatever cookie the browser holds by then:

| The browser holds | The next renewal ends in |
| :-- | :-- |
| the winner's cookie, set by its `Set-Cookie` | a fresh pair, as any other renewal |
| the cookie it presented, because the winner's never reached it | `RefreshTokenReused`, and the series is revoked |
| a cookie whose series a sign-out revoked after the read | `Unauthenticated` |

- **The renewal lock keeps the conflict rare.** Within one browser the tabs renew one at a time, so the conflict arises mostly where the lock does not reach: a page served from an insecure context, a server-side caller, or another client sharing the cookie.

Keeping the session on a conflict is what the backend requires, and which version of this skill does so is fixed:

| `@openreachtech/hora-skills-ort-furo` | What the request runner does on a conflict |
| :-- | :-- |
| `0.12.0` and earlier | treats it as any failed renewal, and signs out |
| `0.13.0` | classifies the code, and keeps the session |
| `0.13.1` and later | keeps the session, and holds the renewals requests ask for until a reload |

Each caller turns the two failures into a different outcome. The gateway ([gateway](./gateway.md)) sends a refused session to sign-in and an unavailable one to the error page, and the request runner ([request-healing](./request-healing.md)) revokes only a refused session.
