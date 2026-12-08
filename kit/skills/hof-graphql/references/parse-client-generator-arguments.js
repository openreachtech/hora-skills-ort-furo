import path from 'node:path'
import process from 'node:process'

const DEFAULT_OUTPUT_PATH = 'app/graphql/client'
const DEFAULT_SELECTION_DEPTH = 10

export default function parseClientGeneratorArguments (argv) {
  let forceOverwrite = false
  const inputPaths = []
  const operationNames = new Set()
  let outputPath = DEFAULT_OUTPUT_PATH
  let selectionDepth = DEFAULT_SELECTION_DEPTH

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]

    if (argument === '--force' || argument === '-f') {
      forceOverwrite = true
      continue
    }

    if (argument === '--out' || argument === '-o') {
      outputPath = argv[index + 1]

      if (!outputPath) {
        exitWithUsage('Missing value for --out.')
      }

      index += 1
      continue
    }

    if (argument === '--depth' || argument === '-d') {
      const rawSelectionDepth = argv[index + 1]

      if (!rawSelectionDepth) {
        exitWithUsage('Missing value for --depth.')
      }

      if (!/^\d+$/.test(rawSelectionDepth)) {
        exitWithUsage(`Invalid value for --depth: ${rawSelectionDepth}. Expected a non-negative integer.`)
      }

      selectionDepth = Number.parseInt(rawSelectionDepth, 10)
      index += 1
      continue
    }

    if (argument === '--target' || argument === '-t') {
      const startIndex = index + 1

      while (argv[index + 1] && !argv[index + 1].startsWith('-')) {
        operationNames.add(argv[index + 1])
        index += 1
      }

      if (index < startIndex) {
        exitWithUsage('Missing value for --target.')
      }

      continue
    }

    if (argument.startsWith('-')) {
      exitWithUsage(`Unknown option: ${argument}`)
    }

    inputPaths.push(argument)
  }

  if (inputPaths.length === 0) {
    exitWithUsage('At least one schema file or directory path is required.')
  }

  return {
    selectionDepth,
    forceOverwrite,
    inputPaths,
    operationNames,
    outputPath: path.resolve(outputPath),
  }
}

function exitWithUsage (message) {
  const usage = [
    message,
    '',
    'Usage:',
    '  node .claude/skills/hof-graphql/references/generate-graphql-clients.js <schema-path ...> [--target <name ...>] [--out <output-directory>] [--depth <number>] [--force]',
    '',
    'Examples:',
    '  node .claude/skills/hof-graphql/references/generate-graphql-clients.js server/graphql/schemas',
    '  node .claude/skills/hof-graphql/references/generate-graphql-clients.js server/graphql/schemas/customer --out app/graphql/client',
    '  node .claude/skills/hof-graphql/references/generate-graphql-clients.js server/graphql/schemas/customer --depth 10 --out app/graphql/client',
    '  node .claude/skills/hof-graphql/references/generate-graphql-clients.js server/graphql/schemas/customer --target user users --out app/graphql/client',
    '  node .claude/skills/hof-graphql/references/generate-graphql-clients.js server/graphql/schemas/customer --out app/graphql/client --force',
  ].join('\n')

  process.stderr.write(`${usage}\n`)
  process.exit(1)
}
