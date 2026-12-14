import {
  spawnSync,
} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  fileURLToPath,
} from 'node:url'

const scriptPath = fileURLToPath(
  new URL(
    '../../../kit/skills/hof-graphql/references/generate-graphql-types.js',
    import.meta.url
  )
)

const fixturesPath = fileURLToPath(
  new URL('../../fixtures/generate-graphql-types/', import.meta.url)
)

/*
 * The API answers a nullable field with `null`, so the generated type has to admit it. A nullable
 * input field may also be left out, which an output field never is.
 */
describe('generate-graphql-types.js', () => {
  describe('should type every nullable field and list element as T | null', () => {
    const outputDirectoryPath = fs.mkdtempSync(path.join(os.tmpdir(), 'generate-graphql-types-'))

    afterAll(() => {
      fs.rmSync(outputDirectoryPath, {
        recursive: true,
        force: true,
      })
    })

    test('note.graphql', () => {
      const outputPath = path.join(outputDirectoryPath, 'graphql-schema.d.ts')
      const expected = fs.readFileSync(`${fixturesPath}expected/graphql-schema.d.ts`, 'utf8')

      const result = spawnSync('node', [scriptPath, `${fixturesPath}schemas`, '--out', outputPath])

      const received = fs.readFileSync(outputPath, 'utf8')

      expect(result.status)
        .toBe(0)
      expect(received)
        .toBe(expected)
    })
  })

  describe('should refuse a field whose type differs between two blocks of one name', () => {
    const schemaDirectoryPath = fs.mkdtempSync(path.join(os.tmpdir(), 'generate-graphql-types-'))

    afterAll(() => {
      fs.rmSync(schemaDirectoryPath, {
        recursive: true,
        force: true,
      })
    })

    test('body: String against body: String!', () => {
      const outputPath = path.join(schemaDirectoryPath, 'graphql-schema.d.ts')

      fs.writeFileSync(path.join(schemaDirectoryPath, 'a.graphql'), 'type Note {\n  body: String\n}\n')
      fs.writeFileSync(path.join(schemaDirectoryPath, 'b.graphql'), 'type Note {\n  body: String!\n}\n')

      const result = spawnSync('node', [scriptPath, schemaDirectoryPath, '--out', outputPath], {
        encoding: 'utf8',
      })

      expect(result.status)
        .not.toBe(0)
      expect(result.stderr)
        .toContain('Field type mismatch for Note.body.')
      expect(fs.existsSync(outputPath))
        .toBe(false)
    })
  })
})
