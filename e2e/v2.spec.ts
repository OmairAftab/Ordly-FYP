import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const routes = [
  'overview',
  'requirements',
  'work',
  'schedule',
  'acceptance',
  'changes',
  'recovery',
  'team',
  'reports',
  'decisions',
  'readiness',
  'settings',
  'account',
];
test('v2 preserves v1 data and both themes persist', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ordly:workspace:v1', 'original-sentinel'));
  await page.goto('/overview');
  await expect(
    page.getByRole('heading', { name: 'A little order. A clearer next step.' }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'artifacts/v2-overview-paper.png', fullPage: true });
  await page.getByRole('button', { name: 'Switch to rain theme' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'rain');
  expect(await page.evaluate(() => localStorage.getItem('ordly:workspace:v1'))).toBe(
    'original-sentinel',
  );
  await page.screenshot({ path: 'artifacts/v2-overview-rain.png', fullPage: true });
});
test('manual scope baseline and persistence', async ({ page }) => {
  await page.goto('/requirements');
  await page.getByRole('button', { name: 'Add requirement', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Title', { exact: true }).fill('Rainy-day request search');
  await d
    .getByLabel('Description', { exact: true })
    .fill('Members find a request by its identifier.');
  await d.getByRole('button', { name: 'Save draft', exact: true }).click();
  const card = page
    .locator('.v2-panel')
    .filter({ has: page.getByRole('heading', { name: /Rainy-day request search/ }) });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Authorize baseline', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Decision rationale')
    .fill('Reviewed scope and acknowledged coverage gaps.');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm decision' }).click();
  await expect(card.getByText('BASELINED', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /Rainy-day request search/ })).toBeVisible();
});
test('role boundaries hide PM and reviewer actions', async ({ page }) => {
  await page.goto('/acceptance');
  await page.getByLabel('Preview identity', { exact: true }).selectOption('mira');
  await expect(page.getByRole('button', { name: 'Agree', exact: true }).first()).toBeDisabled();
  await page.goto('/requirements');
  await expect(page.getByRole('button', { name: 'Add requirement', exact: true })).toBeDisabled();
  await page.getByLabel('Preview identity', { exact: true }).selectOption('operator');
  await page.goto('/work');
  await expect(
    page.getByRole('heading', { name: 'Account operations, without project authority.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add work', exact: true })).toHaveCount(0);
});
test('local schedule proposal and explicit application', async ({ page }) => {
  await page.goto('/schedule');
  await page.getByRole('button', { name: 'Request schedule proposal', exact: true }).click();
  await expect(page.getByText('VALID_FEASIBLE', { exact: true }).first()).toBeVisible({
    timeout: 10000,
  });
  await page
    .getByRole('button', { name: 'Authorize exact effects & apply', exact: true })
    .first()
    .click();
  await page
    .getByRole('dialog')
    .getByLabel('Decision rationale')
    .fill('Reviewed capacity, ownership and dependencies.');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm decision' }).click();
  await expect(page.getByText('APPLIED', { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText('APPLIED', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: 'artifacts/v2-active-schedule.png', fullPage: true });
});
test('work search and board are connected', async ({ page }) => {
  await page.goto('/work');
  await page.getByLabel('Search title or ID').fill('Request form');
  await page.getByRole('button', { name: 'Board view', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Request form and progress view', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Invitation and account foundation', exact: true }),
  ).toHaveCount(0);
});
test('closure blocks unmet acceptance obligations', async ({ page }) => {
  await page.goto('/readiness');
  await expect(page.getByRole('button', { name: 'Close project', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Check closure request', exact: true }).click();
  await expect(page.getByText(/missing|mandatory|PASS/i).first()).toBeVisible();
});
test('exports are real downloads', async ({ page }) => {
  await page.goto('/reports');
  const a = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Requirements CSV', exact: true }).click();
  expect((await a).suggestedFilename()).toMatch(/\.csv$/);
  const b = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Project report JSON', exact: true }).click();
  expect((await b).suggestedFilename()).toMatch(/\.json$/);
});
test('invalid import has row errors and no partial write', async ({ page }) => {
  await page.goto('/reports');
  await page
    .getByLabel('CSV content')
    .fill('external_id,title,description,priority\ninvalid,,missing,NOPE');
  await page.getByRole('button', { name: 'Validate & preview', exact: true }).click();
  await expect(page.getByText(/Row 2.*title/).first()).toBeVisible();
  await page.goto('/requirements');
  await expect(page.getByRole('heading', { name: /invalid/ })).toHaveCount(0);
});
test('keyboard command menu and Escape', async ({ page }) => {
  await page.goto('/overview');
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Find a page').fill('acceptance');
  await page.getByRole('dialog').getByRole('link', { name: 'Acceptance', exact: true }).click();
  await expect(page).toHaveURL(/acceptance/);
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('all routes render on mobile without console errors or page overflow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  for (const r of routes) {
    await page.goto('/' + r);
    await expect(page.locator('main h1')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      r,
    ).toBe(true);
  }
  await page.goto('/overview');
  await page.screenshot({ path: 'artifacts/v2-overview-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Acceptance', exact: true }).click();
  await expect(page).toHaveURL(/acceptance/);
  expect(errors).toEqual([]);
});
for (const theme of ['paper', 'rain'])
  test(`WCAG A/AA scans, all 13 routes: ${theme}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.addInitScript((t) => localStorage.setItem('ordly:v2:theme', t), theme);
    for (const r of routes) {
      await page.goto('/' + r);
      await page.evaluate(() => document.fonts.ready);
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect(
        result.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
        })),
        r,
      ).toEqual([]);
    }
  });

test('version-bound evidence uploads, downloads and reasoned revocation', async ({ page }) => {
  await page.goto('/acceptance');
  await page.getByLabel('Preview identity', { exact: true }).selectOption('noor');
  await page
    .getByRole('button', { name: 'Record verification result', exact: true })
    .first()
    .click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Verification outcome').selectOption('PASS');
  await d.getByLabel('Verification method').fill('Manual preview check');
  await d
    .getByLabel('Factual result summary')
    .fill('UI attachment test fixture, not production verification.');
  await d
    .getByLabel('Reason / decision basis')
    .fill('Exercise the browser-local evidence workflow.');
  await d.locator('input[type=file]').setInputFiles({
    name: 'local-evidence.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Local UI test attachment only.'),
  });
  await d.getByRole('button', { name: 'Save explicit decision', exact: true }).click();
  await expect(d).toHaveCount(0);
  await page.reload();
  const record = page
    .locator('article')
    .filter({ hasText: 'UI attachment test fixture, not production verification.' });
  await expect(record.getByText('PASS', { exact: true })).toBeVisible();
  const pending = page.waitForEvent('download');
  await record.getByRole('link', { name: 'Download', exact: true }).click();
  expect((await pending).suggestedFilename()).toBe('local-evidence.txt');
  await record.getByRole('button', { name: 'Revoke', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Decision rationale')
    .fill('The example evidence is revoked for this test.');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm decision' }).click();
  await expect(record.getByText('REVOKED', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'artifacts/v2-evidence.png', fullPage: true });
});
