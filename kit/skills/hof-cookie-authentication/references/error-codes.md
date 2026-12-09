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
// isRefreshTokenReused() mirrors this against ERROR_CODE_HASH.RefreshTokenReused205M003001
// isRefreshTokenRotationConflict() mirrors this against ERROR_CODE_HASH.RefreshTokenRotationConflict204M003001
```

`isUnauthenticated()` and `isRefreshTokenReused()` drive the request runner ([request-healing](./request-healing.md)): `isUnauthenticated()` → renew and retry, `isRefreshTokenReused()` → revoke. `isRefreshTokenRotationConflict()` drives one more renewal ([renew](./renew.md#a-rotation-another-request-won)). The codes must match the backend's ([[hor-cookie-authentication]]). For general error-to-message mapping in the UI, see [[hof-error-handling]].
