import { expect, test } from '@playwright/test';

test('after the first visit the game loads and starts a battle offline', async ({
  page,
  context,
}) => {
  // The whole game, about 100 MB, is downloaded and stored first.
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('?screen=menu');
  // Nothing is downloaded until the player asks for it.
  const button = page.getByTestId('offline-download');
  await expect(button).toHaveText('Download for offline play');
  await button.click();
  await expect(page.getByTestId('offline-cancel')).toBeVisible();
  await expect(page.getByTestId('offline-status')).toHaveText(
    'Ready to play offline',
    { timeout: 90_000 }
  );

  await context.setOffline(true);
  // The browser's own HTTP cache must not be what answers.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.clearBrowserCache');
  await page.reload();
  await expect(page.getByTestId('offline-status')).toHaveText(
    'Ready to play offline'
  );

  await page.getByTestId('menu-0').click();
  await expect(page.getByTestId('battle').locator('canvas')).toBeVisible({
    timeout: 60_000,
  });
  // Esc stores the battle once it has loaded and opens the menu, where Save is then enabled.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('menu-2')).toHaveAttribute(
      'aria-disabled',
      'false',
      { timeout: 500 }
    );
  }).toPass({ timeout: 60_000 });

  // Saves are in localStorage, so the campaign goes on after another offline start.
  page.on('dialog', (d) => void d.accept());
  await page.reload();
  await page.getByTestId('menu-0').click();
  await page.getByTestId('engage-0').click();
  await expect(page.getByTestId('battle').locator('canvas')).toBeVisible({
    timeout: 60_000,
  });

  // A film plays from the kept copy too, though the browser asks for it in ranges.
  const range = await page.evaluate(async () => {
    const url = 'assets/shared/cinema/flag.webm';
    const video = document.createElement('video');
    video.src = url;
    await new Promise((resolve, reject) => {
      video.oncanplay = resolve;
      video.onerror = () => reject(new Error(video.error?.message));
    });
    const r = await fetch(url, { headers: { Range: 'bytes=0-99' } });
    return { status: r.status, bytes: (await r.arrayBuffer()).byteLength };
  });
  expect(range).toEqual({ status: 206, bytes: 100 });
  expect(errors).toEqual([]);
});
