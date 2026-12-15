// Measures the `test-big-fight` scenario in a real (headless) browser:
// frame times from requestAnimationFrame, and with `--profile` the heaviest
// functions from Chrome's CPU profiler. Needs a dev server with test
// scenarios: `npm run dev:test` (port 5173), or set PERF_URL.
//   node test/perf/big-fight.mjs [--gpu] [--profile] [--seconds 10]
import { chromium } from '@playwright/test';

const url = process.env.PERF_URL ?? 'http://localhost:5173';
const profile = process.argv.includes('--profile');
const si = process.argv.indexOf('--seconds');
const seconds = si > 0 ? Number(process.argv[si + 1]) : 10;

// `--gpu` opens a visible window on the machine's GPU; without it the browser
// runs headless on the software rasteriser, which measures the CPU-bound case.
const gpu = process.argv.includes('--gpu');
const browser = await chromium.launch(
  gpu
    ? {
        headless: false,
        args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
      }
    : { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }
);
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
// Counts WebGL draw calls, to see how well the sprites batch.
await page.addInitScript(() => {
  window.__draws = 0;
  for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
    for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced']) {
      const orig = C.prototype[f];
      if (!orig) continue;
      C.prototype[f] = function (...a) {
        window.__draws++;
        return orig.apply(this, a);
      };
    }
  }
});
page.on('pageerror', (e) => console.error('page error:', e.message));
await page.goto(`${url}/?screen=load`);
await page.getByTestId('test-scenarios').click();
await page.getByTestId('scenario-test-big-fight').click();
await page.waitForFunction(() => window.__battle, undefined, {
  timeout: 120_000,
});
await page.waitForTimeout(3000); // let the armies meet
await page.screenshot({ path: process.env.PERF_SHOT ?? 'big-fight.png' });
const cdp = await page.context().newCDPSession(page);
if (profile) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.start');
}
const stats = await page.evaluate(
  (ms) =>
    new Promise((resolve) => {
      const frames = [];
      const draws0 = window.__draws;
      let last = performance.now();
      const end = last + ms;
      const tick = (now) => {
        frames.push(now - last);
        last = now;
        if (now < end) requestAnimationFrame(tick);
        else {
          frames.sort((a, b) => a - b);
          const q = (p) => frames[Math.floor((frames.length - 1) * p)];
          const units = [...window.__battle.world.with('unit', 'health')];
          resolve({
            frames: frames.length,
            fps: +((frames.length * 1000) / ms).toFixed(1),
            medianMs: +q(0.5).toFixed(1),
            p95Ms: +q(0.95).toFixed(1),
            p99Ms: +q(0.99).toFixed(1),
            // Frames that missed two 60 Hz refreshes or more.
            over33Ms: frames.filter((f) => f > 33.4).length,
            maxMs: +q(1).toFixed(1),
            drawCallsPerFrame: Math.round(
              (window.__draws - draws0) / frames.length
            ),
            unitsLeft: units.filter((e) => e.health.hp > 0).length,
          });
        }
      };
      requestAnimationFrame(tick);
    }),
  seconds * 1000
);
console.log(JSON.stringify(stats));
if (profile) {
  const { profile: p } = await cdp.send('Profiler.stop');
  const self = new Map();
  const dt = p.timeDeltas;
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  p.samples.forEach((id, i) => {
    const f = byId.get(id).callFrame;
    const k = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber}`;
    self.set(k, (self.get(k) ?? 0) + dt[i] / 1000);
  });
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  [...self.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .forEach(([k, v]) =>
      console.log(`${((v / total) * 100).toFixed(1).padStart(5)}%  ${k}`)
    );
}
await browser.close();
