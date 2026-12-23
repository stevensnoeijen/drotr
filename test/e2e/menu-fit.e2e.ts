import { expect, test } from '@playwright/test';

test('main menu stage fits a reduced visible viewport', async ({ page }) => {
  await page.setViewportSize({ width: 852, height: 340 });
  await page.goto('/');
  const stage = page.locator('#root div[style*="scale"]').first();
  await expect(stage).toBeVisible();
  const box = await stage.boundingBox();
  expect(box).not.toBeNull();
  const b = box!;
  expect(b.x).toBeGreaterThanOrEqual(-0.5);
  expect(b.y).toBeGreaterThanOrEqual(-0.5);
  expect(b.x + b.width).toBeLessThanOrEqual(852.5);
  expect(b.y + b.height).toBeLessThanOrEqual(340.5);
  await page.screenshot({ path: process.env.MENU_FIT_SHOT ?? undefined });
});
