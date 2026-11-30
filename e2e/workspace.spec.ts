import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
async function approveScope(page: import('@playwright/test').Page) {
  await page.goto('/changes');
  await page.getByRole('button', { name: 'Review & approve change' }).click();
  await page.getByRole('button', { name: 'Approve locally', exact: true }).click();
  await expect(page.locator('.pill').filter({ hasText: 'Approved locally' })).toBeVisible();
}
test('overview, both themes, and theme persistence', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Everything, in its right place.' }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished));
  });
  await page.screenshot({ path: 'artifacts/overview-paper.png', fullPage: true });
  await page.getByRole('button', { name: 'Switch to rain theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'rain');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'rain');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished));
  });
  await page.screenshot({ path: 'artifacts/overview-rain.png', fullPage: true });
  expect(errors).toEqual([]);
});
test('task edits persist and invalidate an old scope preview', async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('button', { name: /ORD-04.*Connect the interface/ }).click();
  await page.getByLabel('Remaining effort (hours)').fill('8');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.reload();
  await page.getByRole('button', { name: /ORD-04.*Connect the interface/ }).click();
  await expect(page.getByLabel('Remaining effort (hours)')).toHaveValue('8');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.goto('/changes');
  await expect(page.getByRole('button', { name: 'Review & approve change' })).toBeDisabled();
  await page.getByRole('button', { name: 'Recalculate preview' }).click();
  await expect(page.getByRole('button', { name: 'Review & approve change' })).toBeEnabled();
});
test('scope approval, evidence invalidation and recovery update the same workspace', async ({
  page,
}) => {
  await approveScope(page);
  await page.goto('/requirements');
  await expect(page.getByText('Evidence needs review', { exact: true })).toHaveCount(2);
  await page.goto('/recovery');
  await expect(page.locator('.recovery-finish').first()).toContainText('D12');
  await expect(page.locator('.recovery-finish').last()).toContainText('D11');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished));
  });
  await page.screenshot({ path: 'artifacts/recovery-comparison.png', fullPage: true });
  await page.getByRole('button', { name: 'Review & apply alternative' }).click();
  await page.getByRole('button', { name: 'Apply locally', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Recovery already applied' })).toBeDisabled();
  await page.goto('/timeline');
  await expect(page.locator('.timeline-summary').first()).toContainText('D11');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished));
  });
  await page.screenshot({ path: 'artifacts/timeline-approved.png', fullPage: true });
  await page.goto('/decisions');
  await expect(
    page.getByRole('heading', { name: 'Recovery plan approved', exact: true }),
  ).toBeVisible();
});
test('declining does not alter task count', async ({ page }) => {
  await page.goto('/changes');
  await page.getByRole('button', { name: 'Decline this request' }).click();
  await page.goto('/tasks');
  await expect(page.locator('.work-row')).toHaveCount(8);
});
test('adding, searching, filtering and board mode', async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'New task', exact: true }).click();
  await page.getByLabel('What needs to happen?').fill('Review the rainy empty state');
  await page.getByRole('button', { name: 'Create task', exact: true }).click();
  await page.getByRole('textbox', { name: 'Find a task' }).fill('rainy empty');
  await expect(page.locator('.work-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Board view', exact: true }).click();
  await expect(page.locator('.task-card')).toHaveCount(1);
  await expect(page.locator('.task-card')).toContainText('rainy empty');
});
test('keyboard command menu, Escape, and new task shortcut', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Search workspace').fill('permissions');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('n');
  await expect(page.getByRole('heading', { name: 'A new piece of work' })).toBeVisible();
  await page.keyboard.press('Escape');
});
test('reset has a confirmation and restores the seed', async ({ page }) => {
  await approveScope(page);
  await page.getByRole('button', { name: 'Open preferences' }).click();
  await page.getByRole('button', { name: 'Reset demo workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Start with a fresh workspace?' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset workspace', exact: true }).click();
  await expect(page.locator('.metric').first()).toContainText('D07');
  await page.goto('/tasks');
  await expect(page.locator('.work-row')).toHaveCount(8);
});
test('workspace JSON can actually be exported', async ({ page }) => {
  await page.goto('/decisions');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export workspace' }).click();
  expect((await download).suggestedFilename()).toBe('ordly-demo-workspace.json');
});
test('mobile navigation and each route avoid whole-page horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    '/overview',
    '/tasks',
    '/requirements',
    '/timeline',
    '/changes',
    '/recovery',
    '/decisions',
  ]) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      path,
    ).toBe(true);
  }
  await page.goto('/overview');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished));
  });
  await page.screenshot({ path: 'artifacts/overview-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Work 03', exact: true }).click();
  await expect(page).toHaveURL(/tasks/);
});
for (const theme of ['paper', 'rain'])
  test(`automated WCAG scan across routes: ${theme}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('ordly:theme', t), theme);
    for (const path of [
      '/overview',
      '/tasks',
      '/requirements',
      '/timeline',
      '/changes',
      '/recovery',
      '/decisions',
    ]) {
      await page.goto(path);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().map((a) => a.finished));
      });
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect(
        results.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
        })),
        path,
      ).toEqual([]);
    }
  });
