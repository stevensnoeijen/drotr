import { readFileSync } from 'node:fs';

import { expect, test, type Locator, type Page } from '@playwright/test';

/** Longer than the game's long press (450 ms). */
const HOLD_MS = 700;

type At = { x: number; y: number };

/** A finger on the screen, through the browser's own touch input, so its long press and made-up mouse come too. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: At[]
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    down: (at: At) => send('touchStart', [at]),
    move: (at: At) => send('touchMove', [at]),
    up: () => send('touchEnd', []),
  };
}

const centre = async (what: Locator): Promise<At> => {
  const b = (await what.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** The text written on the screen, which is drawn on canvases. */
const text = (page: Page, line: string | RegExp) =>
  page.getByRole('img', { name: line });

/** Where a county is on the map. */
async function county(page: Page, i: number): Promise<At> {
  const gd = JSON.parse(
    readFileSync('public/assets/shared/gamedata.json', 'utf8')
  ) as {
    counties: { piece: { dx: number; dy: number; w: number; h: number } }[];
  };
  const p = gd.counties[i].piece;
  const map = (await page.getByTestId('province-map').boundingBox())!;
  const s = map.width / 400;
  return {
    x: map.x + (p.dx + p.w / 2) * s,
    y: map.y + (p.dy + p.h / 2) * s,
  };
}
const CUERTA = 2;
const FAGARAS = 3;

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors).toEqual([]));

async function openCouncil(page: Page) {
  await page.goto('/?screen=load');
  await page.getByTestId('test-scenarios').tap();
  await page.getByTestId('scenario-test-council').tap();
  await expect(page.getByTestId('province-map')).toBeVisible();
  while (await page.getByTestId('accounts').isVisible())
    await page.getByTestId('accounts-next').tap();
  const at = await county(page, FAGARAS);
  await page.touchscreen.tap(at.x, at.y);
}

test('the menu opens an item on a tap, and only highlights it on a long press', async ({
  page,
}) => {
  await page.goto('/?screen=menu');
  const options = page.getByTestId('menu-4');
  // Only the highlighted item is drawn over the background.
  const highlight = options.locator('xpath=../canvas');
  await expect(highlight).toHaveCount(0);

  const touch = await finger(page);
  await touch.down(await centre(options));
  await expect(highlight).toHaveCount(1);
  await page.waitForTimeout(HOLD_MS);
  await touch.up();
  await page.waitForTimeout(300);
  await expect(options).toBeVisible();

  await options.tap();
  await expect(page.getByRole('slider', { name: 'SFX' })).toHaveCount(1);
});

test('a tooltip shows by the finger while it is held', async ({ page }) => {
  await page.goto('/?screen=menu');
  const disclaimer = page.getByTestId('disclaimer');
  const at = await centre(disclaimer);
  const touch = await finger(page);
  await touch.down(at);
  const tip = page.getByTestId('touch-tip');
  await expect(tip).toBeVisible();
  const box = (await tip.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(at.y);
  await touch.up();
  await expect(tip).toHaveCount(0);
  await expect(page.getByTestId('disclaimer-modal')).toHaveCount(0);

  await disclaimer.tap();
  await expect(page.getByTestId('disclaimer-modal')).toBeVisible();
  await expect(tip).toHaveCount(0);
});

test('the council shows its help line on a long press, and not after a tap', async ({
  page,
}) => {
  await openCouncil(page);
  const idle = text(page, 'Press the seal to end the week');
  await expect(idle).toBeVisible();

  const movements = page.getByTestId('tab-movements');
  const touch = await finger(page);
  await touch.down(await centre(movements));
  await expect(text(page, /^Selects .*move/i)).toBeVisible();
  await touch.up();
  await expect(idle).toBeVisible();
  await expect(page.getByTestId('troops')).toHaveCount(0);

  await movements.tap();
  await expect(page.getByTestId('troops')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(idle).toBeVisible();
});

test('a drag picks the troops it goes over, and a long press picks all', async ({
  page,
}) => {
  await openCouncil(page);
  await page.getByTestId('tab-movements').tap();
  const icons = page.getByTestId('troops').locator('> div');
  const picked = page.locator('[data-state="selected"]');
  await expect(icons.nth(5)).toBeVisible();
  const total = await icons.count();

  const touch = await finger(page);
  await touch.down(await centre(icons.nth(0)));
  for (const n of [1, 2, 6]) await touch.move(await centre(icons.nth(n)));
  await touch.up();
  await expect(picked).toHaveCount(4);
  for (const n of [0, 1, 2, 6])
    await expect(icons.nth(n)).toHaveAttribute('data-state', 'selected');

  await icons.nth(0).tap();
  await expect(picked).toHaveCount(3);

  await touch.down(await centre(icons.nth(0)));
  await expect(picked).toHaveCount(total);
  await page.waitForTimeout(HOLD_MS);
  await touch.up();
  await page.waitForTimeout(300);
  await expect(picked).toHaveCount(total);
});

test('a tap on the arrow of a move calls it back, and a long press only tells so', async ({
  page,
}) => {
  await openCouncil(page);
  await page.getByTestId('tab-movements').tap();
  const icons = page.getByTestId('troops').locator('> div');
  const moving = page.locator('[data-state="moving"]');
  await icons.nth(0).tap();
  const at = await county(page, CUERTA);
  await page.touchscreen.tap(at.x, at.y);
  await expect(moving).toHaveCount(1);

  const arrow = page.getByTestId(`order-${FAGARAS}-${CUERTA}`);
  const touch = await finger(page);
  await touch.down(await centre(arrow));
  await expect(text(page, 'Click to cancel')).toBeVisible();
  await page.waitForTimeout(HOLD_MS);
  await touch.up();
  await page.waitForTimeout(300);
  await expect(moving).toHaveCount(1);

  await arrow.tap();
  await expect(arrow).toHaveCount(0);
  await expect(moving).toHaveCount(0);
  // the county under the arrow was not selected
  await expect(text(page, 'From Fagaras')).toBeVisible();
});

test('the help scrolls with a drag and closes on a tap', async ({ page }) => {
  await openCouncil(page);
  await page.getByTestId('help-box').tap();
  const help = page.getByTestId('help');
  await expect(help).toBeVisible();
  await page.waitForTimeout(300);
  const before = await help.screenshot();
  const touch = await finger(page);
  const { x, y } = await centre(help);
  await touch.down({ x, y });
  for (let i = 1; i <= 8; i++) {
    await touch.move({ x, y: y - i * 15 });
    await page.waitForTimeout(50);
  }
  await touch.up();
  await expect(help).toBeVisible();
  expect(before.equals(await help.screenshot())).toBe(false);
  await page.waitForTimeout(600); // the browser may take a tap right after a fast drag for one that stops it
  await help.tap();
  await expect(help).toHaveCount(0);
});

test('a double tap visits a county of ours', async ({ page }) => {
  await openCouncil(page);
  await page.waitForTimeout(600); // the tap that selected the county is not the first of the two
  const { x, y } = await county(page, FAGARAS);
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await expect(page.getByTestId('province-map')).toHaveCount(0);
});

test('a finger can go back to the main menu from the council', async ({
  page,
}) => {
  await openCouncil(page);
  await page.getByTestId('touch-menu').tap();
  await expect(page.getByTestId('menu-0')).toBeVisible();
});
