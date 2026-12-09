---
name: hof-cp-select
description: Use when picking one or more values from a list in a repo that consumes @openreachtech/furo-vue — "dropdown select", "pick from a list", "searchable dropdown", "typeahead field", "multi-select with search". Routes to FuroSelect, FuroAutocompleteField.
---

# FuroSelect and FuroAutocompleteField

Two molecules for choosing from a list, differing in how the user finds an
option. `FuroSelect` is a plain dropdown: it renders a fixed `options` array
(with optional groups) in a popover and the user picks by clicking/keyboard
navigation — no text filtering. `FuroAutocompleteField` is a text-input-driven
combobox: the user types to filter (client-side via `localCompare`, or against
a parent-owned/API-driven list when `localCompare: false`), with debounced
`search-keyword` emission, optional "select all", and optional "create new
option" rows. Use `FuroSelect` for short, known lists (status, role); use
`FuroAutocompleteField` when the list is long, searched, or fetched
asynchronously.

- Layer: molecule
- Import:
  - `import { FuroSelect } from '@openreachtech/furo-vue'`
  - `import { FuroAutocompleteField } from '@openreachtech/furo-vue'`
- Manifest entry: `node_modules/@openreachtech/furo-vue/public/furo-vue/components.json` → `components[].name === 'FuroSelect' | 'FuroAutocompleteField'`

Read the manifest before writing markup if you need to confirm this
information is still current — the library may have added props/events since
this skill was written.

## When NOT to use

- Free-form text entry, not a pick from a list → use `hof-cp-text-field`.
- A menu of actions to trigger (not a value to store) → use `hof-cp-dropdown-menu`.
- A simple boolean choice → use `hof-cp-checkbox-toggle`.
- Needs a label / hint / error message around it → wrap in `FuroControlBlock` (see `hof-cp-control-block`), don't hand-roll a `<label>`.
- Grouped toolbar-style toggle buttons rather than a value-bearing field → use `hof-cp-toggle-group`.

## Props

### FuroSelect

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `parcel` | `object \| null` | `null` | Root behavior and Furo fields. |
| `triggerParcel` | `object \| null` | `null` | Extra attributes applied to the trigger part. |
| `portalParcel` | `object \| null` | `null` | Attributes of the portal the option list renders in, such as `to` or `disabled`. From furo-vue 1.5.0 only; 1.4.0 accepts the prop and ignores it. See [Where the option list renders](#where-the-option-list-renders). |
| `contentParcel` | `object \| null` | `null` | Extra attributes applied to the content part (side-offset defaults to 4). |

### FuroAutocompleteField

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `parcel` | `FuroAutocompleteFieldParcel \| null` | `null` | Furo behavior. The only public prop; HTML / form attributes pass through to the root. |

## `parcel` fields

### FuroSelect

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `value` | `string \| number \| object \| null` | `null` | Controlled value; an array when multiple. Objects are supported. |
| `defaultValue` | same as `value` | — | Uncontrolled initial value. |
| `options` | `Array<FuroSelectOption>` | `[]` | Unified list of groups and leaf rows. |
| `invalid` | `boolean` | `false` | Invalid visual state plus `aria-invalid` on the trigger. |
| `loading` | `boolean` | `false` | Loading state on the trigger; suppresses the empty row. |
| `placeholder` | `string` | `''` | Placeholder shown in the value display. |
| `textDirection` | `'toRight' \| 'toLeft'` | `'toRight'` | Maps to the root `dir` (ltr / rtl). |
| `multiple` | `boolean` | `false` | Enables multi-select on the root. |
| `disabled` | `boolean` | `false` | Disables the whole control; may also be set as a fallthrough attribute. |

### FuroAutocompleteField

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `value` | `FuroAutocompleteOption \| FuroAcceptableValue \| Array<FuroAutocompleteOption \| FuroAcceptableValue> \| null` | — | Controlled selection; synced to the internal value, with fallthrough `value` as fallback. |
| `options` | `Array<FuroAutocompleteOption \| FuroAcceptableValue>` | `[]` | List rows (groups and leaves). |
| `placeholder` | `string` | `'Select an option'` | Input placeholder. |
| `loading` | `boolean` | `false` | Input spinner; filtered list returns empty and the empty state is suppressed. |
| `invalid` | `boolean` | `false` | Root invalid class. |
| `disabled` | `boolean` | `false` | Disables the combobox. |
| `textDirection` | `'toRight' \| 'toLeft'` | `'toRight'` | Maps to the primitive's `dir` (ltr / rtl). |
| `multiple` | `boolean` | `false` | Multi-select; chips in the anchor. |
| `showClear` | `boolean` | `true` | Clear control shown when a value is selected. |
| `localCompare` | `boolean` | `true` | `true` filters on the client; `false` uses the parent-owned options. |
| `debounceMilliseconds` | `number` | `300` | Debounce for `search-keyword` (TimerClerk). |
| `openOnClick` | `boolean` | `true` | Passed through to the root. |
| `showSelectAll` | `boolean` | `false` | Multi only; sentinel select-all row. |
| `selectAllText` | `string` | `'Select All'` | Select-all row label. |
| `emptyText` | `string` | `'No options.'` | Default empty-slot copy. |
| `creatable` | `boolean` | `false` | Show a create row when the trimmed keyword has no exact label/value match. |
| `createOptionText` | `string` | `'Create "{keyword}"'` | Create-row text template; `{keyword}` is replaced with the trimmed keyword. |
| `searchKeyword` | `string` | — | Partial: parent to internal input via watch; no `update:search-keyword`. |
| `open` | `boolean` | — | Not implemented; the template open uses the internal popover ref. |

## Events

### FuroSelect

| Event | Payload | Fires when |
| --- | --- | --- |
| `change-value` | `SelectEmitPayload` | Fired on selection. |
| `commit-value` | `SelectEmitPayload` | Same gesture as `change-value`; selection is the commit point. |
| `update:value` | `string \| number \| object \| Array<string \| number \| object> \| null` | Selected value; for multi-select, the array of every selected value (`[]` when none is selected). |

### FuroAutocompleteField

| Event | Payload | Fires when |
| --- | --- | --- |
| `change-value` | `AutocompleteEmitPayload` | Select option, select-all, clear, or chip remove. |
| `update:value` | `FuroAutocompleteOption \| FuroAcceptableValue \| Array<FuroAutocompleteOption \| FuroAcceptableValue> \| null` | Same gesture as `change-value`; suitable for `v-model:value`. |
| `search-keyword` | `string` | After debounce while the popover is open; also `''` on clear. |
| `create-option` | `AutocompleteEmitPayload` | Select the create row (creatable); read the typed value via `extractTrimmedSearchKeyword()`. |

Note: `FuroAutocompleteField` has no `commit-value` — `change-value` already
fires at the selection point.

## Slots

### FuroSelect

| Slot | Scoped props | Description |
| --- | --- | --- |
| `trigger-content` | — | Value display and trigger icon area. |
| `group` | `{ group, groupIndex }` | Group label and its child options. |
| `option` | `{ option, optionIndex, group?, groupIndex? }` | Option row text and indicator. |
| `empty` | — | Shown when `options` is empty and not loading. Default text: `No options`. |

### FuroAutocompleteField

| Slot | Scoped props | Description |
| --- | --- | --- |
| `trigger-left` | — | Optional leading anchor content. |
| `trigger-right` | — | Caret icon inside the trigger part. |
| `select-all` | — | Select-all label text (scoped checked / indeterminate / disabled not wired). |
| `group` | `{ group, groupIndex }` | Group and its children. |
| `group-label` | `{ group, groupIndex }` | Group header text. |
| `option` | `{ option, optionIndex, group?, groupIndex? }` | Row and indicator. |
| `option-text` | `{ option, optionIndex }` | Label text. |
| `empty` | `{ searchKeyword, loading }` | Shown when the filtered list is empty and not loading; defaults to `emptyText`. |
| `loading` | `{ searchKeyword }` | Spinner shown in the list. |
| `create-option` | `{ searchKeyword }` | `createOptionText` with `{keyword}` replaced; shown only when `creatable` and no exact match. |

## Option values

Never give a `FuroSelect` option the value `''` (an empty string). The
underlying Reka UI select item (2.11.0, the version furo-vue 2.1.0 declares)
throws `A <SelectItem /> must have a value prop that is not an empty string`
when it is created, because the select reserves `''` for clearing the selection
and showing the placeholder. `FuroSelect` passes `option.value` straight to the
item (or the result of `parcel.optionValue`), so `{ label: 'None', value: '' }`
reaches that check unchanged. A missing or `null` value becomes `null`, which
the item accepts.

For an explicit "None" row, give it a non-empty sentinel such as `'none'` and
map the sentinel to your own empty value in the Context handler. To start
with nothing chosen, leave `parcel.value` at its `null` default and set
`placeholder` instead of adding a row.

## Fallthrough attributes on `FuroSelect`

`FuroSelect` hands every fallthrough attribute except `class` and `style` to
its state root, which renders no element and binds no attribute it does not
read:

| Attribute | Lands on |
| --- | --- |
| `name`, `required`, `disabled`, `autocomplete`, `by` | the control itself |
| `class`, `style` | the wrapper |
| `id`, `aria-label`, `aria-labelledby`, `aria-describedby`, `data-*`, `title`, … | nowhere: dropped |

The trigger, the `<button role="combobox">` a `<label for>` has to reach,
receives only `triggerParcel`. Put `id` and `aria-*` there:

```vue
<FuroSelect
  v-model:value="context.formValueReactive.territory"
  name="territory"
  :parcel="{ options: context.extractTerritoryOptions() }"
  :trigger-parcel="{
    id: 'territory-select',
    'aria-describedby': 'territory-error',
  }"
/>
```

## Where the option list renders

| | Before 1.5.0 | From 1.5.0 |
| --- | --- | --- |
| Option list | Renders inside the select, next to the trigger in the DOM | Renders in a portal at `body` |
| `portalParcel` | Accepted and ignored | Bound to the portal: `to` moves it, `disabled: true` keeps the list inline |
| Inside `FuroDialog` or another transformed or clipping ancestor | The ancestor becomes the list's containing block, so the list opens away from its trigger and the ancestor's overflow clips it | The list opens beside its trigger, outside the ancestor |
| Option row height | Fixed at `calc(var(--size-input-height) - 0.5rem)` | Reads `--size-option-height`, which defaults to the same value |

From 1.5.0, send the list somewhere other than `body` through `portalParcel`:

```vue
<FuroSelect
  v-model:value="context.formReactive.status"
  :parcel="{ options: context.statusOptions }"
  :portal-parcel="{ to: '#overlay-root' }"
/>
```

- A rule that styles the list through an ancestor of the select, such as
  `.order-form .unit-select-content`, stops matching from 1.5.0, because the
  list no longer sits inside that ancestor. Style it through
  `contentParcel.class` or the `.unit-select-content` class alone.
- On 1.4.0, a select inside `FuroDialog` shows the clipped, misplaced list,
  and `portalParcel` cannot fix it. Raising furo-vue to 1.5.0 is the fix.
- To raise every option row to a larger touch target from 1.5.0, override
  `--size-option-height` as `/hof-lib-tokens` describes, never the select's CSS.

## Usage

Each example shows a template and the components it registers. The `context` the template reads is created in the page's `setup()`, together with the reactive state it binds, such as `formReactive`, and returned from it ([[hof-furo-context-patterns]]).

```vue
<script>
import {
  FuroSelect,
} from '@openreachtech/furo-vue'

export default {
  components: {
    FuroSelect,
  },
}
</script>

<template>
  <FuroSelect
    v-model:value="context.formReactive.status"
    :parcel="{
      options: context.statusOptions,
      placeholder: 'Select status',
      invalid: context.hasStatusError(),
    }"
  />
</template>
```

`FuroAutocompleteField` against a server-driven list:

```vue
<script>
import {
  FuroAutocompleteField,
} from '@openreachtech/furo-vue'

export default {
  components: {
    FuroAutocompleteField,
  },
}
</script>

<template>
  <FuroAutocompleteField
    v-model:value="context.formReactive.assignee"
    :parcel="{
      options: context.assigneeOptions,
      loading: context.isSearchingAssignees,
      localCompare: false,
      placeholder: 'Search assignee',
    }"
    @search-keyword="context.onSearchAssignee({ payload: $event })"
  />
</template>
```

## Rules (per project conventions)

- Pass `parcel` + use `v-model:value` — this is the one documented exception
  to the project's general no-`v-model` rule, which applies only to
  custom in-project components, not to `furo-vue` library components.
- Never import the underlying headless primitive — only the public
  `FuroSelect` / `FuroAutocompleteField` exports.
- Keep option-list fetching, filtering (when `localCompare: false`), and
  create-option persistence in the page/component Context
  (`on{Field}SearchKeyword`, `on{Field}CreateOption` style methods), not
  inline in the template.
- Never give an option the value `''`; see [Option values](#option-values).
- Put `id` and `aria-*` in `triggerParcel`, the only route to the trigger, and
  keep `name` / `required` / `disabled` on `<FuroSelect>` itself.
- Pass only the `parcel` keys this skill lists. A component reads the keys it
  names and ignores the rest, so a mistyped key changes nothing and reports
  nothing, so check a key against the manifest rather than trusting silence.
