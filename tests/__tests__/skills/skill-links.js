import {
  readdirSync,
  readFileSync,
} from 'node:fs'
import {
  fileURLToPath,
} from 'node:url'

import MarkdownDocumentCatalog from '../../tools/MarkdownDocumentCatalog.js'

/*
 * A [[name]] link points at a skill, never at a file. A name of this package has to
 * be one of its folders, and a name of a sibling package has to be listed in the fixture.
 */
describe('Skill links under kit/', () => {
  const rootPath = fileURLToPath(new URL('../../../kit/', import.meta.url))
  const skillsPath = fileURLToPath(new URL('../../../kit/skills/', import.meta.url))

  const ownSkillNames = readdirSync(skillsPath, {
    withFileTypes: true,
  })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)

  const siblingSkillNameHash = JSON.parse(
    readFileSync(fileURLToPath(new URL('../../fixtures/skill-links/sibling-skill-names.json', import.meta.url)), 'utf8')
  )
  const siblingSkillNames = Object.values(siblingSkillNameHash)
    .flat()

  const isUnknownSkillName = name => !ownSkillNames.includes(name)
    && !siblingSkillNames.includes(name)

  const catalog = MarkdownDocumentCatalog.create({
    rootPath,
  })

  const cases = catalog.collectDocumentPaths()

  describe('should name a skill that exists', () => {
    test.each(cases)('%s', documentPath => {
      const text = catalog.buildDocument({
        documentPath,
      })
        .buildTextOutsideFencedCode()

      const received = [...text.matchAll(/\[\[([^\]]+)\]\]/gu)]
        .map(([, name]) => name)
        .filter(name => isUnknownSkillName(name))

      expect(received)
        .toEqual([])
    })
  })
})
