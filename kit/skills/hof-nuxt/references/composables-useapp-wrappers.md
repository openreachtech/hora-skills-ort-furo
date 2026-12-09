# `useApp*` wrapper pattern

```js
import {
  useFormClerk,
} from '@openreachtech/furo-nuxt'

export default function useAppFormClerk ({
  FormElementClerk,
  invokeRequestWithFormValueHash,
}) {
  const formClerk = useFormClerk({
    FormElementClerk,
    invokeRequestWithFormValueHash,
  })

  return {
    ...formClerk,
    resetFieldValidation,
    validateField,
    validateForm,
  }

  // inner named functions mutate formClerk.validationRef.value
}
```

`useAppGraphqlClient` wraps `useGraphqlClient({ Launcher })` and spreads it. Furo's client already exposes `invokeRequestOnEvent`, `invokeRequestOnMounted` (wraps `onMounted`) and `invokeRequestWithFormValueHash`, so the wrapper exists for what every request of the app shares. The boilerplate ships no such wrapper and no hook for an unauthenticated capsule. Under cookie authentication, [[hof-cookie-authentication]] builds `useAppGraphqlClient` around its session runner, which renews the token and retries. See [[hof-graphql]].
