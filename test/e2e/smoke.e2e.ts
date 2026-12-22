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

/** Where every unit stands and the shots in flight, to see whether the battle runs. */
const battleState = (page: Page) =>
  page.evaluate(() => {
    const { world } = (
      window as unknown as {
        __battle: { world: { with: (...k: string[]) => Iterable<object> } };
      }
    ).__battle;
    const plain = (e: object) => {
      const { position, unit, health, projectile } = e as Record<
        string,
        unknown
      >;
      return { position, unit, health, projectile };
    };
    return JSON.stringify([
      [...world.with('unit', 'position')].map(plain),
      [...world.with('projectile')].map(plain),
    ]);
  });

/** Marks the running battle, to recognise it later. */
const markBattle = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __battle: unknown; __marked: unknown };
    w.__marked = w.__battle;
  });
const isMarkedBattle = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __battle: unknown; __marked: unknown };
    return w.__marked === w.__battle;
  });

/** The week of the autosave in slot 0, which the app rewrites on every campaign change. */
const savedWeek = (page: Page) =>
  page.evaluate(
    () =>
      (
        JSON.parse(localStorage.getItem('drotr:save:0') ?? 'null') as {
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
  // The longest flow: a cold dev-server compile, the battle's assets, the
  // film and the council, all while the other specs load the same server on
  // a CI runner. It takes about 10 s alone and 20-30 s under that load, so the
  // default 30 s left no margin; this gives it at least twice what it needs.
  test.setTimeout(90_000);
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
  // The side panel is drawn in Pixi; its buttons are labelled sprites.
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
          ).__battle.panel.getChildByLabel('cmd-leave', true)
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
  // No result screen: the film plays, and the council follows.
  await page.getByTestId('cinema').click();

  // The council: tabs switch and the seal ends the week.
  await expect(page.getByTestId('province-map')).toBeVisible();
  await expect.poll(() => savedWeek(page)).toBe(1);
  // Read the Accounts messages (the opening line and the battle report) first.
  while (await page.getByTestId('accounts').isVisible())
    await page.getByTestId('accounts-next').click();
  // Training opens first: clicking the swordsmen starts them, clicking again calls it off.
  const swordsmen = page.getByTestId('train-0');
  await swordsmen.locator('canvas').click();
  await expect(swordsmen).toHaveAttribute('data-training', '1');
  await swordsmen.locator('canvas').click();
  await expect(swordsmen).toHaveAttribute('data-training', '0');
  await swordsmen.locator('canvas').click();
  await expect(swordsmen).toHaveAttribute('data-training', '1');
  await page.getByTestId('tab-administration').click();
  await page.getByTitle('End week').locator('> *').click();
  await expect.poll(() => savedWeek(page)).toBe(2);
});

test('Esc opens the main menu from the council and from a battle, and Continue resumes the game', async ({
  page,
}) => {
  // Two battles load one after the other, which takes about 26 s on a fast machine: more than the default 30 s
  // allows on a CI runner.
  test.setTimeout(90_000);
  await page.goto('/?screen=menu');
  // A fresh page has nothing to save, even with an autosave around.
  await expect(page.getByTestId('menu-2')).toHaveAttribute(
    'aria-disabled',
    'true'
  );
  await page.getByTestId('menu-0').click();
  await expect(page.getByTestId('battle')).toBeVisible();
  // Send the army walking, so there is an order under way to come back to.
  await expect
    .poll(() => sides(page), { timeout: 60_000 })
    .toMatchObject({ player: expect.any(Number) });
  const canvas = (await page
    .getByTestId('battle')
    .locator('canvas')
    .boundingBox())!;
  const at = (fx: number, fy: number) =>
    [canvas.x + canvas.width * fx, canvas.y + canvas.height * fy] as const;
  const standing = await battleState(page);
  await expect(async () => {
    await page.mouse.move(...at(0.35, 0.1));
    await page.mouse.down();
    await page.mouse.move(...at(0.9, 0.9), { steps: 3 });
    await page.mouse.up();
    await page.mouse.click(...at(0.6, 0.15), { button: 'right' });
    await page.waitForTimeout(300);
    expect((await battleState(page)) === standing).toBe(false);
  }).toPass();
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
  // The battle waits behind the menu and the screens opened from it: nothing in it moves.
  await expect(page.getByTestId('battle')).toBeHidden();
  await markBattle(page);
  const held = await battleState(page);
  await page.getByTestId('menu-5').click();
  await expect(page.getByTestId('credits')).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByTestId('credits').click();
  await expect(page.getByTestId('menu-0')).toBeVisible();
  expect((await battleState(page)) === held).toBe(true);
  // Continue goes on with that same battle.
  await page.getByTestId('menu-0').click();
  await page.getByTestId('engage-0').click();
  await expect(page.getByTestId('battle')).toBeVisible();
  expect(await isMarkedBattle(page)).toBe(true);
  await expect.poll(async () => (await battleState(page)) === held).toBe(false);
  // A new game drops it and starts its own.
  await page.keyboard.press('Escape');
  await page.getByTestId('menu-0').click();
  await page.getByTestId('engage-1').click();
  await expect.poll(() => isMarkedBattle(page)).toBe(false);
  await expect(page.getByTestId('battle').locator('canvas')).toHaveCount(1);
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

test('the Leave order asks before it gives up the battle, which stands still meanwhile', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/?screen=load');
  await page.getByTestId('test-scenarios').click();
  await page.locator('[data-testid^="scenario-"]').first().click();
  await expect
    .poll(() => sides(page), { timeout: 60_000 })
    .toMatchObject({ player: expect.any(Number) });
  const leave = () =>
    page.evaluate(() => {
      const b = (
        window as unknown as {
          __battle: {
            panel: {
              getChildByLabel: (
                l: string,
                deep: boolean
              ) => {
                getBounds: () => {
                  x: number;
                  y: number;
                  width: number;
                  height: number;
                };
              };
            };
          };
        }
      ).__battle.panel
        .getChildByLabel('cmd-leave', true)
        .getBounds();
      return [b.x + b.width / 2, b.y + b.height / 2] as const;
    });
  const dialog = page.getByTestId('leave-dialog');
  await page.mouse.click(...(await leave()));
  await expect(dialog).toBeVisible();
  const held = await battleState(page);
  await page.waitForTimeout(500);
  expect((await battleState(page)) === held).toBe(true);
  await page.keyboard.press('n');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('battle')).toBeVisible();

  // Esc opens the main menu, and Continue goes back to the same test battle.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('menu-2')).toHaveAttribute(
    'aria-disabled',
    'true'
  );
  // The battle stays paused behind the menu, and the cheat codes still work there.
  const behind = await battleState(page);
  // A non-letter first clears the N that answered the question from the cheat buffer.
  await page.keyboard.type('0PERSIMONSSON');
  await expect(page.getByText(/Per has decorated/)).toBeVisible();
  await page.waitForTimeout(500);
  expect((await battleState(page)) === behind).toBe(true);
  await page.getByTestId('menu-0').click();
  await page.getByTestId('engage-0').click();
  await expect(page.getByTestId('battle')).toBeVisible();
  await page.mouse.click(...(await leave()));
  await page.getByTestId('leave-yes').click();
  // The film of the lost battle, then the Load screen; skipping it goes no further back.
  await expect(page.getByTestId('cinema')).toBeVisible();
  await expect(page.locator('video')).toHaveAttribute('src', /tower|hang/);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('test-scenarios')).toBeVisible();
});
