import { expect, test as base, type Page } from '@playwright/test';

/** Reads the dev-only `window.__battle` hook the battle installs. */
const sides = (page: Page) =>
  page.evaluate(() => {
    const w = (
      window as unknown as {
        __battle?: { world: { with: (...k: string[]) => Iterable<unknown> } };
      }
    ).__battle;
    if (!w) return null;
    let player = 0;
    let enemy = 0;
    for (const e of w.world.with('unit', 'health')) {
      if ((e as { unit: { side: number } }).unit.side === 0) player++;
      else enemy++;
    }
    return { player, enemy };
  });

/** The week of the autosave, which the app rewrites on every campaign change. */
const savedWeek = (page: Page) =>
  page.evaluate(
    () =>
      (
        JSON.parse(localStorage.getItem('drotr:save:auto') ?? 'null') as {
          state: { week: number };
        } | null
      )?.state.week
  );

/** Every test also fails on an uncaught page error. */
const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

test('main menu shows and the credits and options screens open and close', async ({
  page,
}) => {
  await page.goto('/?screen=menu');
  await expect(page.getByText('Remake', { exact: true })).toBeVisible();

  await page.getByTestId('menu-5').click();
  await expect(page.getByTestId('credits')).toBeVisible();
  await page.getByTestId('credits').click();
  await expect(page.getByText('Remake', { exact: true })).toBeVisible();

  await page.getByTestId('menu-4').click();
  await expect(page.getByText('Remake', { exact: true })).toBeHidden();
  await expect(
    page.locator('.game-screen canvas, .game-screen img').first()
  ).toBeVisible();
});

test('credits and options open directly by ?screen=', async ({ page }) => {
  await page.goto('/?screen=credits');
  await expect(page.getByTestId('credits')).toBeVisible();
  await page.goto('/?screen=options');
  await expect(page.getByText('Remake', { exact: true })).toBeHidden();
  await expect(page.getByTestId('credits')).toBeHidden();
});

test('the about dialog opens and closes', async ({ page }) => {
  await page.goto('/?screen=menu');
  await page.getByTitle('About this remake').click();
  await expect(page.getByText('non-commercial, fan-made remake')).toBeVisible();
  await page.getByTestId('disclaimer-close').click();
  await expect(page.getByText('non-commercial, fan-made remake')).toBeHidden();
});

test('a new campaign: battle, then council, end a week', async ({ page }) => {
  await page.goto('/?screen=menu');
  await page.getByTestId('menu-0').click();

  // The opening battle at Fagaras: a canvas and both armies.
  await expect(page.getByTestId('battle').locator('canvas')).toBeVisible();
  await expect
    .poll(() => sides(page), { timeout: 60_000 })
    .toMatchObject({
      player: expect.any(Number),
    });
  const armies = await sides(page);
  expect(armies!.player).toBeGreaterThan(0);
  expect(armies!.enemy).toBeGreaterThan(0);
  // The side panel is drawn in Pixi; its back-to-council button is a labelled sprite.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          !!(
            window as unknown as {
              __battle: {
                panel: {
                  getChildByLabel: (l: string, deep: boolean) => unknown;
                };
              };
            }
          ).__battle.panel.getChildByLabel('cmd-council', true)
      )
    )
    .toBe(true);

  // Win by removing the enemy army through the dev hook.
  await page.evaluate(() => {
    const w = (
      window as unknown as {
        __battle: {
          world: {
            with: (...k: string[]) => Iterable<unknown>;
            remove: (e: unknown) => void;
          };
        };
      }
    ).__battle;
    for (const e of [...w.world.with('unit', 'health')]) {
      if ((e as { unit: { side: number } }).unit.side === 1) w.world.remove(e);
    }
  });
  await page.getByRole('button', { name: 'Return to the council' }).click();

  // The council: tabs switch and the seal ends the week.
  await expect(page.getByTestId('province-map')).toBeVisible();
  await expect.poll(() => savedWeek(page)).toBe(1);
  // Read the Accounts messages (the opening line and the battle report) first.
  while (await page.getByTestId('accounts').isVisible())
    await page.getByTestId('accounts-next').click();
  await page.getByTestId('tab-administration').click();
  await page.getByTitle('End week').locator('> *').click();
  await expect.poll(() => savedWeek(page)).toBe(2);
});

test('Esc opens the main menu from the council and from a battle, and Continue resumes the game', async ({
  page,
}) => {
  await page.goto('/?screen=menu');
  // A fresh page has nothing to save, even with an autosave around.
  await expect(page.getByTestId('menu-2')).toHaveAttribute(
    'aria-disabled',
    'true'
  );
  await page.getByTestId('menu-0').click();
  await expect(page.getByTestId('battle')).toBeAttached();
  // Esc in the battle goes to the main menu, where Save is now enabled.
  // (until the battle has loaded, Esc has nothing to store: press until it answers)
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('menu-2')).toHaveAttribute(
      'aria-disabled',
      'false',
      { timeout: 500 }
    );
  }).toPass();
  // Continue resumes the battle.
  await page.getByTestId('menu-0').click();
  await page.getByTestId('engage-0').click();
  await expect(page.getByTestId('battle')).toBeAttached();
  // The autosave now exists, so the council opens straight from the URL.
  await page.goto('/?screen=council');
  await expect(page.getByTestId('province-map')).toBeVisible();
  // The key listener attaches just after the first paint: press until it answers.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('menu-2')).toHaveAttribute(
      'aria-disabled',
      'false',
      { timeout: 500 }
    );
  }).toPass();
});
