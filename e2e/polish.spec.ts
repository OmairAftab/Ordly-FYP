import { expect, test } from '@playwright/test';

test('command search trims input and opens a matching page with Enter', async ({ page }) => {
  await page.goto('/overview');
  await expect(page.locator('main h1')).toBeVisible();
  await page.keyboard.press('Control+k');
  const input = page.getByLabel('Find a page');
  await expect(input).toBeFocused();
  await input.fill('  acceptance  ');
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Acceptance', exact: true })).toBeVisible();
  await input.press('Enter');
  await expect(page).toHaveURL(/acceptance/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('mobile navigation is hidden from keyboard until opened and Escape restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/overview');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  const toggle = page.getByRole('button', { name: 'Open navigation', includeHidden: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  await expect(toggle).toBeFocused();
});
