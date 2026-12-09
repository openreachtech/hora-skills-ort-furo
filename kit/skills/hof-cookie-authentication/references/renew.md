# Renew

`SessionRenewer` renews the access token from the refresh cookie, **deduplicating** concurrent renewals: when several requests find the token expired at once, only the first hits the network; the rest await the same in-flight promise, held in `sessionStore.renewingPromise`.

```js
const sessionRenewer = SessionRenewer.create({ sessionStore, sessionClerk })

const accessToken = await sessionRenewer.renewSession() // string | null
```

```js
async renewSession () {
  const runningPromise = this.sessionStore.renewingPromise.value

  if (runningPromise) {
    return runningPromise // join the in-flight renew, no second round-trip
  }

  const renewingPromise = this.renewAcrossTabs()

  this.sessionStore.renewingPromise.value = renewingPromise

  try {
    return await renewingPromise
  } catch {
    return null // a lock request the browser refused, for one
  } finally {
    this.sessionStore.renewingPromise.value = null
  }
}
```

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
    return this.renewToken() // no Web Locks API: deduplicated inside the tab only
  }

  return this.renewalLocks.request(
    this.Ctor.LOCK_NAME,
    () => this.renewToken() // held until this settles, a rejection included
  )
}
```

- **The lock manager is injected**, as `renewalLocks`, and `create()` defaults it to `resolveRenewalLocks()`. A test passes a fake, or `null` for the fallback.
- **`null` is a supported case.** The lock is taken in the browser only, and `navigator.locks` exists there only in a secure context. On the server, or in an insecure context, the renewal goes out at once, as it did before the lock.
- **The lock is held for one request and nothing else.** Nothing is awaited inside it but `renewToken()`, so each tab holds it for one round-trip, and a tab waits one round-trip for every tab queued ahead of it. A request that never answers holds the queue only until its timeout aborts it, as the section on a stalled renewal below shows.

The network call sends the refresh cookie with `credentials: 'include'`, then stores the new token through the clerk ([session-state](./session-state.md)). The renew launcher is **injected** (defaults to the renewAccessToken client — [auth-clients](./auth-clients.md)), never a hard import — a session class importing a launcher that extends the app base launcher would form an ES-module cycle.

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

The abort reaches `renewToken()` as a capsule, never as a rejection. The launcher resolves a capsule whose `hasTimeoutError()` is true and whose `getErrorMessage()` returns `192.X000.003`. `renewToken()` stores a token only from a capsule without an error, so a timed-out renewal resolves `null`, the lock callback settles, and the next tab takes the lock.

```js
async renewToken () {
  const payload = this.buildRenewPayload()

  const capsule = await this.renewLauncherFactory.create()
    .launchRequest({
      payload,
    })

  if (capsule.hasError()) {
    return null // a timeout (192.X000.003) ends here too
  }

  this.sessionClerk.saveToken({
    token: capsule.accessToken,
  })

  return this.sessionClerk.retrieveToken()
}
```

- **Abort the request instead of racing it.** A `Promise.race` between `renewToken()` and a timer settles the lock while the request is still in flight, which reopens the race between tabs that the lock exists to close. The payload timeout aborts the request itself, so the lock is released once the browser has stopped waiting.
- **The timeout bounds the HTTP wait, and the lock lasts until `renewToken()` settles.** The launcher still awaits its `afterRequest` hook after a timed-out request, so a renew launcher whose hook waits on something keeps the lock for that long. Keep the hook of the renew launcher free of anything that waits.
- **The abort stops the browser, and the backend may have finished.** A renewal that reached the backend before the timeout may already have rotated the cookie. Where the browser stored the new cookie before the abort, the next tab presents it and renews normally. Where it never received the new cookie, the next tab presents the retired one, and the backend answers it as reuse, the same outcome as a tab closed during its renewal.
- **A timed-out renewal counts as a failed one.** `renewSession()` resolves `null`, so the gateway finds no session ([gateway](./gateway.md)), and the request runner revokes the session ([request-healing](./request-healing.md)). Keep the timeout well above a normal renewal, so only a request that has truly stalled reaches it.
- **The timer starts in the fetcher, before the request body is built and the request is sent**, which is after the launcher's `beforeRequest` hook. It stops once the whole response body has arrived or the request has failed. `0`, the furo default, waits without limit.
- **It needs `@openreachtech/furo` 2.0.0 or later**, which the boilerplate carries from release 3.2.1 (`@openreachtech/furo-nuxt` 3). The furo 1.x launcher has no timeout and ignores the getter, so on an older boilerplate a stalled renewal still holds the lock for as long as it hangs.

`renewSession()` returns `null` on failure; the caller — the gateway ([gateway](./gateway.md)) or the request runner ([request-healing](./request-healing.md)) — treats `null` as "could not renew".
