# Generation (`generate-graphql-types.js`)

Prefer regenerating `types/graphql-schema.d.ts` from the backend GraphQL schema rather than editing it by hand. The generator ships next to this skill as `generate-graphql-types.js` and reads `.graphql` schema files. The schema lives under `server/graphql/schemas/` in the backend repo, so the usual input is a local clone of it. A clone is not required: the generator takes any `.graphql` file or folder, so one SDL file holding the whole schema works as well. The generator reads `type`, `input`, `enum` and `scalar` definitions and merges `type` blocks of one name, but skips `extend type`, so a field declared only in an `extend type` block is left out.

Run this command from the ESM frontend workspace that has `graphql` installed. If the skill lives at the monorepo root, adjust the script path but run the command from the frontend workspace. The generator resolves `graphql` from that workspace, and relative paths still start there.

```bash
node .claude/skills/hof-graphql/references/generate-graphql-types.js \
  <backend-repo>/server/graphql/schemas \
  --out types/graphql-schema.d.ts
```

From one SDL file instead of a clone:

```bash
node .claude/skills/hof-graphql/references/generate-graphql-types.js \
  schema.graphql \
  --out types/graphql-schema.d.ts
```

Notes:

- **`--out types/graphql-schema.d.ts`** is the standard Frontend output path.
- It emits the whole `declare global { namespace schema.graphql { … } }` file — scalars/enums first, then interfaces — dropping the root `Query`/`Mutation`/ `Subscription` types (those are expressed as operation clients, see [operation anatomy](operations-anatomy.md)).
- A nullable field is typed `T | null`, because the API answers it with `null`. An input field keeps `?` as well, since a caller may leave it out (`sort?: SortInput | null`), and an output field does not (`displayName: string | null`). A nullable list element is `T | null` inside its `Array`.
- Scalars map through a built-in table (`BigNumber`/`DateTime` → `string`, `Upload` → `File`, `DateOnly` → `string // YYYY-MM-DD`); unknown custom scalars fall back to `unknown` and should be reviewed.
- Unlike the clients generator, this script has **no `--force` flag** — it always rewrites the single output file
  entirely. Because the file is fully generated, keep the per-operation `RequestVariables`/`ResponseContent` typedefs
  in their Payload/Capsule files (never in this `.d.ts`) so they survive regeneration.

When the backend schema changes, regenerate this file, then reference the new types from the operation's Payload/Capsule.
