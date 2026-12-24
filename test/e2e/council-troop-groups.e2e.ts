import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

test('a group of troops is sent as one icon and called back whole', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?screen=load');
  await page.getByTestId('test-scenarios').click();
  await page.getByTestId('scenario-test-council').click();
  await expect(page.getByTestId('province-map')).toBeVisible();
  while (await page.getByTestId('accounts').isVisible())
    await page.getByTestId('accounts-next').click();
  // The council opens on Cuerta; the next county is Fagaras, with 6 swordsmen: a group of five and one of a single man.
  await page.keyboard.press('ArrowRight');
  await page.getByTestId('tab-movements').click();
  const swordsmen = page.locator('[data-testid="troop-0"]');
  await expect(swordsmen).toHaveCount(2);

  // Pick the group of five and send it to a neighbouring county.
  await swordsmen.first().click();
  await expect(swordsmen.first()).toHaveAttribute('data-state', 'selected');
  const gd = JSON.parse(
    readFileSync('public/assets/shared/gamedata.json', 'utf8')
  ) as {
    counties: {
      neighbours: number[];
      piece: { dx: number; dy: number; w: number; h: number };
    }[];
  };
  const p = gd.counties[gd.counties[3].neighbours[0]].piece;
  const map = (await page.getByTestId('province-map').boundingBox())!;
  const s = map.width / 400;
  await page.mouse.click(
    map.x + (p.dx + p.w / 2) * s,
    map.y + (p.dy + p.h / 2) * s
  );
  // Fagaras stays selected: the group of five is on the march as one icon, the single man stays.
  await expect(swordsmen).toHaveCount(2);
  await expect(swordsmen.first()).toHaveAttribute('data-state', 'free');
  await expect(swordsmen.last()).toHaveAttribute('data-state', 'moving');

  // A click calls the whole group back: both icons are free again.
  await swordsmen.last().click();
  await expect(swordsmen).toHaveCount(2);
  await expect(swordsmen.last()).toHaveAttribute('data-state', 'free');

  // So does a click on the move's arrow on the map, which does not select the county below it.
  const to = gd.counties[3].neighbours[0];
  await swordsmen.first().click();
  await page.mouse.click(
    map.x + (p.dx + p.w / 2) * s,
    map.y + (p.dy + p.h / 2) * s
  );
  await expect(swordsmen.last()).toHaveAttribute('data-state', 'moving');
  await page.waitForTimeout(600); // sooner it would be the second click of a double-click that sends
  const arrow = page.getByTestId(`order-3-${to}`);
  await arrow.hover();
  await expect(
    page.getByRole('img', { name: 'Click to cancel' })
  ).toBeVisible();
  await arrow.click();
  await expect(arrow).toHaveCount(0);
  await expect(swordsmen.last()).toHaveAttribute('data-state', 'free');
  await expect(page.getByRole('img', { name: 'From Fagaras' })).toBeVisible();
  expect(errors).toEqual([]);
});
