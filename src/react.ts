import * as React from 'react';
import { createComponent, type EventName } from '@lit/react';

import { DatePicker as DatePickerElement, type DatePickerChangeEvent } from './date-picker.js';
import { TAG_NAME } from './define.js';
import { fallbackField } from './react-fallback.js';

const Element = createComponent({
  react: React,
  tagName: TAG_NAME,
  elementClass: DatePickerElement,
  events: {
    onDateChange: 'change' as EventName<DatePickerChangeEvent>,
  },
  displayName: 'DatePicker',
});

export type DatePickerProps = React.ComponentPropsWithoutRef<typeof Element>;

/**
 * `<consistent-date-picker>` as a React component, for React 18 and up. Importing this registers
 * the tag. Props are set as properties, and `onDateChange` gets the real event, with
 * `event.detail.value`. With a `name`, it also renders a plain fallback input inside the tag, so a
 * server-rendered form works without JavaScript; pass your own children to replace it.
 * React 19 apps can use the bare tag instead; see docs/usage.md.
 */
export const DatePicker = React.forwardRef<DatePickerElement, DatePickerProps>(function DatePicker(props, ref) {
  return React.createElement(Element, { ...props, ref }, props.children ?? fallbackField(props));
});
