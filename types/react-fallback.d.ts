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
export declare function fallbackField({ name, label, selectedDate, required, disabled }: FallbackProps): React.ReactElement | null;
