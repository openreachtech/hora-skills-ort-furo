# Request healing

Every request carries the access token and self-heals on an auth failure. Three pieces:

- `SessionRequestAuthorizer` — attaches the in-memory token to the request as a header.
- `SessionRequestRunner` — the decision: renew + retry on `Unauthenticated`, revoke on `RefreshTokenReused` or a refused renewal.
- `useAppGraphqlClient` — the thin Nuxt-context bridge wrapping furo's `useGraphqlClient` ([[hof-graphql]]).

## Attach the token per request

The payload is token-free, so the token is added per request as a header — read at call time, so the retry after a renew carries the fresh one.

```js
buildAuthenticatedRequestArguments ({ requestArguments }) {
  const token = this.sessionClerk.retrieveToken()

  if (!token) {
    return requestArguments
  }

  return {
    ...requestArguments,
    options: this.buildOptionsWithToken({
      options: requestArguments.options,
      token,
    }),
  }
}
// buildOptionsWithToken merges { headers: { [HEADER_KEY.ACCESS_TOKEN]: token } }
```

## The heal decision

`runRequest({ launchRequest })` runs the request thunk, then inspects the capsule (the checks are [error-codes](./error-codes.md)):

```js
async runRequest ({ launchRequest }) {
  const sentAtSequence = this.sessionRenewer.settledSequence // read before the request goes out

  const capsule = await launchRequest()

  if (capsule.isRefreshTokenReused()) {
    await this.sessionRevoker.revokeSession() // reuse ⇒ sign out, no retry
    return capsule
  }

  if (!capsule.isUnauthenticated()) {
    return capsule // success, or an unrelated error
  }

  return this.recoverUnauthenticatedRequest({ launchRequest, capsule, sentAtSequence })
}

async recoverUnauthenticatedRequest ({ launchRequest, capsule, sentAtSequence }) {
  const renewal = await this.sessionRenewer.renewSession({ sentAtSequence }) // deduped ([renew](./renew.md))

  if (renewal.failure === SessionRenewer.FAILURE.REFUSED) {
    if (this.sessionRenewer.claimRefusalRevocation()) {
      await this.sessionRevoker.revokeSession({ isRefused: true }) // once per refused renewal
    }

    return capsule
  }

  if (renewal.failure !== null) {
    return this.buildUnavailableCapsule({ capsule, renewal }) // keep the session
  }

  return launchRequest() // retry exactly once
}

buildUnavailableCapsule ({ capsule, renewal }) {
  return capsule.Ctor.create({
    responseParcel: capsule.responseParcel,
    payload: capsule.payload,
    result: {
      data: null,
      errors: [
        {
          message: renewal.errorCode
            ?? capsule.Ctor.networkErrorCode,
        },
      ],
    },
  })
}
```

**Revoke a refused session once.** Every request that shared the refused renewal, or was answered from it, reaches this branch, and only the first to claim the renewal's sequence sends the sign-out ([renew](./renew.md#one-sign-out-per-refused-renewal)).

**Revoke only a refused session.** An unavailable renewal carries no verdict on the refresh cookie, so revoking could sign out a session that renews once the backend answers again ([renew](./renew.md#refused-or-unavailable)). The runner returns a capsule of the same operation that carries the renewal's error code in place of `Unauthenticated`, so the screen says why the request could not go through, a rotation conflict or a server that could not be reached, through the same dictionary as any other error ([[hof-error-handling]]). A request sent later that finds its token expired renews again, unless the renewal ended in a rotation conflict, which holds every renewal a request asks for until the page reloads ([renew](./renew.md#a-rotation-another-request-won)).

**Read the rebuilt capsule by its code.** It keeps the `responseParcel` of the request that was answered `Unauthenticated`, and furo's own checks, `hasTimeoutError()` and `hasNetworkError()` among them, read that parcel rather than the code. A renewal that timed out therefore hands the screen a capsule whose `hasTimeoutError()` is `false` and whose `getErrorMessage()` is `192.X000.003`. Branch on `getErrorMessage()` through the error dictionary ([[hof-error-handling]]), never on the parcel checks.

The retry is a second call of the same thunk, so it is bounded to one — the runner never loops. It takes a thunk, not a launcher, so it is launcher-agnostic and unit-testable with a fake.

## The composable

`useAppGraphqlClient(Launcher)` (in `composables/`) builds the chain from the store, wraps `useGraphqlClient({ Launcher })`, and routes each sender through the runner, attaching the token inside the thunk:

```js
const capsuleRef = ref(client.capsuleRef.value) // the screen's own, set only to a settled capsule

const runHealedRequest = async ({ sendRequest, requestArguments = {} }) => {
  const launchRequest = async () => {
    const authenticatedRequestArguments = sessionAuthorizer.buildAuthenticatedRequestArguments({ requestArguments })

    await sendRequest(authenticatedRequestArguments) // a sender of furo's that resolves once the capsule is stored

    return client.capsuleRef.value
  }

  const capsule = await runner.runRequest({ launchRequest })

  capsuleRef.value = capsule // the screen reads what the runner settled on

  return capsule
}

return {
  capsuleRef,
  invokeRequestOnEvent: requestArguments => runHealedRequest({
    sendRequest: client.invokeRequestOnEvent,
    requestArguments,
  }),
  invokeRequestOnMounted: requestArguments => {
    onMounted(() => runHealedRequest({
      sendRequest: client.invokeRequestOnEvent, // the mounted sender returns before its request runs
      requestArguments,
    }))
  },
  invokeRequestWithFormValueHash: requestArguments => runHealedRequest({
    sendRequest: client.invokeRequestWithFormValueHash,
    requestArguments,
  }),
}
```

**Heal a request sent on mount inside the mounted callback.** furo's `invokeRequestOnMounted()` registers an `onMounted` callback and returns at once, so a thunk that awaited it would read the pending capsule before the query ran, and a query answered `Unauthenticated` on mount would never renew. The composable registers its own callback and sends through `invokeRequestOnEvent()`, which resolves once the capsule is stored, so the runner reads the answer. Call `useAppGraphqlClient()` in `setup()`, where `onMounted()` can register.

**Return a `capsuleRef` of the composable's own.** furo stores the capsule of every launch in `client.capsuleRef`, the refused one included, so a screen bound to furo's ref shows `Unauthenticated` for as long as the renewal and the retry take. The composable's ref changes only to the capsule the runner settles on, so the screen moves from the pending capsule to the answer, or to the renewal's error, and never shows the refused attempt. A launcher's `afterRequest` hook still sees each launch's own capsule, so read an error the runner may replace from `capsuleRef` once the request settles.

Why an outer wrapper and not the base launcher: overriding `BaseAppGraphqlLauncher` — which every launcher, including the renew one, extends — would form an ES-module cycle. Nothing extends the runner, so it imports the session classes freely.
