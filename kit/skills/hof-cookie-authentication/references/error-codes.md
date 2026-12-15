# Error codes

Backend error codes are matched by **name**, not by hardcoded strings scattered through the code. `app/constants-error.js` is the dictionary; the capsule owns the checks.

```js
// app/constants-error.js, named <SemanticName><CodeSuffix> as in [[hof-error-handling]]
export const ERROR_CODE_HASH = {
  Unauthenticated102X000001: '102.X000.001',
  RefreshTokenReused205M003001: '205.M003.001',
  RefreshTokenRotationConflict204M003001: '204.M003.001',
}
```

`BaseAppGraphqlCapsule` reads furo's `getErrorMessage()` (which returns the backend error code) and compares it against the hash — so the request runner never compares raw code strings:

```js
isUnauthenticated () {
  const errorCode = this.getErrorMessage()

  if (errorCode === null) {
    return false
  }

  return errorCode === ERROR_CODE_HASH.Unauthenticated102X000001
}
// isRefreshTokenReused() and isRefreshTokenRotationConflict() mirror this against their codes
```

`isUnauthenticated()` and `isRefreshTokenReused()` drive the request runner ([request-healing](./request-healing.md)): `isUnauthenticated()` → renew and retry, `isRefreshTokenReused()` → revoke. A rotation conflict is neither, so the renewal resolves unavailable and the session is kept, and `isRefreshTokenRotationConflict()` makes the renewer hold the renewals that requests ask for until a reload ([renew](./renew.md#a-rotation-another-request-won)). The request runner hands its code to the screen, so give `ERROR_CODE_HASH.RefreshTokenRotationConflict204M003001` a locale path that says the request could not go through for now and that reloading the page tries again ([[hof-error-handling]]). The codes must match the backend's ([[hor-cookie-authentication]]). For general error-to-message mapping in the UI, see [[hof-error-handling]].
