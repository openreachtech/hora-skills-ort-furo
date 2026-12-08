# Same-origin

The refresh cookie is first-party only when the app is served **same-origin** with the API. This is configuration only — no change to the session layer.

Cross-origin (app on `:3000`, API on `:3900`) makes the refresh cookie third-party: it needs `SameSite=None; Secure`, drags in CORS-with-credentials, and modern browsers block it. Same-origin removes all of that — `SameSite=Lax` suffices and no CORS is needed.

## Relative endpoints

Point the API at relative paths in `.furo-env.*`, so `fetch` resolves them against `window.location`:

```
ENDPOINT_URL = /graphql-customer
WEBSOCKET_URL = /graphql-customer
RENCHAN_RESTFUL_API_BASE_URL =            # empty → REST calls are same-origin
```

furo's `BaseGraphqlLauncher.endpointUrl` returns `config.ENDPOINT_URL` verbatim and hands it to `fetch`, so a relative value just works — only the config value changes ([[hof-furo-env]]).

## Dev: vite proxy

Add `vite.server.proxy` in `nuxt.config.js`, forwarding the relative paths to the real backends:

```js
vite: {
  server: {
    proxy: {
      '/graphql-customer': {
        target: 'http://localhost:3900',
        changeOrigin: true,
        ws: true, // subscription upgrade rides the same path
      },
      // the REST path prefix → the REST backend on its own port
    },
  },
}
```

`changeOrigin: true` rewrites the Host header, so the upstream `Set-Cookie` attaches to the app's origin — first-party. If the backend sets an explicit cookie `Domain`, add `cookieDomainRewrite`.

## Prod: reverse proxy

The vite proxy is dev-only. In production a reverse proxy keeps the app same-origin. Serve the static SPA at `/` and forward the API paths to the backend. Any proxy that routes by path does this, a managed cloud load balancer included; nginx forwarding to the backend on loopback is the sample:

```nginx
location /graphql-customer {
  proxy_pass http://127.0.0.1:3900;
}
location /v1 {
  proxy_pass http://127.0.0.1:8001;
}
# static SPA served at /
```

TLS is required whenever the cookie is `Secure` — over plain HTTP the browser drops it. The backend's cookie flags (`SameSite=Lax`, `Secure`) are set in [[hor-cookie-authentication]].

## Browser acceptance

Check the relative endpoint and its proxy together in a fresh browser context against the real backend.
This procedure covers the password and cookie flow. For an OIDC flow, follow `/hof-oidc-sign-in` to
establish the session, then start at the reload step to check any shared cookie renewal flow.

1. Start observing requests before submitting the real sign-in form with a seeded local account. On
   dispatch of `signIn`, compare the request URL with the app origin. The scheme, host, and port must
   match, including after any redirect. Assert the origin before waiting for the protected view, then
   verify successful sign-in and authenticated content. Use that same submission for the form check in
   `/hof-acceptance-review`; do not submit twice.
2. Reload the protected route in the same browser context so the in-memory access token is lost but the
   browser keeps the refresh cookie. Observe a successful `renewAccessToken` request to the app origin
   and confirm that the protected view loads authenticated data from a successful same-origin request.
   Require the protected route to stay open without signing in again or injecting a token. A cached view
   alone does not prove that the session survived.
3. Record the operation names, observed origins, and outcomes without saving credential, token, or cookie
   values. If an origin differs, a required request fails, or the reload sends the user back to sign-in,
   leave the gate pending. A passing local run does not verify production routing or WebSocket traffic.

Check the failure path in a disposable fixture by pointing directly to its own local backend on another
port while leaving the proxy in place. Require an origin mismatch on the browser-observed request attempt,
including a preflight if it blocks `signIn`. A timeout on the protected view does not count. Restore the
relative endpoint and require a pass. Leave protected environment files and the app's auth policy unchanged.
Browser evidence supports the existing human acceptance decision. It does not grant approval.
