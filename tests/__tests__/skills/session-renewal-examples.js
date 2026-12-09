import {
  readFileSync,
} from 'node:fs'
import {
  fileURLToPath,
} from 'node:url'
import vm from 'node:vm'

/*
 * Assemble the session method blocks of /hof-cookie-authentication into classes
 * and run them against fakes, so a misbehaving example fails here.
 */
const referencesPath = '../../../kit/skills/hof-cookie-authentication/references/'

const methodPattern = /^(?:static )?(?:async )?(?:get )?[A-Za-z_]+ \(/u

/**
 * Collect the method blocks of one reference.
 *
 * @param {string} fileName - Reference file name.
 * @returns {string} Method source.
 */
function collectMethodSource (fileName) {
  const markdown = readFileSync(fileURLToPath(new URL(`${referencesPath}${fileName}`, import.meta.url)), 'utf8')

  return [...markdown.matchAll(/^```js\n([\s\S]*?)^```/gmu)]
    .map(([, block]) => block)
    .filter(block => methodPattern.test(block.trimStart()))
    .join('\n')
}

/**
 * Build a class from the method blocks of one reference.
 *
 * @param {{
 *   fileName: string
 *   scope: Record<string, *>
 * }} params - Parameters.
 * @returns {*} Class.
 */
function buildClass ({
  fileName,
  scope,
}) {
  const source = `(class {
    constructor (dependencies) {
      Object.assign(this, dependencies)
    }

    get Ctor () {
      return this.constructor
    }

    ${collectMethodSource(fileName)}
  })`

  return vm.runInNewContext(source, scope)
}

class FakeCapsule {
  constructor ({
    responseParcel = null,
    payload = null,
    result = null,
    renewedAccessToken = null,
  } = {}) {
    this.responseParcel = responseParcel
    this.payload = payload
    this.result = result
    this.renewedAccessToken = renewedAccessToken
  }

  static create (params) {
    return new this(params)
  }

  static get networkErrorCode () {
    return '192.X000.001'
  }

  static asError ({
    code,
  }) {
    return this.create({
      result: {
        errors: [{ message: code }],
      },
    })
  }

  static asAnswer ({
    renewedAccessToken = null,
  } = {}) {
    return this.create({
      result: {},
      renewedAccessToken,
    })
  }

  get Ctor () {
    return this.constructor
  }

  get accessToken () {
    return this.renewedAccessToken
  }

  hasError () {
    return Boolean(this.result?.errors)
  }

  getErrorMessage () {
    return this.result?.errors?.at(0)?.message
      ?? null
  }

  isUnauthenticated () {
    return this.getErrorMessage() === 'unauthenticated-code'
  }

  isRefreshTokenReused () {
    return this.getErrorMessage() === 'reused-code'
  }
}

/**
 * Build a renewer and a runner over shared fakes.
 *
 * @param {{
 *   renewCapsules: Array<FakeCapsule>
 *   heldToken?: string | null
 * }} params - Parameters.
 * @returns {*} Fixture.
 */
function buildFixture ({
  renewCapsules,
  heldToken = null,
}) {
  const SessionRenewer = buildClass({
    fileName: 'renew.md',
    scope: {},
  })
  const SessionRequestRunner = buildClass({
    fileName: 'request-healing.md',
    scope: {
      SessionRenewer,
    },
  })

  const sessionStore = {
    accessToken: { value: heldToken },
    renewingPromise: { value: null },
    settledRenewal: { value: null },
  }
  const sessionClerk = {
    saveToken: ({ token }) => {
      sessionStore.accessToken.value = token ?? null
    },
    retrieveToken: () => sessionStore.accessToken.value,
    existsToken: () => Boolean(sessionStore.accessToken.value),
  }

  const renewLaunches = []
  const renewLauncherFactory = {
    createPayload: () => ({}),
    create: () => ({
      launchRequest: async () => {
        renewLaunches.push(renewLaunches.length)

        return renewCapsules.shift()
      },
    }),
  }

  const sessionRenewer = new SessionRenewer({
    sessionStore,
    sessionClerk,
    renewLauncherFactory,
    renewalLocks: null,
  })
  const sessionRevoker = {
    revokeSession: jest.fn(async () => {}),
  }
  const runner = new SessionRequestRunner({
    sessionRenewer,
    sessionRevoker,
  })

  return {
    sessionStore,
    sessionRenewer,
    sessionRevoker,
    runner,
    renewLaunches,
  }
}

describe('Session renewal examples of /hof-cookie-authentication', () => {
  describe('a renewal answered without a token', () => {
    test('keeps the token already held', async () => {
      const {
        sessionStore,
        sessionRenewer,
      } = buildFixture({
        heldToken: 'held-token',
        renewCapsules: [
          FakeCapsule.asAnswer(),
        ],
      })

      const renewal = await sessionRenewer.renewToken()

      expect(renewal.failure)
        .toBe('unavailable')
      expect(sessionStore.accessToken.value)
        .toBe('held-token')
    })
  })

  describe('an unavailable renewal', () => {
    test('hands the caller the renewal\'s own error, not the first Unauthenticated', async () => {
      const {
        runner,
        sessionRevoker,
      } = buildFixture({
        renewCapsules: [
          FakeCapsule.asError({
            code: 'conflict-code',
          }),
        ],
      })

      const capsule = await runner.runRequest({
        launchRequest: async () => FakeCapsule.asError({
          code: 'unauthenticated-code',
        }),
      })

      expect(capsule.getErrorMessage())
        .toBe('conflict-code')
      expect(sessionRevoker.revokeSession)
        .not
        .toHaveBeenCalled()
    })

    test('is not followed by a second renewal for a request sent before it settled', async () => {
      const {
        runner,
        renewLaunches,
      } = buildFixture({
        renewCapsules: [
          FakeCapsule.asError({
            code: 'conflict-code',
          }),
          FakeCapsule.asAnswer({
            renewedAccessToken: 'second-token',
          }),
        ],
      })

      const lateResponse = {}
      lateResponse.promise = new Promise(resolve => {
        lateResponse.resolve = resolve
      })
      const lateRequest = runner.runRequest({
        launchRequest: () => lateResponse.promise,
      })

      await runner.runRequest({
        launchRequest: async () => FakeCapsule.asError({
          code: 'unauthenticated-code',
        }),
      })

      lateResponse.resolve(FakeCapsule.asError({
        code: 'unauthenticated-code',
      }))
      const lateCapsule = await lateRequest

      expect(renewLaunches)
        .toHaveLength(1)
      expect(lateCapsule.getErrorMessage())
        .toBe('conflict-code')
    })

    test('hands a request sent before it settled no token alongside the failure', async () => {
      const {
        sessionRenewer,
      } = buildFixture({
        heldToken: 'held-token',
        renewCapsules: [
          FakeCapsule.asError({
            code: 'conflict-code',
          }),
        ],
      })

      await sessionRenewer.renewSession()
      const renewal = await sessionRenewer.renewSession({
        sentAtSequence: 0,
      })

      expect(renewal)
        .toEqual({
          accessToken: null,
          failure: 'unavailable',
          errorCode: 'conflict-code',
        })
    })
  })
})
