/** All UI text, so a page can translate or reword it. Month and weekday names come from `Intl`. */
export interface DatePickerStrings {
  /** Visible format hint under the field. */
  hint: string;
  /** Placeholder in the empty field. */
  placeholder: string;
  /** Calendar button name when the field is empty. */
  chooseDate: string;
  /** Calendar button name when a date is set, e.g. "Change date, November 3, 2026". */
  changeDate: (longDate: string) => string;
  /** Accessible name of the calendar dialog. */
  dialog: string;
  month: string;
  year: string;
  errors: {
    format: string;
    twoDigitYear: string;
    year: string;
    month: string;
    /** e.g. "February 2023 has 28 days." */
    day: (monthName: string, year: number, days: number) => string;
    required: string;
  };
}

/** What a page passes in: any subset, including a subset of `errors`. */
export type DatePickerStringOverrides = Partial<Omit<DatePickerStrings, 'errors'>> & {
  errors?: Partial<DatePickerStrings['errors']>;
};

export const DEFAULT_STRINGS: DatePickerStrings = {
  hint: 'Format: MM/DD/YYYY',
  placeholder: 'MM/DD/YYYY',
  chooseDate: 'Choose date',
  changeDate: (longDate) => `Change date, ${longDate}`,
  dialog: 'Choose date',
  month: 'Month',
  year: 'Year',
  errors: {
    format: 'Enter the date as MM/DD/YYYY, like 04/03/2023.',
    twoDigitYear: 'Use a four-digit year, like 2023.',
    year: 'The year must be from 1 to 9999.',
    month: 'The month must be from 1 to 12.',
    day: (monthName, year, days) => `${monthName} ${year} has ${days} days.`,
    required: 'Enter a date.',
  },
};

/** `errors` merges one level deep, so one message can change alone. */
export function resolveStrings(overrides?: DatePickerStringOverrides | null): DatePickerStrings {
  return {
    ...DEFAULT_STRINGS,
    ...overrides,
    errors: { ...DEFAULT_STRINGS.errors, ...overrides?.errors },
  };
}
