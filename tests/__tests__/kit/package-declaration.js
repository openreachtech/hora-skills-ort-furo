import {
  readFileSync,
} from 'node:fs'

describe('kit/hora-package.json', () => {
  describe('declaration', () => {
    describe('when read', () => {
      const declaration = JSON.parse(
        readFileSync(new URL('../../../kit/hora-package.json', import.meta.url), 'utf8')
      )

      test('should be the furo origin declaration', () => {
        expect(declaration)
          .toEqual({
            schemaVersion: 1,
            kind: 'origin',
            name: 'furo',
            displayName: 'Vue (Nuxt)',
            role: 'frontend',
            language: 'js-ts',
            consumes: ['graphql@1', 'rest@1'],
            defaultProtocol: 'graphql@1',
            template: {
              repository: 'openreachtech/furo-boilerplate-nuxt',
              tags: '>=3.1.0 <4.0.0',
            },
            horaKit: '>=1.0.0 <2.0.0',
          })
      })
    })
  })

  describe('name', () => {
    describe('when read', () => {
      const declaration = JSON.parse(
        readFileSync(new URL('../../../kit/hora-package.json', import.meta.url), 'utf8')
      )
      const namePattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/u

      test('should match the name pattern of the schema', () => {
        expect(declaration.name)
          .toMatch(namePattern)
      })
    })
  })

  describe('language', () => {
    describe('when read', () => {
      const declaration = JSON.parse(
        readFileSync(new URL('../../../kit/hora-package.json', import.meta.url), 'utf8')
      )
      const namePattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/u

      test('should match the name pattern of the schema', () => {
        expect(declaration.language)
          .toMatch(namePattern)
      })
    })
  })

  describe('consumes', () => {
    describe('when read', () => {
      const declaration = JSON.parse(
        readFileSync(new URL('../../../kit/hora-package.json', import.meta.url), 'utf8')
      )
      const protocolIdPattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*@[1-9][0-9]*$/u

      test('should hold only protocol IDs', () => {
        expect.each(declaration.consumes)
          .toMatch(protocolIdPattern)
      })
    })
  })

  describe('defaultProtocol', () => {
    describe('when read', () => {
      const declaration = JSON.parse(
        readFileSync(new URL('../../../kit/hora-package.json', import.meta.url), 'utf8')
      )

      test('should be one of consumes', () => {
        expect(declaration.consumes)
          .toContain(declaration.defaultProtocol)
      })
    })
  })

  describe('template.repository', () => {
    describe('when read', () => {
      const declaration = JSON.parse(
        readFileSync(new URL('../../../kit/hora-package.json', import.meta.url), 'utf8')
      )
      const repositoryPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u

      test('should match the repository pattern of the schema', () => {
        expect(declaration.template.repository)
          .toMatch(repositoryPattern)
      })
    })
  })

  describe('key set', () => {
    describe('when read', () => {
      const declaration = JSON.parse(
        readFileSync(new URL('../../../kit/hora-package.json', import.meta.url), 'utf8')
      )
      const knownKeys = [
        'schemaVersion',
        'kind',
        'horaKit',
        'name',
        'displayName',
        'role',
        'language',
        'serves',
        'consumes',
        'defaultProtocol',
        'template',
        'requires',
      ]

      test('should hold only keys the schema knows', () => {
        expect(knownKeys)
          .toEqual(
            expect.arrayContaining(Object.keys(declaration))
          )
      })
    })
  })
})

describe('kit/stack/**/*.md', () => {
  describe('handbook pages', () => {
    describe('when each page of the origin is read', () => {
      const stackUrl = new URL('../../../kit/stack/', import.meta.url)
      const cases = [
        { input: { pagePath: 'origins/furo.md' } },
        { input: { pagePath: 'origins/furo.ja.md' } },
        { input: { pagePath: 'middleware.md' } },
        { input: { pagePath: 'middleware.ja.md' } },
        { input: { pagePath: 'artifacts.md' } },
        { input: { pagePath: 'artifacts.ja.md' } },
      ]

      test.each(cases)('should open with a level-1 heading: $input.pagePath', ({ input }) => {
        const received = readFileSync(new URL(input.pagePath, stackUrl), 'utf8')

        expect(received)
          .toMatch(/^# \S/u)
      })

      test.each(cases)('should hold at least one section: $input.pagePath', ({ input }) => {
        const received = readFileSync(new URL(input.pagePath, stackUrl), 'utf8')

        expect(received)
          .toMatch(/^## \S/mu)
      })
    })
  })

  describe('jest worker memory', () => {
    describe('when the page of the origin is read', () => {
      const stackUrl = new URL('../../../kit/stack/', import.meta.url)
      const cases = [
        { input: { pagePath: 'origins/furo.md' }, expected: '`768` MB' },
        { input: { pagePath: 'origins/furo.ja.md' }, expected: '`768` MB' },
      ]

      test.each(cases)('should state the figure: $input.pagePath', ({ input, expected }) => {
        const received = readFileSync(new URL(input.pagePath, stackUrl), 'utf8')

        expect(received)
          .toContain(expected)
      })
    })
  })
})
