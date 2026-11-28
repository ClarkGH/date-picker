import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';

import { fallbackField } from './react-fallback.js';

type Props = Record<string, unknown> & { children: [string, ReactElement<Record<string, unknown>>] };

const field = (props: Parameters<typeof fallbackField>[0]) => {
  const label = fallbackField(props) as ReactElement<Props> | null;
  if (!label) return null;
  const [text, input] = label.props.children;
  return { tag: label.type, text, input: input.props, inputTag: input.type };
};

describe('fallbackField', () => {
  it('renders nothing without a name, since the form would have nothing to send', () => {
    expect(fallbackField({ label: 'Start date' })).toBeNull();
    expect(fallbackField({ name: '' })).toBeNull();
  });

  it('a labeled text input with the same name, and the format in the label', () => {
    const f = field({ name: 'start', label: 'Start date' })!;
    expect(f.tag).toBe('label');
    expect(f.text).toBe('Start date (MM/DD/YYYY) ');
    expect(f.inputTag).toBe('input');
    expect(f.input.name).toBe('start');
    // No type="date": that would send 2023-04-03, a different format from the picker's
    expect(f.input.type).toBeUndefined();
  });

  it("uses the picker's default label when there's none", () => {
    expect(field({ name: 'start' })!.text).toBe('Date (MM/DD/YYYY) ');
  });

  it('starts with the selected date, as a default value so typing still works', () => {
    expect(field({ name: 'start', selectedDate: '04/03/2023' })!.input.defaultValue).toBe('04/03/2023');
    expect(field({ name: 'start' })!.input.defaultValue).toBe('');
    expect(field({ name: 'start' })!.input.value).toBeUndefined();
  });

  it('copies required and disabled, so the form behaves the same without JavaScript', () => {
    const f = field({ name: 'start', required: true, disabled: true })!;
    expect(f.input.required).toBe(true);
    expect(f.input.disabled).toBe(true);
  });

  it("doesn't warn on hydration when the picker has already disabled it", () => {
    expect(field({ name: 'start' })!.input.suppressHydrationWarning).toBe(true);
  });
});
