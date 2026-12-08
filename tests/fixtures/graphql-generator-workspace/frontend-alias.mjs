const baseClassImports = new Set([
  '~/app/graphql/client/BaseAppGraphqlLauncher.js',
  '~/app/graphql/client/BaseAppGraphqlPayload.js',
  '~/app/graphql/client/BaseAppGraphqlCapsule.js',
])

/**
 * Resolve the generated client's Nuxt base class imports to fixture classes.
 *
 * @param {string} specifier - Import specifier.
 * @param {object} context - Node loader context.
 * @param {Function} nextResolve - Next Node resolver.
 * @returns {object|Promise<object>} Resolved module.
 */
export function resolve (
  specifier,
  context,
  nextResolve
) {
  if (baseClassImports.has(specifier)) {
    return nextResolve('data:text/javascript,export default class {}', context)
  }

  return nextResolve(specifier, context)
}
