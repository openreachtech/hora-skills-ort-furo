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
- **The lock is held for one request and nothing else.** Nothing is awaited inside it but `renewToken()`, so each tab holds it for one round-trip, and a tab waits one round-trip for every tab queued ahead of it. A request that never answers holds the queue for as long as it hangs, because the payload carries no timeout here.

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

`renewSession()` returns `null` on failure; the caller — the gateway ([gateway](./gateway.md)) or the request runner ([request-healing](./request-healing.md)) — treats `null` as "could not renew".
