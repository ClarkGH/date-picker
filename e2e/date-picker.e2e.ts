import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Frozen "today", the same as the Vitest specs. */
async function freezeToday(page: Page) {
  await page.clock.setFixedTime(new Date(2026, 10, 24, 12));
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  // Print the details when it fails, not just a count
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
}

const picker = (page: Page, id = 'plain') => page.locator(`#${id}`);

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`axe, ${colorScheme} mode`, () => {
    test.use({ colorScheme });

    test('demo page, calendar closed', async ({ page }) => {
      await page.goto('/');
      await axe(page);
    });

    test('demo page, calendar open on a selected date', async ({ page }) => {
      await freezeToday(page);
      await page.goto('/');
      const input = page.locator('consistent-date-picker input');
      await input.fill('11/03/2026');
      await input.press('ArrowDown');
      await expect(page.locator('consistent-date-picker [role="grid"]')).toBeVisible();
      await axe(page);
    });

    test('demo page, error showing', async ({ page }) => {
      await page.goto('/');
      const input = page.locator('consistent-date-picker input');
      await input.fill('02/30/2024');
      await input.blur();
      await expect(page.locator('consistent-date-picker .error')).toHaveText('February 2024 has 29 days.');
      await axe(page);
    });

    test('the focus ring stands out on the selected day', async ({ page }) => {
      await freezeToday(page);
      await page.goto('/');
      const input = page.locator('consistent-date-picker input');
      await input.fill('11/03/2026');
      await input.press('ArrowDown');
      const cell = page.locator('consistent-date-picker td[aria-selected="true"]');
      await expect(cell).toBeFocused();

      const style = await cell.evaluate((el) => {
        const s = getComputedStyle(el);
        return { outline: s.outlineColor, outlineStyle: s.outlineStyle, background: s.backgroundColor, shadow: s.boxShadow };
      });
      expect(style.outlineStyle).toBe('solid');
      expect(style.outline).not.toBe(style.background);
      expect(style.shadow).not.toBe('none');
    });
  });
}

test.describe('styling', () => {
  /** Opens a picker and reads the calendar's and the selected day's computed styles. */
  async function openAndRead(root: ReturnType<typeof picker>) {
    await root.locator('input').press('ArrowDown');
    const cell = root.locator('td[aria-selected="true"]');
    await expect(cell).toBeFocused();
    const calendar = await root.locator('.date-picker').evaluate((el) => {
      const s = getComputedStyle(el);
      return { fontSize: s.fontSize, background: s.backgroundColor, color: s.color, border: s.borderTopColor, radius: s.borderTopLeftRadius };
    });
    const day = await cell.evaluate((el) => {
      const s = getComputedStyle(el);
      return { background: s.backgroundColor, color: s.color, border: s.borderTopColor };
    });
    return { calendar, day };
  }

  /** What a system color like `Highlight` resolves to on this page. */
  const systemColor = (page: Page, keyword: string) =>
    page.evaluate((k) => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.color = k;
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    }, keyword);

  test('with no custom properties set, it looks the same as before', async ({ page }) => {
    await page.goto('/');
    await page.locator('consistent-date-picker input').fill('11/03/2026');
    const { calendar, day } = await openAndRead(page.locator('consistent-date-picker'));

    expect(calendar.fontSize).toBe('16px');
    expect(calendar.background).toBe(await systemColor(page, 'Canvas'));
    expect(calendar.color).toBe(await systemColor(page, 'CanvasText'));
    expect(calendar.border).toBe(calendar.color); // currentColor
    expect(calendar.radius).toBe('0px');
    expect(day.background).toBe(await systemColor(page, 'Highlight'));
    expect(day.color).toBe(await systemColor(page, 'HighlightText'));
  });

  test('the calendar follows the root font size (rem, not px)', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => (document.documentElement.style.fontSize = '24px'));
    await page.locator('consistent-date-picker input').press('ArrowDown');
    await expect(page.locator('consistent-date-picker .date-picker')).toHaveCSS('font-size', '24px');
  });

  test('the text field uses the font set on the element', async ({ page }) => {
    await page.goto('/');
    const host = page.locator('consistent-date-picker');
    await host.evaluate((el: HTMLElement) => {
      el.style.fontFamily = 'monospace';
      el.style.fontSize = '22px';
    });
    const input = host.locator('input');
    await expect(input).toHaveCSS('font-size', '22px');
    await expect(input).toHaveCSS('font-family', 'monospace');
  });

  test('every custom property reaches the calendar', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    const { calendar, day } = await openAndRead(picker(page, 'themed'));

    expect(calendar).toEqual({
      fontSize: '20px',
      background: 'rgb(255, 250, 240)',
      color: 'rgb(20, 20, 20)',
      border: 'rgb(120, 120, 120)',
      radius: '12px',
    });
    expect(day).toEqual({ background: 'rgb(98, 0, 238)', color: 'rgb(255, 255, 255)', border: 'rgb(120, 120, 120)' });
    await expect(picker(page, 'themed').locator('select#month')).toHaveCSS('font-size', '20px');
    await expect(picker(page, 'themed').locator('select#year')).toHaveCSS('font-size', '20px');
  });

  test('::part() rules from the page reach each part', async ({ page }) => {
    await freezeToday(page);
    await page.goto('/e2e/fixture.html');
    const root = picker(page, 'parts');
    await expect(root.locator('input')).toHaveCSS('border-top-width', '3px');
    await root.locator('input').press('ArrowDown');
    await expect(root.locator('td[aria-selected="true"]')).toBeFocused();

    await expect(root.locator('.date-picker')).toHaveCSS('box-shadow', 'rgb(0, 0, 0) 0px 4px 12px 0px');
    await expect(root.locator('th').first()).toHaveCSS('text-transform', 'uppercase');
    await expect(root.locator('td[aria-selected="true"]')).toHaveCSS('border-top-left-radius', '50%');
    await expect(root.locator('td[aria-current="date"]')).toHaveCSS('text-decoration-line', 'underline');
    await expect(root.locator('td[part="empty"]').first()).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    // A day that's neither selected nor today gets none of those
    await expect(root.locator('td[part="day"]').first()).toHaveCSS('border-top-left-radius', '0px');
  });

  test('a centered parent does not center the label, hint or error', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    const root = picker(page, 'centered');
    const host = (await root.boundingBox())!;
    for (const part of ['label', 'hint']) {
      await expect(root.locator(`[part="${part}"]`)).toHaveCSS('text-align', 'start');
    }
    // The label's text starts at the host's left edge, not in the middle
    const textLeft = await root.locator('[part="label"]').evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().left;
    });
    expect(Math.abs(textLeft - host.x)).toBeLessThan(2);
  });

  test('the focus ring ignores the theme', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    await picker(page, 'themed').locator('input').press('ArrowDown');
    const cell = picker(page, 'themed').locator('td[aria-selected="true"]');
    await expect(cell).toBeFocused();
    expect(await cell.evaluate((el) => getComputedStyle(el).outlineColor)).toBe(await systemColor(page, 'CanvasText'));
  });
});

test.describe('layout', () => {
  test('fits a 320px viewport (400% zoom) without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    await page.locator('consistent-date-picker input').press('ArrowDown');
    await expect(page.locator('consistent-date-picker [role="grid"]')).toBeVisible();

    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);

    const box = await page.locator('consistent-date-picker .date-picker').boundingBox();
    // 8px from each edge (shift padding)
    expect(box!.x).toBeGreaterThanOrEqual(7);
    expect(box!.x + box!.width).toBeLessThanOrEqual(313);
  });

  test('the calendar escapes an overflow: hidden parent and stacks above a z-index: 100 sibling', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    const input = picker(page, 'clipped').locator('input');
    await input.scrollIntoViewIfNeeded();
    await input.press('ArrowDown');
    await expect(picker(page, 'clipped').locator('td[tabindex="0"]')).toBeFocused();

    const calendar = (await picker(page, 'clipped').locator('.date-picker').boundingBox())!;
    const clipper = (await page.locator('#clipper').boundingBox())!;
    // A point in the calendar, below the clipping parent and over the cover
    const x = calendar.x + calendar.width / 2;
    const y = Math.min(clipper.y + clipper.height + 40, calendar.y + calendar.height - 10);
    expect(y).toBeGreaterThan(clipper.y + clipper.height);
    const hit = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.id, [x, y]);
    expect(hit).toBe('clipped'); // the host, since shadow DOM retargets
  });

  test('the calendar button is at least 24x24 (WCAG 2.5.8)', async ({ page }) => {
    await page.goto('/');
    const box = await page.locator('consistent-date-picker .toggle').boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(24);
    expect(box!.height).toBeGreaterThanOrEqual(24);
  });

  test('the field is centered on the demo page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const box = await page.locator('consistent-date-picker input').boundingBox();
    const fieldCenter = box!.x + box!.width / 2;
    expect(Math.abs(fieldCenter - 640)).toBeLessThan(2);
  });

  test('opening positions the calendar before focusing it (no jump toward the page top)', async ({ page }) => {
    // Focusing before the calendar is positioned scrolled the page up to a temporary spot.
    // Scrolling down to the focused day is fine (the calendar is taller than the viewport)
    await page.goto('/e2e/fixture.html');
    const input = picker(page, 'far').locator('input');
    await input.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);

    await input.press('ArrowDown');
    const cell = picker(page, 'far').locator('td[tabindex="0"]');
    await expect(cell).toBeFocused();

    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(before);
    const field = (await picker(page, 'far').locator('.input-container').boundingBox())!;
    const calendar = (await picker(page, 'far').locator('.date-picker').boundingBox())!;
    // Directly below or above the field, 8px offset
    const gap = calendar.y >= field.y ? calendar.y - (field.y + field.height) : field.y - (calendar.y + calendar.height);
    expect(Math.abs(gap - 8)).toBeLessThan(2);
    await expect(cell).toBeInViewport();
  });

  // A tall calendar (100px rows on a wide screen) fit neither below nor above the field on a 720px-high
  // screen, so it opened off screen, and focusing a day scrolled the page and hid the field (1.0.0).
  // 1.0.1 shrank it to fit by scrolling inside, so focusing a day in the last row hid the month and year.
  for (const [width, height, at, date] of [
    [1280, 720, 0.6, ''],
    [1280, 720, 0.3, ''],
    [1024, 600, 0.5, ''], // too little room even at the smallest rows: it scrolls inside
    [1280, 400, 0.5, ''], // far too little: it scrolls inside a lot, and today's row starts hidden
    [390, 640, 0.8, ''],
    [1280, 720, 0.6, '08/31/2026'], // six weeks, focus in the last row
  ] as const) {
    test(`opens beside the field without scrolling the page (${width}x${height}, field at ${at * 100}%${date && `, ${date}`})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/e2e/fixture.html');
      const el = picker(page, 'far');
      if (date) await page.evaluate((d) => ((document.getElementById('far') as any).selectedDate = d), date);
      await el.locator('input').scrollIntoViewIfNeeded();
      await page.evaluate(
        ([id, frac]) => {
          const top = document.getElementById(id)!.getBoundingClientRect().top;
          window.scrollBy(0, top - window.innerHeight * frac);
        },
        ['far', at] as const,
      );
      const before = await page.evaluate(() => window.scrollY);

      await el.locator('input').press('ArrowDown');
      await expect(el.locator('td[tabindex="0"]')).toBeFocused();

      expect(await page.evaluate(() => window.scrollY)).toBe(before);
      const field = (await el.locator('.input-container').boundingBox())!;
      const calendar = (await el.locator('.date-picker').boundingBox())!;
      // On screen, with the 8px margin, and not covering the field
      expect(calendar.y).toBeGreaterThanOrEqual(7);
      expect(calendar.y + calendar.height).toBeLessThanOrEqual(height - 7);
      expect(calendar.x).toBeGreaterThanOrEqual(7);
      expect(calendar.x + calendar.width).toBeLessThanOrEqual(width - 7);
      const covers = calendar.y < field.y + field.height && calendar.y + calendar.height > field.y;
      expect(covers).toBe(false);
      // It opens at its top, with the month dropdown showing
      await expect(el.locator('select').first()).toBeInViewport();
      expect(await el.locator('.date-picker').evaluate((c) => c.scrollTop)).toBe(0);
      const inner = await el.locator('.date-picker').evaluate((c) => c.scrollHeight - c.clientHeight);
      if (height > 600) {
        // Rows shrank, so nothing scrolls inside and the focused day shows too
        expect(inner).toBeLessThanOrEqual(1);
        await expect(el.locator('td[tabindex="0"]')).toBeInViewport();
      } else {
        // Too little room: the focused day can start below, and the first arrow key brings it into view
        expect(inner).toBeGreaterThan(1);
        await page.keyboard.press('ArrowLeft');
        await expect(el.locator('td[tabindex="0"]')).toBeInViewport();
      }
    });
  }

  // 1.0.2 resized the rows on every scroll (53px to 100px over 300px), because each update reset --_room
  test('rows keep their size while the page scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/e2e/fixture.html');
    const el = picker(page, 'far');
    await el.locator('input').scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const top = document.getElementById('far')!.getBoundingClientRect().top;
      window.scrollBy(0, top - window.innerHeight * 0.6);
    });
    await el.locator('input').press('ArrowDown');
    await expect(el.locator('td[tabindex="0"]')).toBeFocused();
    const rowHeight = async () => (await el.locator('td[tabindex="0"]').boundingBox())!.height;
    const before = await rowHeight();
    const maxHeight = () => el.locator('.date-picker').evaluate((c) => (c as HTMLElement).style.maxHeight);
    const maxBefore = await maxHeight();

    await page.evaluate(() => window.scrollBy(0, 300));
    // The scroll reached the calendar's positioning once the max height follows it
    await expect.poll(maxHeight).not.toBe(maxBefore);

    // Within half a pixel: Firefox's subpixel layout shifts by a hair after scrolling
    expect(await rowHeight()).toBeCloseTo(before, 0);
  });

  // The calendar (400px) is wider than the field (280px). Against a window edge, 1.0.0 slid it flush to the edge.
  for (const side of ['left', 'right'] as const) {
    test(`keeps 8px from the window's ${side} edge`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/e2e/fixture.html');
      await page.evaluate((s) => {
        const host = document.getElementById('plain')!;
        host.style.position = 'fixed';
        host.style.top = '100px';
        host.style[s] = '0';
      }, side);
      const el = picker(page, 'plain');
      await el.locator('input').press('ArrowDown');
      await expect(el.locator('td[tabindex="0"]')).toBeFocused();

      const calendar = (await el.locator('.date-picker').boundingBox())!;
      if (side === 'left') expect(Math.abs(calendar.x - 8)).toBeLessThan(1);
      else expect(Math.abs(1280 - (calendar.x + calendar.width) - 8)).toBeLessThan(1);
    });
  }
});

test.describe('focus', () => {
  test('picker.focus() focuses the input (delegatesFocus)', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    await picker(page).evaluate((el) => (el as HTMLElement).focus());
    await expect(picker(page).locator('input')).toBeFocused();
  });

  test('clicking the label focuses the input', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    await picker(page).locator('label').click();
    await expect(picker(page).locator('input')).toBeFocused();
  });

  test('keyboard only: Tab in, open, move, pick', async ({ page }) => {
    await freezeToday(page);
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.locator('consistent-date-picker input')).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('PageDown');
    await page.keyboard.press('Enter');

    await expect(page.locator('consistent-date-picker input')).toHaveValue('12/25/2026');
    // Opened from the field, so focus goes back to the field
    await expect(page.locator('consistent-date-picker input')).toBeFocused();
  });

  test('an invalid field still shows a focus ring (WCAG 2.4.7)', async ({ page }) => {
    await page.goto('/');
    const input = page.locator('consistent-date-picker input');
    await input.fill('02/30/2024');
    await input.blur();
    const ring = () => input.evaluate((el) => {
      const s = getComputedStyle(el);
      return `${s.outlineStyle} ${s.outlineColor}`;
    });

    const blurred = await ring();
    expect(blurred).toMatch(/^solid /);

    await input.focus();
    const focusedRing = await ring();
    expect(focusedRing).not.toBe(blurred);
    expect(focusedRing).not.toMatch(/^none/);
  });
});

test.describe('forms', () => {
  test('Enter commits looser input and submits the form with the normalized value', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    await picker(page, 'required').locator('input').fill('01/02/2030');
    const input = picker(page).locator('input');
    await input.fill('4/3/2023');

    await input.press('Enter');

    await expect.poll(() => page.evaluate(() => (window as any).submitted)).toMatchObject({
      when: '04/03/2023',
      due: '01/02/2030',
      start: '07/04/1999',
    });
  });

  test('a change handler sees the new date and validity in the form', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    await page.evaluate(() => {
      const el = document.getElementById('required') as any;
      const form = document.getElementById('form') as HTMLFormElement;
      (window as any).seen = [];
      el.addEventListener('change', () => (window as any).seen.push([new FormData(form).get('due'), el.checkValidity()]));
    });
    const seen = () => page.evaluate(() => (window as any).seen);
    const input = picker(page, 'required').locator('input');

    await input.fill('02/02/2021');
    await input.blur();
    expect(await seen()).toEqual([['02/02/2021', true]]);

    await input.press('ArrowDown');
    await picker(page, 'required').getByRole('gridcell', { name: '15', exact: true }).click();
    expect(await seen()).toEqual([['02/02/2021', true], ['02/15/2021', true]]);

    await input.fill('');
    await input.blur();
    expect(await seen()).toEqual([['02/02/2021', true], ['02/15/2021', true], ['', false]]);
  });

  const ENTER_CASES = [
    { name: 'sends the submit button', html: '<button name="action" value="save">Save</button>', sent: [{ d: '04/03/2023', action: 'save' }] },
    { name: 'uses the first of two submit buttons', html: '<button type="button">No</button><button name="action" value="a">A</button><button name="action" value="b">B</button>', sent: [{ d: '04/03/2023', action: 'a' }] },
    { name: 'finds a submit button outside the form', html: '</form><button form="f" name="action" value="out">Out</button>', sent: [{ d: '04/03/2023', action: 'out' }] },
    { name: 'finds an image button', html: '<input type="image" alt="Go">', sent: [{ d: '04/03/2023' }] },
    { name: 'does nothing when the submit button is disabled', html: '<button disabled>Save</button>', sent: [] },
    { name: "does nothing when the submit button's fieldset is disabled", html: '<fieldset disabled><button>Save</button></fieldset>', sent: [] },
    { name: 'submits without a submit button', html: '', sent: [{ d: '04/03/2023' }] },
  ];
  for (const { name, html, sent } of ENTER_CASES) {
    test(`Enter ${name}`, async ({ page }) => {
      await page.goto('/e2e/fixture.html');
      await page.evaluate((extra) => {
        document.body.innerHTML = `<form id="f"><consistent-date-picker id="plain" name="d"></consistent-date-picker>${extra}</form>`;
        (window as any).sent = [];
        document.getElementById('f')!.addEventListener('submit', (e) => {
          e.preventDefault();
          (window as any).sent.push(Object.fromEntries(new FormData(e.target as HTMLFormElement, (e as SubmitEvent).submitter)));
        });
      }, html);
      const input = picker(page).locator('input');
      await input.fill('4/3/2023');
      await input.press('Enter');
      await expect(input).toHaveValue('04/03/2023');

      const result = await page.evaluate(() => (window as any).sent);
      // An image button also sends the click's x and y
      expect(result.map(({ x, y, ...rest }: Record<string, string>) => rest)).toEqual(sent);
    });
  }

  test('an empty required field blocks submission', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    await page.locator('button[type="submit"]').click();

    expect(await page.evaluate(() => (document.getElementById('form') as HTMLFormElement).checkValidity())).toBe(false);
    expect(await page.evaluate(() => (window as any).submitted)).toBeNull();
  });

  test('typed-but-invalid text blocks submission', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    await picker(page, 'required').locator('input').fill('01/02/2030');
    await picker(page).locator('input').fill('02/30/2024');
    await page.locator('button[type="submit"]').click();

    expect(await page.evaluate(() => (window as any).submitted)).toBeNull();
  });

  test('invalid text submits nothing, not the last valid date', async ({ page }) => {
    // What novalidate, form.submit(), or reading FormData would send
    await page.goto('/e2e/fixture.html');
    const input = picker(page).locator('input');
    await input.fill('04/03/2023');
    await input.blur();
    await input.fill('02/30/2024');
    await input.blur();

    expect(await page.evaluate(() => new FormData(document.getElementById('form') as HTMLFormElement).get('when'))).toBe('');
  });

  test('a value set from outside submits as MM/DD/YYYY, and a non-date submits nothing', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    const formValue = (value: string) =>
      page.evaluate(async (v) => {
        const el = document.getElementById('plain') as any;
        el.selectedDate = v;
        await el.updateComplete;
        return new FormData(document.getElementById('form') as HTMLFormElement).get('when');
      }, value);

    expect(await formValue('4/3/2023')).toBe('04/03/2023');
    expect(await formValue('not a date')).toBe('');
  });

  test('form.reset() restores the default value', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    const input = picker(page, 'defaulted').locator('input');
    await input.fill('01/01/2020');
    await input.blur();

    await page.evaluate(() => (document.getElementById('form') as HTMLFormElement).reset());

    await expect(input).toHaveValue('07/04/1999');
  });

  test('a disabled fieldset disables the picker', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    await page.evaluate(() => { (document.getElementById('fieldset') as HTMLFieldSetElement).disabled = true; });

    await expect(picker(page, 'grouped').locator('input')).toBeDisabled();
    await expect(picker(page, 'grouped').locator('.toggle')).toBeDisabled();
  });
});

test.describe('page color scheme', () => {
  test.use({ colorScheme: 'dark' });

  test('on a light-only page, the error stays dark red even when the OS is dark', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      document.documentElement.style.colorScheme = 'light';
      document.documentElement.style.backgroundColor = 'white';
      document.documentElement.style.color = 'black';
    });
    const input = page.locator('consistent-date-picker input');
    await input.fill('02/30/2024');
    await input.blur();

    await expect(page.locator('consistent-date-picker .error')).toHaveCSS('color', 'rgb(179, 38, 30)');
    await axe(page);
  });

  test('on a dark page, the error is light', async ({ page }) => {
    await page.goto('/');
    const input = page.locator('consistent-date-picker input');
    await input.fill('02/30/2024');
    await input.blur();

    await expect(page.locator('consistent-date-picker .error')).toHaveCSS('color', 'rgb(242, 184, 181)');
  });
});

test.describe('right to left', () => {
  test('the button sits at the start of the text, on the left', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    const field = (await picker(page, 'rtl').locator('input').boundingBox())!;
    const button = (await picker(page, 'rtl').locator('.toggle').boundingBox())!;

    expect(Math.abs(button.x - field.x)).toBeLessThan(2);
  });

  test('Left moves to the next day, Right to the previous', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    const input = picker(page, 'rtl').locator('input');
    await input.scrollIntoViewIfNeeded();
    await input.press('ArrowDown');
    const active = picker(page, 'rtl').locator('td[tabindex="0"]');
    await expect(active).toBeFocused();
    await expect(active).toHaveText('10');

    await page.keyboard.press('ArrowLeft');
    await expect(active).toHaveText('11');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(active).toHaveText('9');
  });
});

test.describe('fallback input', () => {
  test('with JavaScript, the fallback is hidden and disabled, so the date is sent once', async ({ page }) => {
    await page.goto('/e2e/fixture.html');
    const fallback = page.locator('#fallback > label > input');
    await expect(fallback).toBeHidden();
    await expect(fallback).toBeDisabled();
    await expect(picker(page, 'fallback').locator('#input')).toHaveValue('04/03/2023');

    const sent = await page.evaluate(() =>
      new FormData(document.getElementById('form') as HTMLFormElement).getAll('fallback'));
    expect(sent).toEqual(['04/03/2023']);
  });

  test('a fallback something re-enables is disabled again on the next update', async ({ page }) => {
    // What the React wrapper does when `disabled` goes from true to false
    await page.goto('/e2e/fixture.html');
    const fallback = page.locator('#fallback > label > input');
    await page.evaluate(() => {
      const el = document.getElementById('fallback') as HTMLElement & { disabled: boolean };
      el.querySelector('input')!.disabled = false;
      el.disabled = true;
      el.disabled = false;
    });
    await expect(fallback).toBeDisabled();

    const sent = await page.evaluate(() =>
      new FormData(document.getElementById('form') as HTMLFormElement).getAll('fallback'));
    expect(sent).toEqual(['04/03/2023']);
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('the fallback shows, and the form submits it', async ({ page }) => {
      await page.goto('/e2e/fixture.html');
      const fallback = page.getByLabel('Fallback date (MM/DD/YYYY)');
      await expect(fallback).toBeVisible();
      await fallback.fill('12/25/2026');

      await page.locator('button[type="submit"]').click();

      await expect(page).toHaveURL(/[?&]fallback=12%2F25%2F2026/);
    });
  });
});
