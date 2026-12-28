import { LitElement, PropertyValues, css, html, nothing } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { live } from 'lit/directives/live.js';
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import {
  CalendarDate,
  DateValidation,
  addDays,
  addMonths,
  buildMonthGrid,
  dayOfWeek,
  daysInMonth,
  formatDate,
  formatLongDate,
  isInRange,
  isSameDate,
  monthNames,
  parseDate,
  today,
  validateDate,
  weekdayNames,
  yearRange,
} from './date-utils.js';
import { DatePickerStringOverrides, DatePickerStrings, resolveStrings } from './strings.js';

/** Years either side of today in the dropdown. Wider lists are slow for screen readers ("1 of 1001"). */
const YEAR_SPAN = 100;

const FALLBACK_LOCALE = 'en-US';

type FieldProblem = Exclude<DateValidation, { ok: true }> | { ok: false; problem: 'required' };

export type DatePickerChangeEvent = CustomEvent<{ value: string }>;

function logPositionError(err: unknown) {
  console.error('consistent-date-picker: could not position calendar', err);
}

/**
 * A text input plus a calendar popup (WAI-ARIA APG date picker combobox).
 * Value is MM/DD/YYYY or ''. Form-associated: give it a `name` and it submits with its <form>.
 * An <input> child is the no-JavaScript fallback. Registered by define.ts. How it works and why: docs/date-picker.md
 *
 * @tagname consistent-date-picker
 * @fires {DatePickerChangeEvent} change - The user changed the date. `event.detail.value` is the new value
 * @cssprop [--consistent-date-picker-font-size=1rem] - Calendar text, including the month and year dropdowns
 * @cssprop [--consistent-date-picker-background=Canvas] - Calendar background
 * @cssprop [--consistent-date-picker-text-color=CanvasText] - Calendar text color
 * @cssprop [--consistent-date-picker-border-color=currentColor] - Calendar and cell borders
 * @cssprop [--consistent-date-picker-radius=0] - Calendar corners
 * @cssprop [--consistent-date-picker-accent=Highlight] - Selected day background
 * @cssprop [--consistent-date-picker-accent-text=HighlightText] - Selected day text
 * @cssprop [--consistent-date-picker-error-color=#b3261e] - Error text and invalid ring. #f2b8b5 on a dark page
 * @csspart label - The text above the field
 * @csspart input - The text field
 * @csspart button - The calendar button
 * @csspart hint - The format hint under the field
 * @csspart error - The error message under the field
 * @csspart calendar - The calendar popup
 * @csspart header - The row holding the month and year dropdowns
 * @csspart month - The month dropdown
 * @csspart year - The year dropdown
 * @csspart grid - The table of days
 * @csspart weekday - A day-name column header
 * @csspart day - A day. Also `selected` on the selected day, and `today` on today
 * @csspart selected - The selected day, alongside `day`
 * @csspart today - Today, alongside `day`
 * @csspart empty - A blank cell before the 1st or after the last day
 */
export class DatePicker extends LitElement {
  /** @internal */
  static formAssociated = true;

  /** @internal delegatesFocus: `picker.focus()` and label clicks reach the inner input. */
  static shadowRootOptions: ShadowRootInit = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  /** The committed value: always a valid MM/DD/YYYY string, or '' when empty. */
  @property({ type: String, attribute: 'selecteddate' })
  selectedDate = '';

  /** True when the input holds a real date. False when empty or invalid. Read-only. */
  get isFieldValid(): boolean {
    return this._text.trim() !== '' && this._currentProblem() === null;
  }

  /** Visible label, and the input's accessible name. */
  @property({ type: String })
  label = 'Date';

  /** Form field name. The form submits `selectedDate` under it. */
  @property({ type: String, reflect: true })
  name?: string;

  @property({ type: Boolean, reflect: true })
  required = false;

  @property({ type: Boolean, reflect: true })
  disabled = false;

  /**
   * BCP 47 tag for month and weekday names, and the button's spoken date. The typed format
   * stays MM/DD/YYYY. An invalid tag falls back to en-US with a warning.
   */
  @property({ type: String })
  locale = FALLBACK_LOCALE;

  /** Replacement UI text. Any subset, including a subset of `errors`. */
  @property({ attribute: false })
  strings: DatePickerStringOverrides = {};

  /** Passed to the inner input, like `bday` for a birth date (WCAG 1.3.5). */
  @property({ type: String })
  autocomplete = '';

  /** The form the picker belongs to, or null. Read-only. */
  get form(): HTMLFormElement | null {
    return this._internals?.form ?? null;
  }

  /** Read-only. Null where form association isn't supported. */
  get validity(): ValidityState | null {
    return this._internals?.validity ?? null;
  }

  /** The error the browser shows when the form is blocked, or ''. Read-only. */
  get validationMessage(): string {
    return this._internals?.validationMessage ?? '';
  }

  /** Read-only. False when disabled, or where form association isn't supported. */
  get willValidate(): boolean {
    return this._internals?.willValidate ?? false;
  }

  /** Like an input's: true when valid. Fires `invalid` when not. */
  checkValidity(): boolean {
    return this._internals?.checkValidity() ?? true;
  }

  /** Like `checkValidity()`, and also shows the browser's error bubble. */
  reportValidity(): boolean {
    return this._internals?.reportValidity() ?? true;
  }

  @state() private _viewYear = today().year;
  @state() private _viewMonth = today().month;
  /** The grid's single tab stop (roving tabindex). */
  @state() private _focusDay = 1;
  /** What the input shows. Differs from selectedDate while the text is invalid. */
  @state() private _text = '';
  /** Set on blur and Enter, not on every keystroke. */
  @state() private _shownProblem: FieldProblem | null = null;
  @state() private _isOpen = false;
  /** From a disabled <fieldset> or form, separate from `disabled`. */
  @state() private _formDisabled = false;

  @query('.input-container') private _anchor!: HTMLElement | null;
  @query('input') private _input!: HTMLInputElement | null;
  @query('.toggle') private _button!: HTMLButtonElement | null;
  @query('.date-picker') private _calendar!: HTMLElement | null;
  @query('td[tabindex="0"]') private _activeCell!: HTMLElement | null;

  /** Stops Floating UI's scroll and resize tracking. Set while open. */
  private _stopPositioning: (() => void) | null = null;

  /** Where focus goes back to when the calendar closes. */
  private _opener: 'input' | 'button' = 'button';

  /** Null where form association isn't supported (Safari before 16.4, jsdom). */
  private _internals: ElementInternals | null;

  /** The light-DOM <input> a page can add for when JavaScript doesn't run. */
  private _fallback: HTMLInputElement | null = null;

  /** Cached because render reads `_locale` several times. */
  private _checkedLocale: { tag: string; resolved: string } | null = null;

  private _strings: DatePickerStrings = resolveStrings();

  constructor() {
    super();
    this.addEventListener('focusout', this._onFocusOut);
    const internals = typeof this.attachInternals === 'function' ? this.attachInternals() : null;
    this._internals = internals && typeof internals.setFormValue === 'function' ? internals : null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._adoptFallback();
  }

  protected willUpdate(changed: PropertyValues<this>) {
    if (changed.has('strings')) this._strings = resolveStrings(this.strings);
    if (changed.has('selectedDate')) this._syncFromValue(this.selectedDate);
    if (this._isDisabled && this._isOpen) this._close();
  }

  /**
   * Text typed into the fallback before the script loaded becomes the value. Where the picker
   * submits itself, the fallback is disabled so the form doesn't send the date twice.
   */
  private _adoptFallback() {
    const fallback = this.querySelector('input');
    if (!fallback || fallback === this._fallback) return;
    this._fallback = fallback;
    // Typed text (value differs from the default) wins, even over selecteddate, and even when cleared
    const typed = fallback.value !== fallback.defaultValue;
    if (typed || (!this.selectedDate && fallback.value)) this.selectedDate = fallback.value;
    if (this._internals) fallback.disabled = true;
  }

  /** Again here, in case the parser hadn't reached the fallback when the picker connected. */
  protected firstUpdated() {
    this._adoptFallback();
  }

  protected updated() {
    this._syncForm();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._close();
  }

  /** Rule 1: a loose date is stored as MM/DD/YYYY; a non-date is shown but never kept. */
  private _syncFromValue(rawValue: string | null | undefined) {
    // Frameworks pass undefined for an unset prop, and Lit sets null when the attribute is removed
    const value = rawValue ?? '';
    const parsed = parseDate(value);
    if (parsed) {
      this._text = formatDate(parsed);
      this._showDate(parsed);
      this._shownProblem = null;
      this.selectedDate = this._text;
    } else {
      this._text = value;
      this.selectedDate = '';
    }
  }

  private get _isDisabled() {
    return this.disabled || this._formDisabled;
  }

  private _currentProblem(): FieldProblem | null {
    const text = this._text.trim();
    if (text === '') return this.required ? { ok: false, problem: 'required' } : null;
    const result = validateDate(text);
    return result.ok ? null : result;
  }

  private _syncForm() {
    const problem = this._currentProblem();
    // Text that isn't a date submits '', like a native date input, not the last valid date
    const formValue = problem ? '' : this.selectedDate;
    const internals = this._internals;
    if (!internals) {
      // The fallback stays enabled, so it carries the value instead
      if (this._fallback) this._fallback.value = formValue;
      return;
    }

    // Again on every update: a framework that renders the fallback (the React wrapper) can re-enable it
    if (this._fallback) this._fallback.disabled = true;
    internals.setFormValue(formValue);
    if (this._isDisabled || !problem || !this._input) {
      internals.setValidity({});
    } else {
      const flags = problem.problem === 'required' ? { valueMissing: true } : { badInput: true };
      internals.setValidity(flags, this._message(problem), this._input);
    }
  }

  /** @internal The `selecteddate` attribute is the default value, like `value` on a native input. */
  formResetCallback() {
    this.selectedDate = this.getAttribute('selecteddate') ?? this._fallback?.defaultValue ?? '';
    // Also runs when the value didn't change, to clear any typed text
    this._syncFromValue(this.selectedDate);
    this._shownProblem = null;
  }

  /** @internal */
  formDisabledCallback(disabled: boolean) {
    this._formDisabled = disabled;
  }

  /** @internal */
  formStateRestoreCallback(state: string | File | FormData | null) {
    if (typeof state === 'string') this.selectedDate = state;
  }

  /** Falls back instead of letting a bad tag make Intl throw mid-render. */
  private get _locale(): string {
    const tag = this.locale;
    if (this._checkedLocale?.tag !== tag) {
      let resolved = tag;
      try {
        Intl.DateTimeFormat.supportedLocalesOf(tag);
      } catch {
        console.warn(`consistent-date-picker: invalid locale "${tag}", using ${FALLBACK_LOCALE}`);
        resolved = FALLBACK_LOCALE;
      }
      this._checkedLocale = { tag, resolved };
    }
    return this._checkedLocale.resolved;
  }

  private _message(problem: FieldProblem): string {
    const { errors } = this._strings;
    switch (problem.problem) {
      case 'required': return errors.required;
      case 'two-digit-year': return errors.twoDigitYear;
      case 'year': return errors.year;
      case 'month': return errors.month;
      case 'day': return errors.day(
        monthNames(this._locale)[problem.month - 1],
        problem.year,
        daysInMonth(problem.year, problem.month),
      );
      default: return errors.format;
    }
  }

  private _toggle() {
    if (this._isOpen) {
      this._close();
    } else {
      void this._open('button');
    }
  }

  private async _open(opener: 'input' | 'button') {
    if (this._isOpen || this._isDisabled) return;

    this._opener = opener;
    this._showDate(parseDate(this._text) ?? today());
    this._isOpen = true;
    document.addEventListener('pointerdown', this._onDocumentPointerDown);

    await this.updateComplete;

    // Closed, or opened twice, while waiting for the render
    const anchor = this._anchor;
    const calendar = this._calendar;
    if (!this._isOpen || this._stopPositioning || !anchor || !calendar) return;

    try {
      // The top layer escapes overflow clipping and z-index. Without the popover API it's in normal flow
      if (typeof calendar.showPopover === 'function') calendar.showPopover();
      this._stopPositioning = autoUpdate(anchor, calendar, () => {
        this._position(anchor, calendar).catch(logPositionError);
      });
      // Focusing before the first placement would scroll the page to the calendar's temporary spot
      await this._position(anchor, calendar, { first: true });
    } catch (err) {
      // Unpositioned, the calendar still works in normal flow below the input
      logPositionError(err);
    }

    // Open at the top, with the month and year showing, even if the focused day is further down.
    // Arrow keys scroll later days into view as usual.
    if (this._isOpen) {
      calendar.scrollTop = 0;
      this._activeCell?.focus({ preventScroll: true });
    }
  }

  /**
   * Below the field, 8px away, or above if it fits better, sliding sideways to stay on screen.
   * When neither side has room, it opens on the roomier side and its rows shrink to fit (--_room in
   * the styles). Off screen, focusing a day would scroll the page and hide the field.
   * Row size is set only on the first placement after opening, so the rows don't change size while
   * the page scrolls. The max height follows every update.
   */
  private async _position(anchor: HTMLElement, calendar: HTMLElement, { first = false } = {}) {
    const { x, y, strategy } = await computePosition(anchor, calendar, {
      placement: 'bottom',
      middleware: [
        offset(8),
        flip({ fallbackStrategy: 'bestFit' }),
        shift({ padding: 8 }),
        size({
          padding: 8,
          apply({ availableHeight, elements }) {
            const room = `${Math.max(0, availableHeight)}px`;
            elements.floating.style.maxHeight = room;
            if (first) elements.floating.style.setProperty('--_room', room);
          },
        }),
      ],
    });
    Object.assign(calendar.style, { position: strategy, left: `${x}px`, top: `${y}px` });
  }

  private _close({ returnFocus = false } = {}) {
    this._stopPositioning?.();
    this._stopPositioning = null;
    document.removeEventListener('pointerdown', this._onDocumentPointerDown);
    this._isOpen = false;
    if (returnFocus) (this._opener === 'input' ? this._input : this._button)?.focus();
  }

  private _onDocumentPointerDown = (e: Event) => {
    // e.target is retargeted to the host; composedPath sees the real element
    if (!e.composedPath().includes(this)) this._close();
  };

  /**
   * Closes when focus leaves the component. Moves inside the shadow root arrive with
   * relatedTarget retargeted to the host. A null relatedTarget (switching windows) keeps it open.
   */
  private _onFocusOut = (e: FocusEvent) => {
    if (!this._isOpen) return;
    const next = e.relatedTarget as Node | null;
    if (!next || next === this || this.contains(next) || this.shadowRoot?.contains(next)) return;
    this._close();
  };

  private _showDate(date: CalendarDate) {
    this._viewYear = date.year;
    this._viewMonth = date.month;
    this._focusDay = date.day;
  }

  private _setView(year: number, month: number) {
    this._viewYear = year;
    this._viewMonth = month;
    this._focusDay = Math.min(this._focusDay, daysInMonth(year, month));
  }

  private async _moveFocus(date: CalendarDate) {
    this._showDate(date);
    await this.updateComplete;
    this._activeCell?.focus();
  }

  /** Rule 2: the only place the value changes, so `change` fires once per real change. */
  private _commit(value: string) {
    if (value === this.selectedDate) return;
    this.selectedDate = value;
    // Before the event, so a `change` handler that reads or submits the form gets the new date
    this._syncForm();
    this.dispatchEvent(
      new CustomEvent('change', { detail: { value }, bubbles: true, composed: true }),
    );
  }

  /** The calendar follows the typing. Nothing commits until blur or Enter. */
  private _onInput(e: Event) {
    this._text = (e.target as HTMLInputElement).value;
    const parsed = parseDate(this._text);
    if (parsed) this._showDate(parsed);
  }

  private _onInputBlur(e: FocusEvent) {
    this._commitText((e.target as HTMLInputElement).value);
  }

  private _commitText(text: string) {
    const raw = text.trim();
    this._text = raw;

    if (raw === '') {
      this._shownProblem = this.required ? { ok: false, problem: 'required' } : null;
      this._commit('');
      return;
    }

    const result = validateDate(raw);
    if (!result.ok) {
      this._shownProblem = result;
      return;
    }

    const value = formatDate(result.date);
    this._text = value;
    this._shownProblem = null;
    this._showDate(result.date);
    this._commit(value);
  }

  private _selectDay(day: number) {
    const value = formatDate({ year: this._viewYear, month: this._viewMonth, day });
    this._text = value;
    this._shownProblem = null;
    this._commit(value);
    this._close({ returnFocus: true });
  }

  private _onMonthChange(e: Event) {
    const month = Number((e.target as HTMLSelectElement).value);
    if (Number.isInteger(month) && month >= 1 && month <= 12) this._setView(this._viewYear, month);
  }

  private _onYearChange(e: Event) {
    const year = Number((e.target as HTMLSelectElement).value);
    if (Number.isInteger(year)) this._setView(year, this._viewMonth);
  }

  /** Like a native Enter: clicks the form's first submit button, and does nothing if that's disabled. */
  private _submitForm() {
    const form = this._internals?.form;
    if (!form) return;

    // Not form.elements, which leaves out <input type="image">. The root, because form="id" buttons sit outside
    const root = form.getRootNode() as ParentNode;
    const submitButton = Array.from(root.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input'))
      .find((el) => el.form === form && (el.type === 'submit' || el.type === 'image'));

    if (!submitButton) {
      form.requestSubmit();
    } else if (!submitButton.matches(':disabled')) {
      submitButton.click();
    }
  }

  private _onTriggerKeydown(e: KeyboardEvent) {
    const input = this._input;
    if (e.key === 'Enter' && input && e.target === input) {
      // An input inside a shadow root doesn't submit the outer form on Enter, so do it by hand
      this._commitText(input.value);
      this._syncForm();
      this._submitForm();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (this._isOpen) {
        this._activeCell?.focus();
      } else {
        void this._open(e.target === input ? 'input' : 'button');
      }
    } else if (e.key === 'Escape' && this._isOpen) {
      e.preventDefault();
      this._close();
    }
  }

  private _onCalendarKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      this._close({ returnFocus: true });
    }
  }

  private _onGridKeydown(e: KeyboardEvent) {
    const from: CalendarDate = { year: this._viewYear, month: this._viewMonth, day: this._focusDay };
    let to: CalendarDate;
    // Right to left, the week runs right to left too, so Left is the next day
    const forward = getComputedStyle(this).direction === 'rtl' ? -1 : 1;

    switch (e.key) {
      case 'ArrowLeft': to = addDays(from, -forward); break;
      case 'ArrowRight': to = addDays(from, forward); break;
      case 'ArrowUp': to = addDays(from, -7); break;
      case 'ArrowDown': to = addDays(from, 7); break;
      case 'Home': to = addDays(from, -dayOfWeek(from)); break;
      case 'End': to = addDays(from, 6 - dayOfWeek(from)); break;
      case 'PageUp': to = addMonths(from, e.shiftKey ? -12 : -1); break;
      case 'PageDown': to = addMonths(from, e.shiftKey ? 12 : 1); break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        this._selectDay(from.day);
        return;
      default:
        return; // Escape bubbles up to _onCalendarKeydown
    }

    e.preventDefault();
    if (isInRange(to)) void this._moveFocus(to);
  }

  /** Stretches past ±YEAR_SPAN to include a typed year outside it. */
  private _renderYearOptions() {
    const thisYear = today().year;
    const years = yearRange(
      Math.min(thisYear - YEAR_SPAN, this._viewYear),
      Math.max(thisYear + YEAR_SPAN, this._viewYear),
    );
    return years.map(
      (year) => html`<option value=${year} .selected=${year === this._viewYear}>${year}</option>`,
    );
  }

  private _renderDay(day: number, selected: CalendarDate | null, now: CalendarDate) {
    const date = { year: this._viewYear, month: this._viewMonth, day };
    const isSelected = isSameDate(date, selected);
    const isToday = isSameDate(date, now);
    return html`
      <td
        class="day"
        part=${['day', isSelected && 'selected', isToday && 'today'].filter(Boolean).join(' ')}
        tabindex=${day === this._focusDay ? 0 : -1}
        aria-selected=${isSelected ? 'true' : nothing}
        aria-current=${isToday ? 'date' : nothing}
        @click=${() => this._selectDay(day)}
      >${day}</td>
    `;
  }

  private _renderCalendar() {
    const strings = this._strings;
    const locale = this._locale;
    const months = monthNames(locale);
    const shortDays = weekdayNames(locale, 'short');
    const longDays = weekdayNames(locale, 'long');
    const cells = buildMonthGrid(this._viewYear, this._viewMonth);
    const weeks: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

    // Rule 4: highlight the field's text, not selectedDate
    const selected = parseDate(this._text);
    const now = today();

    return html`
      <div
        id="calendar"
        class="date-picker"
        part="calendar"
        popover="manual"
        role="dialog"
        aria-label=${strings.dialog}
        @keydown=${this._onCalendarKeydown}
      >
        <div class="month-year__picker" part="header">
          <select id="month" part="month" lang=${locale} aria-label=${strings.month} @change=${this._onMonthChange}>
            ${months.map(
              (name, i) => html`<option value=${i + 1} .selected=${i + 1 === this._viewMonth}>${name}</option>`,
            )}
          </select>
          <select id="year" part="year" aria-label=${strings.year} @change=${this._onYearChange}>
            ${guard([this._viewYear], () => this._renderYearOptions())}
          </select>
        </div>
        <div id="calendar-heading" class="sr-only" lang=${locale} aria-live="polite">
          ${months[this._viewMonth - 1]} ${this._viewYear}
        </div>
        <table part="grid" role="grid" aria-labelledby="calendar-heading" @keydown=${this._onGridKeydown}>
          <thead lang=${locale}>
            <tr>
              ${shortDays.map((name, i) => html`<th part="weekday" scope="col" abbr=${longDays[i]}>${name}</th>`)}
            </tr>
          </thead>
          <tbody>
            ${weeks.map((week) => html`
              <tr>
                ${week.map((day) => (day === null ? html`<td part="empty"></td>` : this._renderDay(day, selected, now)))}
              </tr>
            `)}
          </tbody>
        </table>
      </div>
    `;
  }

  render() {
    const strings = this._strings;
    const selected = parseDate(this.selectedDate);
    const buttonLabel = selected
      ? strings.changeDate(formatLongDate(selected, this._locale))
      : strings.chooseDate;
    const disabled = this._isDisabled;

    return html`
      <label class="label" part="label" for="input">${this.label}</label>
      <div class="input-container">
        <input
          id="input"
          part="input"
          type="text"
          role="combobox"
          placeholder=${strings.placeholder}
          autocomplete=${this.autocomplete || nothing}
          ?disabled=${disabled}
          ?required=${this.required}
          aria-haspopup="dialog"
          aria-expanded=${this._isOpen ? 'true' : 'false'}
          aria-controls="calendar"
          .value=${live(this._text)}
          aria-invalid=${this._shownProblem ? 'true' : 'false'}
          aria-describedby="hint error"
          @input=${this._onInput}
          @blur=${this._onInputBlur}
          @keydown=${this._onTriggerKeydown}
        />
        <button
          class="toggle"
          part="button"
          type="button"
          ?disabled=${disabled}
          aria-label=${buttonLabel}
          aria-haspopup="dialog"
          aria-expanded=${this._isOpen ? 'true' : 'false'}
          @click=${this._toggle}
          @keydown=${this._onTriggerKeydown}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19,3H17V1h-2v2H9V1H7v2H5C3.9,3,3,3.9,3,5v14c0,1.1,0.9,2,2,2h14c1.1,0,2-0.9,2-2V5C21,3.9,20.1,3,19,3z M5,8h14v2H5V8z M5,12h14v2H5V12z M5,16h9v2H5V16z"/>
          </svg>
        </button>
      </div>
      <p id="hint" class="hint" part="hint">${strings.hint}</p>
      <p id="error" class="error" part="error" role="alert">${this._shownProblem ? this._message(this._shownProblem) : ''}</p>
      ${this._isOpen ? this._renderCalendar() : nothing}
    `;
  }

  static styles = css`
    /*
     * Error colors: 6.5:1 on white, 9.1:1 on #242424 (WCAG 1.4.3 needs 4.5:1). light-dark() follows
     * the page's color-scheme, like Canvas does. Older browsers fall back to the OS theme.
     * text-align: start, so a centered parent doesn't center the label, hint and error.
     */
    :host {
      --_error: var(--consistent-date-picker-error-color, #b3261e);
      text-align: start;
      display: flex;
      flex-direction: column;
      width: 100%;
      max-width: 280px;
    }

    @supports (color: light-dark(#000, #fff)) {
      :host {
        --_error: var(--consistent-date-picker-error-color, light-dark(#b3261e, #f2b8b5));
      }
    }

    @supports not (color: light-dark(#000, #fff)) {
      @media (prefers-color-scheme: dark) {
        :host {
          --_error: var(--consistent-date-picker-error-color, #f2b8b5);
        }
      }
    }

    .label {
      margin-bottom: 4px;
    }

    .input-container {
      position: relative;
      display: flex;
      align-items: center;
    }

    /* Form controls don't inherit the page font. min-height keeps the button 24x24 (WCAG 2.5.8) */
    input {
      font: inherit;
      flex: 1;
      min-width: 0;
      min-height: 2rem;
      box-sizing: border-box;
      padding-inline-end: 32px;
    }

    /*
     * Only while unfocused: on focus the browser's focus ring replaces it, or the two would look
     * the same (WCAG 2.4.7). Not a box-shadow, which WebKit drops on text inputs.
     */
    input[aria-invalid='true']:not(:focus-visible) {
      outline: 2px solid var(--_error);
    }

    .toggle {
      background: transparent;
      border: none;
      padding: 4px;
      position: absolute;
      inset-block: 0;
      inset-inline-end: 0;
      width: 32px;
      color: inherit;
      cursor: pointer;
    }

    .toggle:disabled {
      cursor: default;
      opacity: 0.5;
    }

    /* Absolute positioning ignores the button's padding, so inset by it */
    svg {
      position: absolute;
      inset: 4px;
      width: calc(100% - 8px);
      height: calc(100% - 8px);
      pointer-events: none;
      fill: currentColor;
    }

    .hint {
      margin: 4px 0 0;
    }

    .error {
      margin: 4px 0 0;
      color: var(--_error);
    }

    .error:empty {
      display: none;
    }

    /*
     * rem, min() and max-height keep it usable at large text and 400% zoom (WCAG 1.4.4, 1.4.10).
     * inset and margin undo the popover's centering so Floating UI's position applies.
     */
    .date-picker {
      inset: auto;
      margin: 0;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      font-size: var(--consistent-date-picker-font-size, 1rem);
      width: min(400px, calc(100vw - 16px));
      max-height: calc(100vh - 16px);
      /* Floating UI sets max-height to the room beside the field. This floor keeps it usable when
         there's almost none (high zoom); then the page scrolls instead. */
      min-height: min(10rem, calc(100vh - 16px));
      overflow-y: auto;
      padding: 8px;
      border: 1px solid var(--consistent-date-picker-border-color, currentColor);
      border-radius: var(--consistent-date-picker-radius, 0);
      background: var(--consistent-date-picker-background, Canvas);
      color: var(--consistent-date-picker-text-color, CanvasText);
    }

    .month-year__picker {
      display: flex;
      justify-content: space-between;
    }

    select {
      font: inherit;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }

    th,
    td {
      border: 1px solid var(--consistent-date-picker-border-color, currentColor);
      padding: clamp(2px, 1vw, 10px);
      text-align: start;
      vertical-align: top;
    }

    th {
      font-weight: normal;
    }

    /*
     * Rows also shrink to fit the room beside the field (--_room, set when positioned), so the calendar
     * doesn't scroll inside. 7rem covers the padding, month/year row and weekday row (78-101px measured);
     * 6 is the most weeks a month needs, so the height stays put when paging months.
     */
    tbody td {
      height: clamp(2.75rem, min(12vw, calc((var(--_room, 100vh) - 7rem) / 6)), 100px);
      box-sizing: border-box;
    }

    .day {
      cursor: pointer;
    }

    /*
     * Two tones so one always contrasts with the cell, selected or not. Deliberately not
     * themeable: a themed ring can match the cell and vanish.
     */
    .day:focus-visible {
      outline: 2px solid CanvasText;
      outline-offset: -2px;
      box-shadow: inset 0 0 0 4px Canvas;
    }

    .day[aria-selected='true'] {
      background: var(--consistent-date-picker-accent, Highlight);
      color: var(--consistent-date-picker-accent-text, HighlightText);
    }

    .day[aria-current='date'] {
      font-weight: bold;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
      border: 0;
    }
  `;
}

/** The events the picker fires, so `addEventListener('change', ...)` knows `event.detail`. */
export interface DatePickerEventMap extends HTMLElementEventMap {
  change: DatePickerChangeEvent;
}

export interface DatePicker {
  addEventListener<K extends keyof DatePickerEventMap>(type: K, listener: (this: DatePicker, event: DatePickerEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof DatePickerEventMap>(type: K, listener: (this: DatePicker, event: DatePickerEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}
