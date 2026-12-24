import { expect, test, type Page } from '@playwright/test';

interface Node {
  toGlobal: (p: Point) => Point;
  getChildByLabel: (label: string, deep: boolean) => Node;
  parent: Node;
  scale: { x: number };
}
interface Point {
  x: number;
  y: number;
}
interface Unit {
  position: Point;
  kind?: number;
  unit: { side: number };
  selected?: boolean;
  path?: unknown;
  mind?: string;
}
type BattleWindow = Window & {
  __battle?: {
    world: { with: (...k: string[]) => Iterable<Unit> };
    panel: Node;
    panelText: () => string[];
    roofs: {
      closed: () => { area: Point & { w: number; h: number } }[];
    };
    sprites: { view: Node };
  };
};

const PHONE = { width: 844, height: 390 };
/** The side panel is 160 of 480 pixels high, and the minimap (18, 18)-(142, 142) of it. */
const scale = PHONE.height / 480;
const PANEL = 160 * scale;
const minimap = (fx: number, fy: number): Point => ({
  x: (18 + 124 * fx) * scale,
  y: (18 + 124 * fy) * scale,
});

/** Our units: where they are on the screen, and what they are doing. */
const ours = (page: Page) =>
  page.evaluate(() => {
    const { world, sprites } = (window as BattleWindow).__battle!;
    return [...world.with('position', 'unit')]
      .filter((u) => u.unit.side === 0)
      .map((u) => {
        const { x, y } = sprites.view.toGlobal(u.position);
        return {
          x,
          y,
          kind: u.kind,
          selected: !!u.selected,
          walks: !!u.path,
          mind: u.mind,
        };
      });
  });
const selected = async (page: Page) =>
  (await ours(page)).filter((u) => u.selected);
/** Where the top left corner of the map is on the screen, and the zoom. */
const camera = (page: Page) =>
  page.evaluate(() => {
    const { view } = (window as BattleWindow).__battle!.sprites;
    const { x, y } = view.toGlobal({ x: 0, y: 0 });
    return { x, y, scale: view.parent.scale.x };
  });

/** Fingers as the browser reports them, which `page.touchscreen` only has one tap of. */
const createFingers = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  /** `timestamp`, in seconds, is when it happened; by default, now. */
  const send = (type: string, points: Point[], timestamp?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: points.map((p, id) => ({ ...p, id })),
      timestamp,
    });
  return {
    async tap(p: Point) {
      await send('touchStart', [p]);
      await send('touchEnd', []);
    },
    /** Two taps 200 ms apart by their own clock, however slowly the runner draws the battle in between. */
    async doubleTap(p: Point) {
      const t = Date.now() / 1000;
      await send('touchStart', [p], t);
      await send('touchEnd', [], t + 0.05);
      await send('touchStart', [p], t + 0.2);
      await send('touchEnd', [], t + 0.25);
    },
    /** Puts the fingers down at `from`, slides them to `to` and leaves them there until `lift`. */
    async slide(from: Point[], to: Point[], steps = 8) {
      await send('touchStart', from);
      for (let i = 1; i <= steps; i++) {
        const at = (a: number, b: number) => a + ((b - a) * i) / steps;
        await send(
          'touchMove',
          from.map((p, n) => ({ x: at(p.x, to[n].x), y: at(p.y, to[n].y) }))
        );
      }
    },
    lift: () => send('touchEnd', []),
  };
};

test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

const startBattle = async (page: Page, scenario: string) => {
  await page.goto('/?screen=load');
  await page.getByTestId('test-scenarios').tap();
  await page.getByTestId(`scenario-${scenario}`).tap();
  await expect
    .poll(() => page.evaluate(() => !!(window as BattleWindow).__battle), {
      timeout: 60_000,
    })
    .toBe(true);
};

test('a battle is played with fingers alone on a phone', async ({ page }) => {
  test.setTimeout(90_000);
  await startBattle(page, 'test-siege-offence');
  const fingers = await createFingers(page);

  // A box over the whole view, and a tap on one of our units that selects just what is there.
  await fingers.slide(
    [{ x: PANEL + 5, y: 5 }],
    [{ x: PHONE.width - 5, y: PHONE.height - 5 }]
  );
  await fingers.lift();
  const all = await selected(page);
  expect(all.length).toBeGreaterThan(5);
  const inView = (u: Point) =>
    u.x > PANEL + 40 &&
    u.x < PHONE.width - 120 &&
    u.y > 60 &&
    u.y < PHONE.height - 60;
  const man = all.find((u) => u.kind === 0 && inView(u))!;
  await fingers.tap(man);
  const some = await selected(page);
  expect(some.length).toBeGreaterThan(0);
  expect(some.length).toBeLessThan(all.length);

  // A second tap takes in all of his kind.
  await page.waitForTimeout(500);
  await fingers.doubleTap(man);
  const kind = await selected(page);
  expect(kind.length).toBeGreaterThan(some.length);
  expect(new Set(kind.map((u) => u.kind))).toEqual(new Set([0]));

  // With them selected, the minimap takes a tap as an order and keeps the view; a drag moves it.
  const before = await camera(page);
  await fingers.tap(minimap(0.5, 0.5));
  await expect
    .poll(async () => (await selected(page)).some((u) => u.walks))
    .toBe(true);
  expect(await camera(page)).toEqual(before);
  await fingers.slide([minimap(0.5, 0.5)], [minimap(0.2, 0.2)]);
  await fingers.lift();
  await expect.poll(async () => (await camera(page)).x > before.x).toBe(true);
  expect(await selected(page)).toHaveLength(kind.length);

  // The corner of the Berserk button's cell, beside its picture.
  await fingers.tap({ x: (0x69 - 2) * scale, y: (0x174 - 2) * scale });
  await expect
    .poll(async () => (await selected(page)).every((u) => u.mind === 'berserk'))
    .toBe(true);

  // Two fingers move the map along, and zoom it when they part. Nothing gets selected or ordered.
  await fingers.slide([minimap(0.4, 0.4)], [minimap(0.5, 0.5)]);
  await fingers.lift();
  await page.waitForTimeout(100);
  const from = await camera(page);
  await fingers.slide(
    [
      { x: 400, y: 150 },
      { x: 500, y: 150 },
    ],
    [
      { x: 460, y: 190 },
      { x: 560, y: 190 },
    ]
  );
  await fingers.lift();
  await page.waitForTimeout(100);
  const panned = await camera(page);
  expect(panned.scale).toBeCloseTo(from.scale);
  expect(panned.x - from.x).toBeCloseTo(60, 0);
  expect(panned.y - from.y).toBeCloseTo(40, 0);
  await fingers.slide(
    [
      { x: 400, y: 200 },
      { x: 500, y: 200 },
    ],
    [
      { x: 350, y: 200 },
      { x: 550, y: 200 },
    ]
  );
  await fingers.lift();
  await expect
    .poll(async () => (await camera(page)).scale / from.scale)
    .toBeCloseTo(2);
  expect(await selected(page)).toHaveLength(kind.length);

  // Menu does what Esc does.
  await page.getByTestId('touch-menu').tap();
  await expect(page.getByTestId('menu-0')).toBeVisible();
  await expect(page.getByTestId('battle')).toBeHidden();
});

test('a finger held on a button or house shows what the mouse does by hovering', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await startBattle(page, 'test-siege-defence');
  const fingers = await createFingers(page);
  const text = () =>
    page.evaluate(() => (window as BattleWindow).__battle!.panelText()[0]);
  /** The middle of every house with its roof on, on the screen and as fractions of the map. */
  const closed = () =>
    page.evaluate(() => {
      const { roofs, sprites } = (window as BattleWindow).__battle!;
      return roofs.closed().map(({ area: a }) => {
        const at = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
        const { x, y } = sprites.view.toGlobal(at);
        // The map is 256 cells of 20 pixels across.
        const fraction = { x: at.x / 5120, y: at.y / 5120 };
        return { x, y, fraction, key: `${at.x},${at.y}` };
      });
    });

  // Everyone on the screen selected, so a tap would order them.
  await fingers.slide(
    [{ x: PANEL + 5, y: 5 }],
    [{ x: PHONE.width - 5, y: PHONE.height - 5 }]
  );
  await fingers.lift();
  const men = await selected(page);
  expect(men.length).toBeGreaterThan(0);

  // The Berserk button: its help while the finger is down, and no order.
  const berserk = { x: (0x69 + 20) * scale, y: (0x174 + 20) * scale };
  const before = await text();
  await fingers.slide([berserk], [berserk]);
  await expect.poll(text).toContain('Berserk');
  await fingers.lift();
  await expect.poll(text).toBe(before);
  expect((await selected(page)).some((u) => u.mind === 'berserk')).toBe(false);

  // A house: its roof is off while the finger is down, and nobody walks there.
  // The roof is off in the middle of the screen anyway, so the view is put
  // to the side of the house: it stands out in the left edge zone.
  await fingers.slide([minimap(0.5, 0.5)], [minimap(0.02, 0.02)]);
  await fingers.lift();
  await page.waitForTimeout(100);
  const { fraction } = (await closed())[0];
  const worldPerScreen = await page.evaluate(() => {
    const { view } = (window as BattleWindow).__battle!.sprites;
    return (
      1 / (view.toGlobal({ x: 1, y: 0 }).x - view.toGlobal({ x: 0, y: 0 }).x)
    );
  });
  const shift = (0.4 * (PHONE.width - PANEL) * worldPerScreen) / 5120;
  await fingers.slide(
    [minimap(0.02, 0.02)],
    [minimap(fraction.x + shift, fraction.y)]
  );
  await fingers.lift();
  await page.waitForTimeout(100);
  const house = (await closed())[0];
  expect(house.x).toBeGreaterThan(PANEL);
  const isClosed = async () =>
    (await closed()).some((h) => h.key === house.key);
  const walking = (await ours(page)).filter((u) => u.walks).length;
  await fingers.slide([house], [house]);
  await expect.poll(isClosed).toBe(false);
  await fingers.lift();
  await expect.poll(isClosed).toBe(true);
  expect(await selected(page)).toHaveLength(men.length);
  expect((await ours(page)).filter((u) => u.walks)).toHaveLength(walking);
});

test('a finger saves a control group with a long press and recalls it with a tap', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await startBattle(page, 'test-siege-offence');
  const fingers = await createFingers(page);
  const text = () =>
    page.evaluate(() => (window as BattleWindow).__battle!.panelText()[0]);
  /** A slot's touch area on the screen, in CSS pixels. */
  const slot = (n: number) =>
    page.evaluate((n) => {
      const { panel } = (window as BattleWindow).__battle!;
      const c = panel.getChildByLabel(`group-${n}`, true) as Node & {
        hitArea: { x: number; y: number; width: number; height: number };
        visible: boolean;
      };
      const a = c.hitArea;
      const p = c.toGlobal({ x: a.x, y: a.y });
      const q = c.toGlobal({ x: a.x + a.width, y: a.y + a.height });
      return {
        visible: c.visible,
        x: (p.x + q.x) / 2,
        y: (p.y + q.y) / 2,
        width: q.x - p.x,
        height: q.y - p.y,
      };
    }, n);

  // A finger gets four slots, always shown, each a thumb wide.
  await fingers.tap({ x: PANEL + 40, y: 40 });
  for (const n of [1, 2, 3, 4]) {
    const s = await slot(n);
    expect(s.visible).toBe(true);
    expect(s.width).toBeGreaterThanOrEqual(30);
    expect(s.height).toBeGreaterThanOrEqual(20);
  }
  expect((await slot(5)).visible).toBe(false);

  await fingers.slide(
    [{ x: PANEL + 5, y: 5 }],
    [{ x: PHONE.width - 5, y: PHONE.height - 5 }]
  );
  await fingers.lift();
  const all = (await selected(page)).length;
  expect(all).toBeGreaterThan(5);

  // A tap on an empty slot does nothing; a long press saves, and says so.
  await fingers.tap(await slot(1));
  expect(await selected(page)).toHaveLength(all);
  const one = await slot(1);
  await fingers.slide([one], [one]);
  await expect.poll(text).toBe(`Group 1 saved: ${all} men`);
  await fingers.lift();

  // One man selected, then a tap on the slot brings the whole group back.
  const man = (await selected(page)).find(
    (u) => u.x > PANEL + 40 && u.x < PHONE.width - 120 && u.y > 60
  )!;
  await fingers.tap(man);
  expect((await selected(page)).length).toBeLessThan(all);
  await fingers.tap(await slot(1));
  await expect.poll(async () => (await selected(page)).length).toBe(all);
});
