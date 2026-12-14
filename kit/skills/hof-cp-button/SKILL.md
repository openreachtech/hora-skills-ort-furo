---
name: hof-cp-button
description: Use when adding a clickable action trigger in a repo that consumes @openreachtech/furo-vue — "submit button", "primary button", "icon button", "loading button", "delete action button". Routes to FuroButton.
---

# FuroButton

Atom-layer action trigger. It is **not** a form-control value component — it
has no `parcel.value` and no `v-model` contract. It exposes a
`variant`/`size` visual system, `disabled`/`loading` interaction states, and
an `asChild` composition mode for merging button behavior onto another
element (e.g. an anchor or a dropdown-menu trigger). Its only contract with
the outside world is the native `click` event.

- Layer: atom
- Import: `import { FuroButton } from '@openreachtech/furo-vue'`
- Manifest entry: `node_modules/@openreachtech/furo-vue/public/furo-vue/components.json` → `components[].name === 'FuroButton'`

Read the manifest before writing markup if you need to confirm this
information is still current — the library may have added props/events since
this skill was written.

## When NOT to use

- You need a menu of multiple actions behind a single trigger → use `hof-cp-dropdown-menu` (its default trigger slot is already `FuroButton`-styled; don't nest a separate `FuroButton` inside it unless overriding the trigger content).
- You need a floating tooltip/panel anchored to a trigger → use `hof-cp-popover`.
- You need a modal/drawer opened from a click → use `hof-cp-dialog` for the panel itself; `FuroButton` is still the right choice for the element that opens it.
- You need a toggle that holds boolean state (pressed/unpressed, checked/unchecked) rather than firing a one-shot action → use `hof-cp-checkbox-toggle` or `hof-cp-toggle-group`.
- You need an inline value editor, not an action → use `hof-cp-editable-field`.

## Props

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `parcel` | `FuroButtonParcel \| null` | `null` | Furo behavior object. The only public prop; HTML attributes pass through. |

## `parcel` fields

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `variant` | `FuroButtonVariant` | `'default'` | Visual style preset. Six variants exist: default, secondary, destructive, outline, ghost, link. |
| `size` | `FuroButtonSize` | `'default'` | Size preset. Four sizes exist: default, sm, lg, and a square icon size. |
| `disabled` | `boolean` | `false` | Disables interaction; also respects a fallthrough `disabled` attribute. With `asChild`, it is bound on a `<button>` child only. |
| `loading` | `boolean` | `false` | Shows the loading slot, blocks the click emit, and sets native `disabled` on a native button root or a `<button>` slot child, which drops its focus. See [`loading`: a busy button drops focus](#loading-a-busy-button-drops-focus). |
| `asChild` | `boolean` | `false` | Merge props and behavior onto a single child element; `disabled` and `type` only onto a `<button>` child. |
| `type` | `'button' \| 'submit' \| 'reset'` | `'button'` | Native button type. With `asChild`, it is bound on a `<button>` child only. |

## Events

| Event | Payload | Fires when |
| --- | --- | --- |
| `click` | `ButtonEmitPayload` | User activates the button. Not fired while `disabled` or `loading`. |

## Slots

| Slot | Description |
| --- | --- |
| `default` | Button label or icon content. |
| `loading` | Custom spinner in the loading overlay (default: `ph:circle-notch`). |

## Usage

Each example shows a template and the components it registers. The `context` the template reads is created in the page's `setup()`, together with the reactive state it binds, such as `formReactive`, and returned from it ([[hof-furo-context-patterns]]).

```vue
<script>
import {
  FuroButton,
} from '@openreachtech/furo-vue'

export default {
  components: {
    FuroButton,
  },
}
</script>

<template>
  <FuroButton
    :parcel="{ variant: 'destructive', loading: context.isDeleting }"
    @click="context.onClickDelete({ payload: $event })"
  >
    Delete
  </FuroButton>

  <FuroButton
    :parcel="{ variant: 'outline', size: 'sm', disabled: context.isSubmitDisabled() }"
    type="submit"
  >
    Save changes
  </FuroButton>
</template>
```

With `asChild` composition onto an anchor:

```vue
<template>
  <FuroButton :parcel="{ variant: 'link', asChild: true }">
    <a href="/help">Get help</a>
  </FuroButton>
</template>
```

## `asChild`: the attribute contract

The slot child is rendered as the element itself and receives `aria-disabled`,
`aria-busy`, `class` and every other fallthrough attribute. `disabled` and
`type` reach it only when the child is itself a `<button>`. Any other element
(`<a>`, `RouterLink`, `NuxtLink`) never gets them, from the parcel or as a
fallthrough attribute, because it has no such attributes.

## `asChild`: a blocked child

While `disabled` or `loading` is true, `FuroButton` blocks the child too:

- A click is cancelled in the capture phase, before the child's own
  listeners, so an `<a href>` does not navigate and no `click` is emitted.
- Enter and Space are cancelled on keydown.
- The child leaves the tab order with `tabindex="-1"`, and a fallthrough
  `tabindex` is withheld. A `<button>` child also gets native `disabled`.

A child that writes its own `tabindex` or `disabled` in its markup keeps it.
A middle-click or "open in new tab" fires no `click`, so a blocked link still
opens that way. Render a link that must not be followed without its `href` or
`to`.

## `loading`: a busy button drops focus

While `loading` is true, `FuroButton` sets native `disabled` on a native
`<button>` root, and on a `<button>` slot child, exactly as it does for
`disabled`. A disabled button cannot hold focus, so a button that turns busy
while it has focus, such as the submit button the user just pressed, drops
focus to the page body: the focus ring disappears, a screen reader loses its
place, and a browser that does not keep the navigation starting point sends
the next Tab back to the top. Any other `asChild` child gets `tabindex="-1"`
without `disabled`, which takes it out of the tab order and leaves focus where
it is.

To keep focus on a busy button, leave `loading` and `disabled` false on it and
hold the busy state in the Context. That gives up the loading overlay and the
built-in block, so the page carries both itself:

- The Context method the click forwards to returns at once while the action
  runs, because `FuroButton` no longer blocks the emit. A form submitted with
  Enter reaches the same guard through its own submit handler.
- Pass `aria-busy` as an attribute, `:aria-busy="context.isSaving() ? 'true' : undefined"`,
  and let the label say the button is busy. Fallthrough attributes land on the
  root after the ones `FuroButton` derives from the parcel.

Keep `loading` for a button that does not have focus when it turns busy.

## Appearance

The `outline` variant's border reads `--color-input`, the stronger of the
library's two border tiers. The loading spinner stops under
`prefers-reduced-motion: reduce`, while `loading` still blocks the click emit.

## Rules (per project conventions)

- `FuroButton` is an action trigger, not a form-control — it carries no
  `parcel.value` and there is no `v-model:value` to wire up. Its only emit
  contract is `click`, which fires a `ButtonEmitPayload` and is suppressed
  automatically while `disabled` or `loading` are true.
- Never import the underlying headless primitive — only the public
  `FuroButton` export.
- Keep the decision of what a click actually does (submit a form, call a
  Submitter, navigate) in the page/component Context as a named method
  (e.g. `onClickDelete`); the template should only forward `$event` to it.
- With `parcel.asChild`, pass an element, or a component that binds `$attrs` on
  its root. Never rely on `disabled` alone to keep an `asChild` link from being
  followed: a middle-click still opens it.
- Pass only the `parcel` keys this skill lists. A component reads the keys it
  names and ignores the rest, so a mistyped key changes nothing and reports
  nothing, so check a key against the manifest rather than trusting silence.
