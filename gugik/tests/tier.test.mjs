// Tier adaptation check (Playwright, no test runner needed):
//   node gugik/tests/tier.test.mjs http://localhost:8765/gugik/slask.html [chrome path]
// 1) ?tier=desktop-low is honoured and reported in __gugikStats.profile;
// 2) with the CPU throttled 8x a desktop drops a tier by itself (3 s under 40 fps), keeping the knobs in the address;
// 3) the drop never crosses into the phone tiers.
import { chromium } from 'playwright'
const [url, exe] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fail = 0
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++ }
{
  const pg = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
  await pg.goto(url + '?tier=desktop-low'); await pg.waitForFunction(() => window.__gugikStats, null, { timeout: 300000 })
  ok((await pg.evaluate(() => window.__gugikStats.profile)) === 'desktop-low', '?tier=desktop-low is used')
}
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }), pg = await ctx.newPage()
  const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 8 })
  await pg.goto(url + '?gain=0.7'); await pg.waitForFunction(() => window.__gugikStats, null, { timeout: 300000 })
  const p0 = await pg.evaluate(() => window.__gugikStats.profile)
  let p1 = p0
  for (let i = 0; i < 40 && p1 === p0; i++) { await pg.waitForTimeout(3000); try { await pg.waitForFunction(() => window.__gugikStats, null, { timeout: 300000 }); p1 = await pg.evaluate(() => window.__gugikStats.profile) } catch { /* reloading */ } }
  ok(p0 === 'desktop' && p1 !== p0, `throttled desktop steps down (${p0} -> ${p1})`)
  ok(String(p1).startsWith('desktop'), 'never crosses into the phone tiers')
  ok(new URL(pg.url()).searchParams.get('gain') === '0.7', 'the hand-set knob stays in the address')
}
await b.close()
process.exit(fail ? 1 : 0)
