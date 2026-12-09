# Conventions

- File: `middleware/NNN.<name>.global.js`; prefix encodes order.
- Constants (paths, route lists) at module top.
- Always return `navigateTo(...)` or `goNextAsIs()`.
- Auth via `AccessTokenClerk` / `StorageClerk` ([[hof-modules]]) + `useCustomerStore()` ([stores](./state-store-pattern.md)); never read tokens ad hoc. These read the boilerplate's token in local storage. Under cookie authentication the token lives in memory, and the gateway of [[hof-cookie-authentication]] replaces them.
