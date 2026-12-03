import {
  existsSync,
  readFileSync,
} from 'node:fs'
import {
  fileURLToPath,
} from 'node:url'

const kitPath = fileURLToPath(new URL('../../../kit/', import.meta.url))

const declaration = JSON.parse(readFileSync(`${kitPath}hora-package.json`, 'utf8'))

const namePattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/u
const protocolIdPattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*@[1-9][0-9]*$/u
const repositoryPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u

describe('kit/hora-package.json', () => {
  describe('should declare the furo origin', () => {
    test('with every required field and value', () => {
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

  describe('should hold the shapes hora-package.schema.json requires of an origin', () => {
    test.each(['name', 'language'])('%s matches the name pattern', key => {
      expect(declaration[key])
        .toMatch(namePattern)
    })

    test.each(declaration.consumes)('consumes %s as a protocol ID', protocolId => {
      expect(protocolId)
        .toMatch(protocolIdPattern)
    })

    test('consumes each protocol once', () => {
      expect(new Set(declaration.consumes).size)
        .toBe(declaration.consumes.length)
    })

    test('defaultProtocol is one of consumes', () => {
      expect(declaration.consumes)
        .toContain(declaration.defaultProtocol)
    })

    test('template repository matches the repository pattern', () => {
      expect(declaration.template.repository)
        .toMatch(repositoryPattern)
    })

    test('names no key the schema does not know', () => {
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

      const unknownKeys = Object.keys(declaration)
        .filter(key => !knownKeys.includes(key))

      expect(unknownKeys)
        .toEqual([])
    })
  })
})

describe('kit/stack/', () => {
  describe('should hold every handbook page of the origin', () => {
    const cases = [
      `origins/${declaration.name}.md`,
      `origins/${declaration.name}.ja.md`,
      'middleware.md',
      'middleware.ja.md',
      'artifacts.md',
      'artifacts.ja.md',
    ]

    test.each(cases)('%s', pagePath => {
      expect(existsSync(`${kitPath}stack/${pagePath}`))
        .toBe(true)
    })
  })

  describe('should state the jest worker memory in the origin page', () => {
    const cases = [
      `origins/${declaration.name}.md`,
      `origins/${declaration.name}.ja.md`,
    ]

    test.each(cases)('%s', pagePath => {
      expect(readFileSync(`${kitPath}stack/${pagePath}`, 'utf8'))
        .toContain('`768` MB')
    })
  })
})
