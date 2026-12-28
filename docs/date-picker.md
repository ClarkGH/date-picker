# How the date picker works

This is for people changing the code. [Using the date picker](usage.md) covers it from the outside.

The core idea: what the field *shows* and the date that's *committed* are two separate things. Typing only changes what's shown. Leaving the field, pressing Enter, or clicking a day commits it. Lit draws everything, and Floating UI floats the calendar under the field.

## Table of Contents

- [Files](#files)
- [Rules](#rules)
- [State](#state)
- [Typing and committing](#typing-and-committing)
- [Positioning lifecycle](#positioning-lifecycle)
- [Keyboard and focus](#keyboard-and-focus)
- [Forms](#forms)
- [Decisions](#decisions)
- [Navigation](#navigation)

## Files

| File | Holds |
|---|---|
| [date-picker.ts](../src/date-picker.ts) | The component: state, rendering, keyboard, forms, styles |
| [date-utils.ts](../src/date-utils.ts) | Calendar math: parsing, validating, month grids, stepping days and months. No DOM, no Lit |
| [strings.ts](../src/strings.ts) | Every piece of UI text, and how overrides merge |
| [index.ts](../src/index.ts) | The main entry: exports the class and types, registers nothing |
| [define.ts](../src/define.ts) | The `/define` entry: registers the tag, safely, if it isn't already taken |
| [react.ts](../src/react.ts) | The `/react` entry: a React component made with `@lit/react`, which registers the tag on import |
| [react-fallback.ts](../src/react-fallback.ts) | The fallback input the React wrapper renders inside the tag. Internal, not an entry |
| [vue.ts](../src/vue.ts) | Types only: tells Vue's template checker what the tag accepts. Becomes `types/vue.d.ts`, the `/vue` entry |
| [custom-elements-manifest.config.mjs](../custom-elements-manifest.config.mjs) | How `pnpm analyze` builds `custom-elements.json` from the class's JSDoc |

## Rules

1. **`selectedDate` is always valid or empty.** Not from typing, not from a page setting it. Anything that reads it can trust it.
2. **One way in.** Every value change goes through `_commit`, so `change` fires once, and only on a real change.
3. **The view is not the value.** `_viewYear` and `_viewMonth` are what the calendar shows. Browsing to March doesn't change the date.
4. **The calendar mirrors the field.** The highlighted day comes from the field's text, not `selectedDate`, so the two never disagree.
5. **Months are 1-based outside `date-utils.ts`.** JavaScript's 0-based month stays inside that file. See [Pitfalls: zero-based months](pitfalls.md#zero-based-months).
6. **Calendar math stays pure.** No DOM or Lit in `date-utils.ts`, so it's tested on its own.
7. **Never `new Date(string)`.** Parse the parts and build the date from numbers. See [Pitfalls: timezones](pitfalls.md#timezones-and-string-parsing).

## State

| Field | Holds |
|---|---|
| `selectedDate` | The committed date (public) |
| `isFieldValid` | Whether the field's text is a real date. Worked out from `_text` each time, never stored (public, read-only) |
| `_text` | What the field shows. Differs from `selectedDate` while the text is invalid |
| `_shownProblem` | The error under the field. Set on blur or Enter, not on every keystroke |
| `_viewYear`, `_viewMonth` | The month on screen |
| `_focusDay` | The one day in the grid that Tab lands on |
| `_isOpen` | Whether the calendar is showing |
| `_formDisabled` | Set by a disabled `<fieldset>`, separate from `disabled` |
| `_stopPositioning` | Stops Floating UI's scroll and resize tracking while open, or `null` |
| `_opener` | `input` or `button`: where focus goes back when the calendar closes |
| `_fallback` | The page's no-JavaScript `<input>` child, if it has one |
| `_strings` | `strings` merged with the defaults, rebuilt only when `strings` changes |

When a page sets `selectedDate`, `willUpdate` syncs `_text` and the view to it, cleaning the value up to follow Rule 1. That never fires `change`, because the page made the change itself.

## Typing and committing

| When | What happens |
|---|---|
| Typing | `_text` updates. Once it's a complete, real date, the calendar jumps to it. Nothing commits and no error shows |
| Blur or Enter | Empty clears the date. Valid text is rewritten as `MM/DD/YYYY` and committed. Invalid text stays, and the error shows |
| Clicking a day | `formatDate` builds the value, it's committed, and the calendar closes with focus back on whatever opened it |

Validation waits for blur because half-typed text like `04/0` is never valid, and an error flashing mid-typing is noise. Native inputs wait too.

`formatDate` writes exactly what `parseDate` reads. The first version wrote `4/3/2023`, which the blur check then rejected. See [Pitfalls: output that fails your own input](pitfalls.md#output-that-fails-your-own-input).

## Positioning lifecycle

```text
open  -> _isOpen = true, listen for outside clicks -> wait for the render
      -> showPopover -> autoUpdate -> await the first computePosition -> focus a day
close -> stop autoUpdate, stop listening -> _isOpen = false -> Lit removes the calendar
```

The calendar closes on: the button, Escape, picking a day, clicking outside, focus leaving the component, or the component leaving the page.

- **Wait for the render.** Setting `_isOpen` only schedules a render. Positioning right away hands the library `null`, which is what the first version did.
- **Re-check after waiting.** A fast open-close-open can resume the first open late. `_open` stops if it's closed again or tracking already started.
- **Stop on every close.** `autoUpdate` listens for scroll and resize. Not calling its cleanup leaks those listeners on every open. The outside-click listener follows the same rule.
- **Position before focusing.** Placement is async. Focusing before it lands scrolls the page to a temporary spot, so `_open` waits for the first placement.
- **The top layer.** `popover="manual"` and `showPopover()` lift the calendar above the whole page, so no `overflow: hidden` parent can clip it and no `z-index` can cover it. "Manual" skips the browser's own close-on-Escape and close-on-outside-click, because the picker does its own.
- **Failures aren't fatal.** If placement fails, the error is logged and the calendar shows unpositioned, below the field.

## Keyboard and focus

This follows the WAI-ARIA APG [date picker dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/) example. The field is a `combobox` that opens a **non-modal** dialog. Non-modal, because you can keep typing while the calendar is open. A modal tells screen readers to hide everything outside it, including the field you're typing in. An earlier version did exactly that.

The key list is in [Using: Keyboard](usage.md#keyboard).

**One tab stop in the grid.** Only the `_focusDay` cell has `tabindex="0"`, and the arrow keys move it. Otherwise Tab would stop on all 30 days.

| After | Focus goes to | Why |
|---|---|---|
| Opening | The field's date, else today | Start where the user is |
| Picking, or Escape in the calendar | The field or button that opened it | Otherwise focus falls to `<body>` and keyboard users lose their place. Going to the button after opening from the field moved them somewhere they hadn't been |
| Clicking outside, or tabbing out | Wherever the user went | They chose to leave |
| Switching windows | Nowhere; the calendar stays open | The browser reports this as focus moving to nothing (`relatedTarget` is `null`), and closing would surprise someone who comes back |

**What screen readers get:** the field has `aria-expanded`, `aria-controls` and `aria-describedby` for the hint and error. The button's name includes the date ("Change date, November 3, 2026"). The grid is labeled by a hidden month and year that's announced when it changes. Column headers carry full day names, so a cell reads "Sunday, 3". The selected day has `aria-selected`, and today has `aria-current="date"`.

## Forms

The element is **form-associated**: `ElementInternals` lets it join a `<form>`, which an input inside a shadow root can't do on its own. See [Pitfalls: forms and shadow DOM](pitfalls.md#forms-and-shadow-dom).

| Piece | How |
|---|---|
| Value | `setFormValue` after every render, and before each `change` event so handlers can read or submit the form: `selectedDate`, or `''` while the text is invalid |
| Validity | Follows what's typed, so Submit is blocked even before blur. Empty and `required` gives `valueMissing`, anything else `badInput` |
| Enter | Shadow-root inputs don't submit the outer form, so Enter commits, updates validity, and clicks the form's submit button, like a native Enter. If that button is disabled, nothing happens. With no submit button, it calls `requestSubmit()` |
| Reset | `formResetCallback` restores the `selecteddate` attribute, the same default-vs-current split as `value` on `<input>`. No `change` |
| Disabled | `disabled`, or `formDisabledCallback` from a `<fieldset>`. Disabled fields don't validate |
| Restore | `formStateRestoreCallback` puts the value back on back/forward navigation |

Without `ElementInternals` (Safari before 16.4, jsdom), the picker works but isn't part of the form, unless the page added a fallback input.

**The fallback input.** An `<input>` child is the page's no-JavaScript field. The shadow root has no `<slot>`, so once the picker runs, the child isn't drawn. It's still in the form, though, so `_adoptFallback` takes its value and disables it, so the date isn't sent twice. Where `ElementInternals` is missing, it stays enabled and `_syncForm` writes the value into it instead. Where it isn't missing, `_syncForm` disables it again on every update, because a framework that renders the fallback can turn it back on: React does, when `disabled` goes from true to false.

**The React wrapper renders a fallback** when the picker has a `name` and no children ([react-fallback.ts](../src/react-fallback.ts)). It's what makes a server-rendered form work without JavaScript, since the server can't draw the picker. The input has `suppressHydrationWarning`, because the picker can disable it before React hydrates. It's looked for on connect and again after the first render, in case the parser hadn't reached the child yet. Reset goes back to the child's `defaultValue` when there's no `selecteddate` attribute.

`checkValidity()`, `reportValidity()`, `validity`, `validationMessage`, `willValidate` and `form` pass through to `ElementInternals`, like an input's. Without it, they say "valid" and `null`.

## Decisions

Choices that might look odd, and why.

**Typing**

| Choice | Why |
|---|---|
| Keep invalid text | Wiping it throws away what someone typed. Keeping it lets them fix one digit |
| Validate on blur, not per keystroke | Half-typed dates are never valid, so per-keystroke errors are noise |
| Reject two-digit years | `23` could be 1923 or 2023, and different apps would guess differently |
| `setFullYear`, not `new Date(y, m, d)` | The constructor turns years 0-99 into 1900-1999. See [Pitfalls: two-digit years](pitfalls.md#two-digit-years) |
| Years 1 to 9999 | `MM/DD/YYYY` can't write past 9999, and year 0 is 1 BC, which `Intl` writes as year 1 |
| `locale` changes names, not the format | A different format needs a different parser. See [Pitfalls: format ambiguity](pitfalls.md#format-ambiguity) |
| A bad `locale` warns instead of throwing | `Intl` throws on a malformed tag, which would break the render |
| The event is `change`, not `date-change` | It's what Lit, Vue and plain JavaScript expect. In React 19, `onChange` still fires once and `e.target.selectedDate` has the value. A renamed event would mean writing `ondate-change` in React |

**Rendering**

| Choice | Why |
|---|---|
| `.selected` property on each `<option>` | The `selected` attribute stops working once the user picks an option by hand. `.value` on the `<select>` runs before the options exist |
| `live()` on the field's value | The user types between renders, so Lit's last value can be stale. `live()` checks the real one |
| Year list of ±100 years | ±500 meant 1,001 options and "1 of 1001" to a screen reader. `guard()` rebuilds it only when the year changes |
| The year list stretches | A typed year outside the list is added, or the dropdown would show the wrong year |
| `<td>` cells, not a `<button>` per day | A real table gives screen readers rows and column headers for free |
| `type="button"` on the icon button | A bare `<button>` in a form submits it |
| `pointerdown` and `composedPath()` for outside clicks | `pointerdown` fires before focus moves and covers touch. `e.target` is always the host from outside the shadow root; `composedPath()` sees the real element |

**Accessibility**

| Choice | Why |
|---|---|
| A label rendered inside the component | A page's `<label for>` can't reach inside a shadow root. One string for the visible and spoken name passes WCAG 2.5.3. Not a `<slot>`, because browsers disagree on slotted label text. See [Pitfalls: labels](pitfalls.md#labels-and-shadow-dom) |
| The format as visible text | Placeholders vanish as you type and aren't read reliably (WCAG 3.3.2) |
| `delegatesFocus` | `picker.focus()` reaches the field, so "jump to the error" links work |
| No Tab trap | Traps are for modal dialogs. Leaving the component closes the calendar instead |
| A two-tone focus ring | One color vanished on the selected day, which is where focus lands (WCAG 2.4.7) |
| Error colors measured, plus an override | `red` measured 4.0:1, below the 4.5:1 minimum (WCAG 1.4.3). The page's background is unknown, so `--consistent-date-picker-error-color` lets it adjust |
| Error color from `light-dark()`, not `prefers-color-scheme` | The OS theme isn't the page's. A light page on a dark-mode OS got pink error text on white, about 1.9:1. `light-dark()` follows the page's `color-scheme`, like `Canvas` does |
| The invalid outline only shows while unfocused | Both were outlines, so focusing an invalid field looked like nothing happened (WCAG 2.4.7). A `box-shadow` ring would keep both, but WebKit drops box shadows on text inputs |
| `lang` on the month names, weekday names and heading | They follow `locale`, so a French month in an English page needs `lang` or a screen reader says it with an English voice (WCAG 3.1.2). The dialog's labels come from `strings`, so they don't get it |
| Logical CSS (`inset-inline-end`, `text-align: start`) | Right to left, `right: 0` put the button over the start of the typed text. In the grid, Left and Right swap too, since the week runs right to left |
| An `autocomplete` property | For a birth date, `bday` lets the browser fill it in (WCAG 1.3.5) |
| Sizes that shrink | At a 320px viewport (400% zoom) it fits without sideways scrolling (WCAG 1.4.10) |
| `min-height` on the field | Keeps the button above the 24×24 minimum target (WCAG 2.5.8) |

**Styling and build**

| Choice | Why |
|---|---|
| Custom properties for theming | The only page CSS that crosses the shadow boundary. Each defaults to the original look |
| No property for the focus ring | A themed ring could match the day behind it and vanish |
| `::part()` names for the pieces | Custom properties only cover what we chose to expose. Parts let a page restyle anything else, without forking |
| States as extra part names (`day selected`) | `::part()` can't read attributes like `aria-selected`, so the state has to be in the part name |
| A `part` on blank cells (`empty`) | A borderless or compact grid needs to restyle them too |
| Parts can still remove the focus ring | CSS can't stop `::part(day):focus-visible` from overriding it. The docs ask pages to keep one |
| `rem`, not `px`, for calendar text | `16px` ignored the reader's browser font size (WCAG 1.4.4) |
| `font: inherit` on the field and dropdowns | Form controls use their own small 13.33px font, not the page's |
| System colors (`Canvas`, `Highlight`) as defaults | They follow light and dark mode without a palette |
| The host is as wide as the field | The calendar floats, so the page can align the picker like any input |
| TypeScript 6, not 7 | 7 is the native compiler rewrite. Tools this project will need, like `vue-tsc`, build on the JavaScript compiler's API |
| Lit and Floating UI left out of the bundle | An app that already has them would ship them twice. 45.6 KB became 21.9 KB, and 19.6 KB after the Vite 8 upgrade |
| Lit is a peer dependency, Floating UI a normal one | Two copies of Lit on a page cause warnings and wasted bytes, so the app supplies Lit. Floating UI is small, and an app that has it already dedupes it |
| Floating UI, not Popper | Popper 2 is in maintenance mode, and Floating UI is its successor. It handles the top layer itself, so WebKit's wrong `offsetParent` there needs no workaround, and it's about half the size (4.0 KB vs 7.4 KB gzipped) |
| `flip` with `fallbackStrategy: 'bestFit'`, plus `size` | When neither side fits, open on the roomier side and shrink to the room there. Without `size`, a tall calendar opened off the top of the page. 1.0.0 stayed below instead, and focusing a day scrolled the page and hid the field (fixed in 1.0.1) |
| Rows shrink to the room (`--_room`), down to 2.75rem | 1.0.1 shrank the calendar by scrolling inside, so focusing today in the last row hid the month and year. `size` passes the room to CSS, and rows take `(room - 7rem) / 6`: 7rem covers the rest of the calendar (78-101px measured), and 6 weeks keeps the height steady between months (1.0.2) |
| Open at the top: `scrollTop = 0`, then `focus({ preventScroll: true })` | Below the 2.75rem row floor it still scrolls inside. Opening shows the month and year first; the focused day may start below, and the first arrow key scrolls it into view. A sticky month row was tried and dropped: more CSS for the same result |
| The tag is the package name, `consistent-date-picker` | A bare `date-picker` would clash with other libraries. Matching the package name tells you where the tag comes from |
| CSS properties use the full tag name | `--date-picker-accent` could be picked up from styles meant for another date picker |
| A React wrapper, from `@lit/react` | React 18 sets props as attributes and can't listen for custom events. The wrapper sets properties and maps events. It's Lit's own adapter, so it follows Lit |
| The wrapper's event is `onDateChange`, not `onChange` | React treats `onChange` as its own change handler and passes its own event object. A new name gets the real event, with `detail` |
| The wrapper registers the tag on import | React users import one thing. It goes through the same guarded `define` |
| `@lit/react` is a normal dependency, not a peer | It's small and has no dependencies, and only the `/react` entry imports it, so other apps never bundle it. As a peer, every React user would need a second install step |
| `text-align: start` on the host | A parent with `text-align: center` would otherwise center the label, hint and error |
| `react` is an optional peer dependency | Only the `/react` entry uses it, so Lit and Vue apps never install it |
| Vue types through `GlobalComponents`, as a types-only entry | It's how Vue learns about globally available tags. Types only, because Vue needs no runtime help, just the `isCustomElement` setting |
| The Vue props type is built from the class | `Pick<DatePicker, ...>` means a renamed property breaks the Vue types at compile time, not silently |
| `@change` is typed through an `onChange` prop | Vue checks `@change` against `onChange`, so that's where the event's type goes |
| No server-side rendering of the picker itself | Lit can render shadow DOM on the server (`@lit-labs/ssr`), but Floating UI and `ElementInternals` only exist in browsers. Importing is safe, which is what servers need |
| Server safety relies on Lit's Node build | Lit's `node` export supplies a stand-in `customElements` and `HTMLElement`, so importing on a server doesn't throw. The `node` example app fails if that ever stops |
| Registering is a separate import (`/define`) | Importing the class shouldn't have side effects. It lets apps pick their own tag, and keeps server rendering from touching `customElements` |
| `define` checks before registering | Registering a tag twice throws, which would crash a page that loads two copies. It warns instead |
| `.js` on relative imports in `.ts` files | TypeScript copies import paths into the type files as written. Projects using `node16` or `nodenext` resolution need the extension, or the types fail to load |
| `public/` isn't copied into `dist/` | It holds the demo page's assets, not the library's |
| A generated `custom-elements.json` | The standard file editors and docs tools read to learn a tag's properties, events and CSS properties. It's built from JSDoc tags (`@tagname`, `@fires`, `@cssprop`), so the code is the source |
| The manifest is checked against the docs | A property added to the code but not [usage.md](usage.md), or the other way around, fails the build |
| `attribute: 'selecteddate'` written out | Lit already lowercases it. Writing it out makes the manifest list the attribute HTML actually accepts |
| Private members and `@internal` left out of the manifest | Editors would otherwise suggest `_viewYear` and the form callbacks as if they were API |

## Navigation

- **[Index](INDEX.md)** - Start here
- **[Using the date picker](usage.md)** - Properties, typing, keyboard, forms, styling
- **[Testing](testing.md)** - Running and trusting the tests
- **[Pitfalls](pitfalls.md)** - Problems most date pickers hit
