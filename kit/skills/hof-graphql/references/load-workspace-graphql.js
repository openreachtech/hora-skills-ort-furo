import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'

export default function loadWorkspaceGraphql () {
  const workspacePath = process.cwd()
  const requireFromWorkspace = createRequire(path.join(workspacePath, 'package.json'))
  let graphqlPath

  try {
    graphqlPath = requireFromWorkspace.resolve('graphql')
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') {
      throw error
    }

    process.stderr.write(`Cannot resolve graphql from ${workspacePath}. Install graphql in the frontend workspace and run the generator from that workspace.\n`)
    process.exit(1)
  }

  return requireFromWorkspace(graphqlPath)
}
