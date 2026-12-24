import { readFileSync } from 'node:fs';

import { expect, test as base, type Page } from '@playwright/test';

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

type Hook = {
  world: { with: (...k: string[]) => Iterable<unknown> };
  panel: { getChildByLabel: (l: string, deep: boolean) => unknown };
};
type Unit = {
  kind: number;
  unit: { side: number };
  position: { x: number; y: number };
  health: { hp: number };
};

/** The cells our units stand on, sorted, and how many enemies there are; null before a battle runs. */
const field = (page: Page) =>
  page.evaluate(() => {
    const b = (window as unknown as { __battle?: Hook }).__battle;
    if (!b) return null;
    const ours: string[] = [];
    let enemy = 0;
    for (const e of b.world.with(
      'unit',
      'position',
      'health'
    ) as Iterable<Unit>) {
      if (e.health.hp <= 0) continue;
      if (e.unit.side) enemy++;
      else
        ours.push(
          `${e.kind}:${Math.floor(e.position.x / 20)},${Math.floor(e.position.y / 20)}`
        );
    }
    return { ours: ours.sort(), enemy };
  });

/** Whether the panel has the Council button. */
const hasCouncil = (page: Page) =>
  page.evaluate(
    () =>
      !!(
        window as unknown as { __battle?: Hook }
      ).__battle?.panel.getChildByLabel('cmd-council', true)
  );

const openCouncil = async (page: Page) => {
  await page.goto('/?screen=load');
  await page.getByTestId('test-scenarios').click();
  await page.getByTestId('scenario-test-council').click();
  await expect(page.getByTestId('province-map')).toBeVisible();
  while (await page.getByTestId('accounts').isVisible())
    await page.getByTestId('accounts-next').click();
};

/** Opens a visit and waits until its troops stand on the field. */
const visiting = async (page: Page, open: () => Promise<void>) => {
  await open();
  await expect(page.getByTestId('battle').locator('canvas')).toBeVisible();
  await expect
    .poll(async () => (await field(page))?.ours.length ?? 0, {
      timeout: 60_000,
    })
    .toBeGreaterThan(0);
  await expect.poll(() => hasCouncil(page)).toBe(true);
};

test('I visits the selected county of ours, the Council button goes back, and the troops keep their places', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openCouncil(page);
  // The council opens on Cuerta; the next county is Fagaras, where the troops are.
  await page.keyboard.press('ArrowRight');
  await visiting(page, () => page.keyboard.press('i'));
  const start = (await field(page))!;
  expect(start.enemy).toBe(0);

  // Put a footman on a free cell a few cells away from everyone.
  await page.evaluate(() => {
    const b = (
      window as unknown as {
        __battle: Hook & { passable: (x: number, y: number) => boolean };
      }
    ).__battle;
    const units = [
      ...(b.world.with('unit', 'position', 'health') as Iterable<
        Unit & { path?: unknown }
      >),
    ];
    const cell = (u: Unit) => ({
      x: Math.floor(u.position.x / 20),
      y: Math.floor(u.position.y / 20),
    });
    const u = units.find((e) => e.kind === 0)!;
    const from = cell(u);
    for (let r = 6; r < 40; r++)
      for (let dx = -r; dx <= r; dx++)
        for (const dy of [-r, r]) {
          const x = from.x + dx,
            y = from.y + dy;
          const near = units.some((o) => {
            const c = cell(o);
            return Math.abs(c.x - x) < 4 && Math.abs(c.y - y) < 4;
          });
          let open = true;
          for (let i = -2; i <= 2; i++)
            for (let j = -2; j <= 2; j++)
              if (!b.passable(x + i, y + j)) open = false;
          if (near || !open) continue;
          u.position = { x: x * 20 + 10, y: y * 20 + 10 };
          u.path = undefined;
          return;
        }
  });
  expect((await field(page))!.ours).not.toEqual(start.ours);
  // A visit never ends by itself: wait until they stand still.
  let placed = (await field(page))!.ours;
  await expect(async () => {
    await page.waitForTimeout(1000);
    const now = (await field(page))!.ours;
    const still = JSON.stringify(now) === JSON.stringify(placed);
    placed = now;
    expect(still).toBe(true);
  }).toPass({ timeout: 40_000 });

  // The Council button goes back without a question.
  await page.evaluate(() => {
    const b = (window as unknown as { __battle: Hook }).__battle;
    (
      b.panel.getChildByLabel('cmd-council', true) as {
        emit: (e: string, ev: object) => void;
      }
    ).emit('pointertap', { pointerId: 1, pointerType: 'mouse' });
  });
  await expect(page.getByTestId('province-map')).toBeVisible();
  await expect(page.getByTestId('battle')).toBeHidden();

  // Visiting again, the troops stand where they were put.
  await page.evaluate(() => {
    delete (window as unknown as { __battle?: unknown }).__battle;
  });
  // The council keeps Fagaras selected.
  await visiting(page, () => page.keyboard.press('i'));
  expect((await field(page))!.ours).toEqual(placed);
});

test('a double-click on a county of ours visits it', async ({ page }) => {
  test.setTimeout(90_000);
  await openCouncil(page);
  // Fagaras's piece of the province map, from the committed game data.
  const gd = JSON.parse(
    readFileSync('public/assets/shared/gamedata.json', 'utf8')
  ) as {
    counties: { piece: { dx: number; dy: number; w: number; h: number } }[];
  };
  const p = gd.counties[3].piece;
  const map = (await page.getByTestId('province-map').boundingBox())!;
  const s = map.width / 400;
  await visiting(page, () =>
    page.mouse.dblclick(
      map.x + (p.dx + p.w / 2) * s,
      map.y + (p.dy + p.h / 2) * s
    )
  );
  expect((await field(page))!.enemy).toBe(0);
});
