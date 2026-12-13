// Soundscape check: for each place, tap "Sound on", wait, expect a running context, some output, no page errors;
// then ambient=0 must give exactly silent output.   node gugik/tests/sound.test.mjs http://localhost:8765/gugik [chrome]
import { chromium } from 'playwright'
const [base, exe] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
let fail = 0
for (const id of ['slask', 'nowa-huta', 'brodno', 'lodz', 'corbero']) {
  for (const amb of [null, 0]) {
    const pg = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = []
    pg.on('pageerror', (e) => errs.push(String(e)))
    await pg.goto(`${base}/${id}.html?tier=desktop-low${amb === 0 ? '&ambient=0' : ''}`); await pg.waitForFunction(() => window.__gugikStats, null, { timeout: 600000 })
    await pg.click('.ctl button'); await pg.waitForTimeout(12000)
    const r = await pg.evaluate(() => ({ state: window.__audio.state(), rms: window.__audio.rms() }))
    const good = errs.length === 0 && r.state === 'running' && (amb === 0 ? r.rms === 0 : r.rms > 0)
    console.log((good ? 'ok   ' : 'FAIL ') + id + (amb === 0 ? ' ambient=0' : '') + ' ' + JSON.stringify(r) + (errs.length ? ' ' + errs[0].slice(0, 200) : ''))
    if (!good) fail++
    await pg.context().close()
  }
}
await b.close(); process.exit(fail ? 1 : 0)
