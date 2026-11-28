import * as React from 'react';

/** The picker props the fallback field copies. */
export interface FallbackProps {
  name?: string;
  label?: string;
  selectedDate?: string;
  required?: boolean;
  disabled?: boolean;
}

/**
 * The plain field the React wrapper puts inside the tag, so a server-rendered form works before the
 * script runs, or without JavaScript. Once the picker runs it adopts the field (docs/date-picker.md).
 * Null without a `name`: there's nothing for the form to send.
 */
export function fallbackField({ name, label = 'Date', selectedDate, required, disabled }: FallbackProps): React.ReactElement | null {
  if (!name) return null;
  return React.createElement(
    'label',
    null,
    `${label} (MM/DD/YYYY) `,
    React.createElement('input', {
      name,
      defaultValue: selectedDate ?? '',
      required,
      disabled,
      // The picker disables this input as soon as it runs, which can be before React hydrates
      suppressHydrationWarning: true,
    }),
  );
}
