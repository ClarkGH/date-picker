# Changelog

This project follows [semantic versioning](https://semver.org): a major version for changes that can break a page, minor for new features, patch for fixes.

## 1.0.4 (2026-12-27)

- Fixed: during a `change` event, the form still held the previous date, so a page that submitted or read its form on `change` got the old value.
- Fixed: setting `selectedDate` to `undefined` or `null`, or removing the `selecteddate` attribute, threw an error, and in the React wrapper the field didn't appear. It now clears the date. `strings` set to `null` uses the default text.
- Fixed: Enter in the field now acts like Enter in a plain input. It uses the form's submit button, so that button's `name` and `value` are sent, and it does nothing while that button is disabled.

## 1.0.3 (2026-12-01)

- Fixed: the calendar's rows grew and shrank while the page scrolled. Rows are now sized once when the calendar opens.
- Fixed: a date typed into the fallback field before the script loaded was replaced by `selecteddate`. What the user typed now wins, as it would in a plain input.
- Fixed: the Vue types didn't include `autocomplete`, so `autocomplete="bday"` failed under `strictTemplates`.

## 1.0.2 (2026-11-30)

- Fixed: on a short screen, the calendar opened scrolled to today's row, hiding the month and year. The calendar now always opens at its top, and its rows shrink so it usually fits without scrolling.

## 1.0.1 (2026-11-30)

- Fixed: on a short screen, opening the calendar could scroll the page and hide the field. The calendar now opens on the side with more room and shrinks to fit there, scrolling inside if needed.
- Fixed: the calendar could touch the edge of the window. It now keeps 8px from each side.

## 1.0.0 (2026-11-30)

The first release.

- `<consistent-date-picker>`: a text field plus a calendar popup. Type `MM/DD/YYYY` (looser input like `4/3/2023` is cleaned up) or pick a day.
- Keyboard and screen reader support, following the WAI-ARIA date picker pattern. Built to WCAG 2.2 AA: checked with axe in light and dark mode, and tested by hand with the Orca screen reader.
- Works in forms like a native input: `name`, `required`, `disabled`, reset, back/forward restore, Enter to submit, and `checkValidity()`, `reportValidity()`, `validity` and `form`.
- An `<input>` child works as the field when JavaScript doesn't run, and is sent with the form in browsers without form support for custom elements.
- Right-to-left pages, and `autocomplete` for the text field.
- `locale` for month and weekday names, marked with `lang`, and `strings` to translate or reword any UI text.
- Styling through 8 `--consistent-date-picker-*` custom properties and 15 `::part()` names.
- Entry points:
  - `consistent-date-picker`: the class and types, with no side effects
  - `consistent-date-picker/define`: registers the tag, and is safe to load twice
  - `consistent-date-picker/react`: a React 18 and 19 component with an `onDateChange` prop. With a `name`, it renders the fallback input itself, so server-rendered forms work without JavaScript
  - `consistent-date-picker/vue`: template types for Vue and `vue-tsc`
- Ships `custom-elements.json` for editor tooling, and TypeScript types, including a typed `change` event.
- Safe to import during server rendering (Next.js, Nuxt, Astro).
