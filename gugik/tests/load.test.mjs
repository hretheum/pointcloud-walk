// Progressive loading, measured: time to the first dots and to the full cloud, desktop as is and on "Fast 3G" with a
// 4x slower CPU.   node gugik/tests/load.test.mjs https://gugik-lab.eof-fb9.workers.dev/slask [chrome]
import { chromium } from 'playwright'
const [url, exe] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [name, net, cpu] of [['desktop', null, 1], ['fast3g-cpu4', { offline: false, latency: 562.5, downloadThroughput: 180000, uploadThroughput: 84375 }, 4]]) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }), pg = await ctx.newPage(), cdp = await ctx.newCDPSession(pg)
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  if (net) await cdp.send('Network.emulateNetworkConditions', net)
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  await pg.goto(url + (url.includes('?') ? '&' : '?') + 'tier=desktop')
  await pg.waitForFunction(() => window.__gugikLoad && window.__gugikLoad.firstDots > 0, null, { timeout: 600000 })
  await pg.waitForFunction(() => window.__gugikLoad && window.__gugikLoad.full > 0, null, { timeout: 900000 })
  console.log(name, JSON.stringify(await pg.evaluate(() => window.__gugikLoad)))
  await ctx.close()
}
await b.close()
