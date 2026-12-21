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
    signedOutAnswer = null,
  } = {}) {
    this.responseParcel = responseParcel
    this.payload = payload
    this.result = result
    this.renewedAccessToken = renewedAccessToken
    this.signedOutAnswer = signedOutAnswer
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
    signedOutAnswer = null,
  } = {}) {
    return this.create({
      result: {},
      renewedAccessToken,
      signedOutAnswer,
    })
  }

  get Ctor () {
    return this.constructor
  }

  get accessToken () {
    return this.renewedAccessToken
  }

  get isSignedOut () {
    return this.signedOutAnswer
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

  isRefreshTokenRotationConflict () {
    return this.getErrorMessage() === 'conflict-code'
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
    revokedSequence: { value: null },
    signOutSequence: { value: 0 },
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

/**
 * Build a revoker over a held token and one sign-out answer.
 *
 * @param {{
 *   signOutCapsule: FakeCapsule
 * }} params - Parameters.
 * @returns {*} Fixture.
 */
function buildRevokerFixture ({
  signOutCapsule,
}) {
  const SessionRevoker = buildClass({
    fileName: 'sign-out.md',
    scope: {},
  })

  const sessionStore = {
    accessToken: { value: 'held-token' },
    renewingPromise: { value: null },
    signOutSequence: { value: 0 },
  }
  const sessionClerk = {
    clearToken: () => {
      sessionStore.accessToken.value = null
    },
  }
  const signOutLauncherFactory = {
    createPayload: () => ({}),
    create: () => ({
      launchRequest: async () => signOutCapsule,
    }),
  }

  const sessionRevoker = new SessionRevoker({
    sessionStore,
    sessionClerk,
    signOutLauncherFactory,
  })

  return {
    sessionStore,
    sessionRevoker,
  }
}

/**
 * Hold a request's answer until the test releases it.
 *
 * @returns {*} Deferred answer.
 */
function deferAnswer () {
  const deferred = {}

  deferred.promise = new Promise(resolve => {
    deferred.resolve = resolve
  })

  return deferred
}

/**
 * Build a renewer and a revoker over one store, each answer held until released.
 *
 * @param {{
 *   renewalLocks?: * | null
 * }} [params] - Parameters.
 * @returns {*} Fixture.
 */
function buildSignOutRaceFixture ({
  renewalLocks = null,
} = {}) {
  const SessionRenewer = buildClass({
    fileName: 'renew.md',
    scope: {},
  })
  const SessionRevoker = buildClass({
    fileName: 'sign-out.md',
    scope: {},
  })

  const sessionStore = {
    accessToken: { value: 'held-token' },
    renewingPromise: { value: null },
    settledRenewal: { value: null },
    revokedSequence: { value: null },
    signOutSequence: { value: 0 },
  }
  const sessionClerk = {
    saveToken: ({ token }) => {
      sessionStore.accessToken.value = token ?? null
    },
    retrieveToken: () => sessionStore.accessToken.value,
    clearToken: () => {
      sessionStore.accessToken.value = null
    },
  }

  const renewAnswer = deferAnswer()
  const signOutAnswer = deferAnswer()

  const sessionRenewer = new SessionRenewer({
    sessionStore,
    sessionClerk,
    renewLauncherFactory: {
      createPayload: () => ({}),
      create: () => ({
        launchRequest: () => renewAnswer.promise,
      }),
    },
    renewalLocks,
  })
  const sessionRevoker = new SessionRevoker({
    sessionStore,
    sessionClerk,
    signOutLauncherFactory: {
      createPayload: () => ({}),
      create: () => ({
        launchRequest: () => signOutAnswer.promise,
      }),
    },
  })

  return {
    sessionStore,
    sessionRenewer,
    sessionRevoker,
    renewAnswer,
    signOutAnswer,
  }
}

/**
 * Build the request-healing composable of the reference over the given fakes.
 *
 * @param {{
 *   client: *
 *   runner: *
 * }} params - Parameters.
 * @returns {*} What the composable returns.
 */
function buildHealingComposable ({
  client,
  runner,
}) {
  const markdown = readFileSync(fileURLToPath(new URL(`${referencesPath}request-healing.md`, import.meta.url)), 'utf8')
  const [composableSource] = [...markdown.matchAll(/^```js\n([\s\S]*?)^```/gmu)]
    .map(([, block]) => block)
    .filter(block => block.includes('const runHealedRequest'))

  const buildComposable = vm.runInNewContext(`(function (client, sessionAuthorizer, runner, onMounted, ref) {
    ${composableSource}
  })`, {})

  return buildComposable(
    client,
    {
      buildAuthenticatedRequestArguments: ({ requestArguments }) => requestArguments,
    },
    runner,
    () => {},
    value => ({ value })
  )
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
          holdsRenewals: true,
        })
    })
  })

  describe('a rotation conflict', () => {
    test('is not followed by a renewal for a request sent after it settled', async () => {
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

      await runner.runRequest({
        launchRequest: async () => FakeCapsule.asError({
          code: 'unauthenticated-code',
        }),
      })
      const laterCapsule = await runner.runRequest({
        launchRequest: async () => FakeCapsule.asError({
          code: 'unauthenticated-code',
        }),
      })

      expect(renewLaunches)
        .toHaveLength(1)
      expect(laterCapsule.getErrorMessage())
        .toBe('conflict-code')
    })

    test('stops holding renewals once a new sign-in replaces the token', async () => {
      const {
        sessionStore,
        runner,
        renewLaunches,
      } = buildFixture({
        heldToken: 'first-token',
        renewCapsules: [
          FakeCapsule.asError({
            code: 'conflict-code',
          }),
          FakeCapsule.asAnswer({
            renewedAccessToken: 'renewed-token',
          }),
        ],
      })

      await runner.runRequest({
        launchRequest: async () => FakeCapsule.asError({
          code: 'unauthenticated-code',
        }),
      })
      sessionStore.accessToken.value = 'signed-in-token'
      await runner.runRequest({
        launchRequest: async () => FakeCapsule.asError({
          code: 'unauthenticated-code',
        }),
      })

      expect(renewLaunches)
        .toHaveLength(2)
    })

    test('leaves a renewal of the gateway free to run', async () => {
      const {
        sessionRenewer,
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

      await sessionRenewer.renewSession({
        sentAtSequence: 0,
      })
      const renewal = await sessionRenewer.renewSession()

      expect(renewLaunches)
        .toHaveLength(2)
      expect(renewal.accessToken)
        .toBe('second-token')
    })
  })

  describe('a refused renewal', () => {
    test('revokes the session once for every request that shared it', async () => {
      const {
        runner,
        sessionRevoker,
      } = buildFixture({
        renewCapsules: [
          FakeCapsule.asError({
            code: 'unauthenticated-code',
          }),
        ],
      })

      const firstAnswer = deferAnswer()
      const secondAnswer = deferAnswer()
      const lateAnswer = deferAnswer()
      const requests = [
        runner.runRequest({
          launchRequest: () => firstAnswer.promise,
        }),
        runner.runRequest({
          launchRequest: () => secondAnswer.promise,
        }),
        runner.runRequest({
          launchRequest: () => lateAnswer.promise,
        }),
      ]

      firstAnswer.resolve(FakeCapsule.asError({
        code: 'unauthenticated-code',
      }))
      secondAnswer.resolve(FakeCapsule.asError({
        code: 'unauthenticated-code',
      }))
      await requests[0]
      lateAnswer.resolve(FakeCapsule.asError({
        code: 'unauthenticated-code',
      }))
      await Promise.all(requests)

      expect(sessionRevoker.revokeSession.mock.calls)
        .toEqual([
          [{ isRefused: true }],
        ])
    })
  })

  describe('a request of a refused session answered after a new sign-in', () => {
    test('is not renewed for the new session', async () => {
      const {
        sessionStore,
        runner,
        renewLaunches,
      } = buildFixture({
        renewCapsules: [
          FakeCapsule.asError({
            code: 'unauthenticated-code',
          }),
          FakeCapsule.asAnswer({
            renewedAccessToken: 'renewed-token',
          }),
        ],
      })

      const lateAnswer = deferAnswer()
      const lateRequest = runner.runRequest({
        launchRequest: () => lateAnswer.promise,
      })

      await runner.runRequest({
        launchRequest: async () => FakeCapsule.asError({
          code: 'unauthenticated-code',
        }),
      })
      sessionStore.accessToken.value = 'signed-in-token'
      lateAnswer.resolve(FakeCapsule.asError({
        code: 'unauthenticated-code',
      }))
      await lateRequest

      expect(renewLaunches)
        .toHaveLength(1)
    })
  })

  describe('a sign-out', () => {
    test('keeps the token when the request never reached the server', async () => {
      const {
        sessionStore,
        sessionRevoker,
      } = buildRevokerFixture({
        signOutCapsule: FakeCapsule.asError({
          code: '192.X000.001',
        }),
      })

      const signOut = await sessionRevoker.revokeSession()

      expect(signOut.signedOut)
        .toBe(false)
      expect(signOut.capsule.getErrorMessage())
        .toBe('192.X000.001')
      expect(sessionStore.accessToken.value)
        .toBe('held-token')
    })

    test('drops the token once the server revoked the session', async () => {
      const {
        sessionStore,
        sessionRevoker,
      } = buildRevokerFixture({
        signOutCapsule: FakeCapsule.asAnswer({
          signedOutAnswer: true,
        }),
      })

      const signOut = await sessionRevoker.revokeSession()

      expect(signOut.signedOut)
        .toBe(true)
      expect(sessionStore.accessToken.value)
        .toBeNull()
    })

    test('keeps the token on an answer that does not say signed out', async () => {
      const {
        sessionStore,
        sessionRevoker,
      } = buildRevokerFixture({
        signOutCapsule: FakeCapsule.asAnswer(),
      })

      const signOut = await sessionRevoker.revokeSession()

      expect(signOut.signedOut)
        .toBe(false)
      expect(sessionStore.accessToken.value)
        .toBe('held-token')
    })

    test('drops the token of a refused session even when the request never reached the server', async () => {
      const {
        sessionStore,
        sessionRevoker,
      } = buildRevokerFixture({
        signOutCapsule: FakeCapsule.asError({
          code: '192.X000.003',
        }),
      })

      const signOut = await sessionRevoker.revokeSession({
        isRefused: true,
      })

      expect(signOut.signedOut)
        .toBe(true)
      expect(sessionStore.accessToken.value)
        .toBeNull()
    })
  })
  describe('a renewal in flight during a sign-out', () => {
    test('leaves no token when the renewal answers after the sign-out', async () => {
      const {
        sessionStore,
        sessionRenewer,
        sessionRevoker,
        renewAnswer,
        signOutAnswer,
      } = buildSignOutRaceFixture()

      const renewing = sessionRenewer.renewSession()
      const signingOut = sessionRevoker.revokeSession()

      signOutAnswer.resolve(FakeCapsule.asAnswer({
        signedOutAnswer: true,
      }))
      await Promise.resolve()
      renewAnswer.resolve(FakeCapsule.asAnswer({
        renewedAccessToken: 'late-token',
      }))
      await Promise.all([renewing, signingOut])

      expect(sessionStore.accessToken.value)
        .toBeNull()
    })

    test('leaves no token when the renewal starts after the sign-out went out', async () => {
      const {
        sessionStore,
        sessionRenewer,
        sessionRevoker,
        renewAnswer,
        signOutAnswer,
      } = buildSignOutRaceFixture()

      const signingOut = sessionRevoker.revokeSession()
      await Promise.resolve()
      const renewing = sessionRenewer.renewSession()

      signOutAnswer.resolve(FakeCapsule.asAnswer({
        signedOutAnswer: true,
      }))
      await signingOut
      renewAnswer.resolve(FakeCapsule.asAnswer({
        renewedAccessToken: 'late-token',
      }))
      await renewing

      expect(sessionStore.accessToken.value)
        .toBeNull()
    })
  })

  describe('a renewal of the signed-out session answered after a new sign-in', () => {
    test('is not read as a refusal of the new session', async () => {
      const {
        sessionStore,
        sessionRenewer,
        sessionRevoker,
        renewAnswer,
        signOutAnswer,
      } = buildSignOutRaceFixture()

      const signingOut = sessionRevoker.revokeSession()
      await Promise.resolve()
      const renewing = sessionRenewer.renewSession()

      signOutAnswer.resolve(FakeCapsule.asAnswer({
        signedOutAnswer: true,
      }))
      await signingOut
      sessionStore.accessToken.value = 'new-session-token'
      renewAnswer.resolve(FakeCapsule.asError({
        code: 'unauthenticated-code',
      }))
      const renewal = await renewing

      expect(renewal.failure)
        .toBe('unavailable')
      expect(sessionStore.accessToken.value)
        .toBe('new-session-token')
    })
  })

  describe('a renewal queued on the lock across a sign-out', () => {
    test('leaves no token once the lock lets it run', async () => {
      const lockGate = deferAnswer()
      const {
        sessionStore,
        sessionRenewer,
        sessionRevoker,
        renewAnswer,
        signOutAnswer,
      } = buildSignOutRaceFixture({
        renewalLocks: {
          request: (name, runUnderLock) => lockGate.promise
            .then(runUnderLock),
        },
      })

      const signingOut = sessionRevoker.revokeSession()
      await Promise.resolve()
      const renewing = sessionRenewer.renewSession()

      signOutAnswer.resolve(FakeCapsule.asAnswer({
        signedOutAnswer: true,
      }))
      await signingOut
      lockGate.resolve()
      renewAnswer.resolve(FakeCapsule.asAnswer({
        renewedAccessToken: 'late-token',
      }))
      const renewal = await renewing

      expect(renewal.failure)
        .toBe('unavailable')
      expect(sessionStore.accessToken.value)
        .toBeNull()
    })
  })

  describe('the request-healing composable', () => {
    test('never shows the screen a refused attempt while it is retried', async () => {
      const {
        runner,
      } = buildFixture({
        heldToken: 'expired-token',
        renewCapsules: [
          FakeCapsule.asAnswer({
            renewedAccessToken: 'renewed-token',
          }),
        ],
      })
      const answers = [
        FakeCapsule.asError({
          code: 'unauthenticated-code',
        }),
        FakeCapsule.asAnswer(),
      ]
      const client = {
        capsuleRef: { value: null },
        invokeRequestOnEvent: async () => {
          client.capsuleRef.value = answers.shift()
        },
      }

      const composable = buildHealingComposable({
        client,
        runner,
      })

      const shown = []
      const holder = {
        current: composable.capsuleRef.value,
      }
      Object.defineProperty(composable.capsuleRef, 'value', {
        get: () => holder.current,
        set: value => {
          shown.push(value)
          holder.current = value
        },
      })

      await composable.invokeRequestOnEvent({})

      expect(shown.map(capsule => capsule.getErrorMessage()))
        .toEqual([null])
    })
  })
})
