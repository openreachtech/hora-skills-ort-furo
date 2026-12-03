# Middleware, and the default API style

*[日本語](./middleware.ja.md)*

What a frontend has beside it, and what a spec has chosen when it says nothing about its API style. The spec's own tables stay the declaration.

## Middleware

**A frontend uses no middleware.** A frontend repository holds neither a DB client nor a Redis client, so no docker file is placed in it. The default middleware and the rules that bind it belong to the backend repository's handbook.

## The default API style

**A spec that names no protocol for a server has chosen the project's default.** Read it from `stack.defaultProtocol` in `.hora/stack/resolved.json`, and never assume one.

**A server that speaks a protocol other than the default needs a stated reason.** Reasons that count for choosing REST:

- a consumer that already exists and already speaks REST
- a third party that cannot speak GraphQL, such as a webhook, a callback or a device
- a transfer GraphQL is a poor fit for: a file download, a redirect, a raw payload
- a public surface where a fixed URL shape is part of the contract

**Both may exist in one backend, per server, and the spec's server table is where that is declared.** What belongs to the spec is which servers exist, who consumes each, and why.
