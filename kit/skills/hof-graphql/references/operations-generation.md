# Generating the trio (`generate-graphql-clients.js`)

Prefer generating the Launcher/Payload/Capsule trio from the backend GraphQL schema rather than hand-writing it. The generator ships next to this skill as `generate-graphql-clients.js` and reads `.graphql` schema files. The schema lives under `server/graphql/schemas/` in the backend repo, so the usual input is a local clone of it. A clone is not required: the generator takes any `.graphql` file or folder, so one SDL file holding the whole schema works as well. The generator reads `type`, `input`, `enum` and `scalar` definitions and merges `type` blocks of one name, but skips `extend type`, so a field declared only in an `extend type` block is left out.

Run this command from the ESM frontend workspace that has `graphql` installed. If the skill lives at the monorepo root, adjust the script path but run the command from the frontend workspace. The generator resolves `graphql` from that workspace, and relative paths still start there.

```bash
node .claude/skills/hof-graphql/references/generate-graphql-clients.js \
  <backend-repo>/server/graphql/schemas \
  --out app/graphql/client
```

From one SDL file instead of a clone:

```bash
node .claude/skills/hof-graphql/references/generate-graphql-clients.js \
  schema.graphql \
  --out app/graphql/client
```

Notes:

- **`--out app/graphql/client`** is the standard Frontend output path. The generator writes `queries/<field>/` and `mutations/<field>/` trios under it.
- **Do not pass `--force`.** By default the generator **skips** any operation whose files already exist, so previously
  written (possibly hand-tuned) clients are preserved. Only add `-f`/`--force` when you deliberately want to
  regenerate and overwrite existing files.
- Narrow the output with `--target <name ...>` (e.g. `--target signIn signUp`) to generate only specific operations, or point the schema path at a single `.graphql` file / subfolder.
- `--depth <n>` controls how deep nested selection sets are expanded (default 10).

After generating, the emitted Payload/Capsule reference `schema.graphql.*` types — regenerate those via [the schema file](types-schema-file.md) if the backend schema changed.
