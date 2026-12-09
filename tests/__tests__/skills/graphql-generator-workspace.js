import {
  spawnSync,
} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  execPath,
} from 'node:process'
import {
  fileURLToPath,
} from 'node:url'

describe('GraphQL generator CLI', () => {
  describe('workspace resolution', () => {
    const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'graphql-generator-'))
    const frontendPath = path.join(rootPath, 'frontend')
    const referencesPath = path.join(rootPath, '.claude/skills/hof-graphql/references')
    const fixturesPath = new URL('../../fixtures/graphql-generator-workspace/', import.meta.url)
    const schemaPath = fileURLToPath(new URL('schema.graphql', fixturesPath))
    const loaderPath = fileURLToPath(new URL('frontend-alias.mjs', fixturesPath))
    const typesScriptPath = path.join(referencesPath, 'generate-graphql-types.js')
    const clientsScriptPath = path.join(referencesPath, 'generate-graphql-clients.js')
    const launcherPath = 'app/graphql/client/queries/note/NoteQueryGraphqlLauncher.js'

    beforeAll(() => {
      fs.writeFileSync(path.join(rootPath, 'package.json'), '{"type":"commonjs"}')
      fs.cpSync(
        new URL('../../../kit/skills/hof-graphql/references/', import.meta.url),
        referencesPath,
        { recursive: true }
      )
      fs.mkdirSync(path.join(frontendPath, 'node_modules'), { recursive: true })
      fs.writeFileSync(path.join(frontendPath, 'package.json'), '{"type":"module"}')
      fs.symlinkSync(
        fileURLToPath(new URL('../../../node_modules/graphql', import.meta.url)),
        path.join(frontendPath, 'node_modules/graphql'),
        'dir'
      )
    })

    afterAll(() => {
      fs.rmSync(rootPath, {
        recursive: true,
        force: true,
      })
    })

    describe('with graphql installed only in the frontend', () => {
      test('generates the schema types in the frontend', () => {
        const result = spawnSync(execPath, [typesScriptPath, schemaPath], {
          cwd: frontendPath,
          encoding: 'utf8',
        })

        expect(result.stderr)
          .toBe('')
        expect(result.status)
          .toBe(0)
        expect(fs.readFileSync(path.join(frontendPath, 'types/graphql-schema.d.ts'), 'utf8'))
          .toContain('interface Note {\n      title: string\n    }')
      })

      test('generates a client that the frontend can import', () => {
        const generation = spawnSync(execPath, [clientsScriptPath, schemaPath, '--target', 'note'], {
          cwd: frontendPath,
          encoding: 'utf8',
        })

        expect(generation.stderr)
          .toBe('')
        expect(generation.status)
          .toBe(0)

        const result = spawnSync(execPath, [
          '--experimental-loader',
          loaderPath,
          '--input-type',
          'module',
          '--eval',
          `import Launcher from './${launcherPath}'; console.log(Launcher.Payload.document.trim(), Launcher.Capsule.name)`,
        ], {
          cwd: frontendPath,
          encoding: 'utf8',
        })

        expect(result.status)
          .toBe(0)
        expect(result.stdout)
          .toMatch(/^query NoteQuery\s*\{\s*note \{\s*title\s*\}\s*\} NoteQueryGraphqlCapsule\n$/u)
      })
    })

    describe('without graphql in the selected workspace', () => {
      const cases = [
        { input: { scriptPath: typesScriptPath, outputPath: 'missing-types/schema.d.ts' } },
        { input: { scriptPath: clientsScriptPath, outputPath: 'missing-clients' } },
      ]

      test.each(cases)('reports the missing dependency without writing $input.outputPath', ({ input }) => {
        const result = spawnSync(execPath, [
          '--no-global-search-paths', input.scriptPath, schemaPath, '--out', input.outputPath,
        ], {
          cwd: rootPath,
          encoding: 'utf8',
        })

        expect(result.status)
          .toBe(1)
        expect(result.stderr)
          .toContain('Install graphql in the frontend workspace')
        expect(fs.existsSync(path.join(rootPath, input.outputPath)))
          .toBe(false)
      })
    })
  })
})
