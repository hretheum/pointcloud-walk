// Progressive loading, measured: time to the first dots (split into data, engine init, first frame) and to the base
// cloud, plus the streamed tile bytes after 8 s; desktop as is, a mid phone on 4G with a 4x slower CPU, Fast 3G.   node gugik/tests/load.test.mjs https://gugik-lab.eof-fb9.workers.dev/slask [chrome]
import { chromium } from 'playwright'
const [url, exe] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [name, net, cpu, tier] of [['desktop', null, 1, 'desktop'], ['4g-phone-cpu4', { offline: false, latency: 85, downloadThroughput: 1125000, uploadThroughput: 375000 }, 4, 'phone-high'], ['fast3g-cpu4', { offline: false, latency: 562.5, downloadThroughput: 180000, uploadThroughput: 84375 }, 4, 'desktop']]) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }), pg = await ctx.newPage(), cdp = await ctx.newCDPSession(pg)
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  if (net) await cdp.send('Network.emulateNetworkConditions', net)
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  await pg.goto(url + (url.includes('?') ? '&' : '?') + 'tier=' + tier)
  await pg.waitForFunction(() => window.__gugikLoad && window.__gugikLoad.firstDots > 0, null, { timeout: 600000 })
  await pg.waitForFunction(() => window.__gugikLoad && window.__gugikLoad.full > 0, null, { timeout: 900000 })
  await pg.waitForTimeout(8000); console.log(name, JSON.stringify(await pg.evaluate(() => ({ ...window.__gugikLoad, tilesKB: Math.round(performance.getEntriesByType('resource').filter((e) => e.name.includes('-tiles')).reduce((s, e) => s + (e.transferSize || e.encodedBodySize || 0), 0) / 1024), measures: performance.getEntriesByType('measure').map((m) => m.name + ' ' + Math.round(m.duration)) }))))
  await ctx.close()
}
await b.close()
