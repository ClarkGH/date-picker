import * as React from 'react';
import { type EventName } from '@lit/react';
import { DatePicker as DatePickerElement, type DatePickerChangeEvent } from './date-picker.js';
declare const Element: import("@lit/react").ReactWebComponent<DatePickerElement, {
    onDateChange: EventName<DatePickerChangeEvent>;
}>;
export type DatePickerProps = React.ComponentPropsWithoutRef<typeof Element>;
/**
 * `<consistent-date-picker>` as a React component, for React 18 and up. Importing this registers
 * the tag. Props are set as properties, and `onDateChange` gets the real event, with
 * `event.detail.value`. With a `name`, it also renders a plain fallback input inside the tag, so a
 * server-rendered form works without JavaScript; pass your own children to replace it.
 * React 19 apps can use the bare tag instead; see docs/usage.md.
 */
export declare const DatePicker: React.ForwardRefExoticComponent<Omit<Omit<React.HTMLAttributes<DatePickerElement>, "required" | "selectedDate" | "label" | "name" | "disabled" | "locale" | "strings" | "autocomplete" | "renderRoot" | "isUpdatePending" | "hasUpdated" | "addController" | "removeController" | "connectedCallback" | "disconnectedCallback" | "attributeChangedCallback" | "requestUpdate" | "updateComplete" | "isFieldValid" | "form" | "validity" | "validationMessage" | "willValidate" | "checkValidity" | "reportValidity" | "formResetCallback" | "formDisabledCallback" | "formStateRestoreCallback" | "render" | "renderOptions" | "onDateChange"> & {
    onDateChange?: ((e: DatePickerChangeEvent) => void) | undefined;
} & Partial<Omit<DatePickerElement, keyof HTMLElement>> & React.RefAttributes<DatePickerElement>, "ref"> & React.RefAttributes<DatePickerElement>>;
export {};
