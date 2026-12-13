// Builds the GUGiK lab: real places from the open LIDAR point clouds of GUGiK as single pages dist/gugik/<id>.html
// plus an index; the point data (GGK1 binaries from gugik/tools/gugik_proc.py) is served next to them from
// dist/gugik/data/ and is not kept in git.
//   node build-gugik.mjs            (GUGIK=slask builds only that page)
import { buildSync } from 'esbuild'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FORMS_CSS } from './forms-page.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const outDir = join(root, 'dist', 'gugik')
mkdirSync(join(outDir, 'data'), { recursive: true })

export const PAGES = [
  { id: 'slask', path: 'slask', name: 'Śląsk: Nikiszowiec', where: 'Katowice, osiedle robotnicze z czerwonej cegły (1908–1919)',
    blurb: 'Familoki Nikiszowca jako chmura punktów z lotniczego skanu GUGiK: prawdziwe dachy, podwórza, ulice i drzewa, nocą, po latach bez ludzi. Ciepła ceglana czerwień, łukowe okna, grzybnia na bruku i ścianach, kilka tlących się okien, mutanci w ciemnych oknach.' },
  { id: 'nowa-huta', path: 'nowa-huta', name: 'Nowa Huta: Plac Centralny i Aleja Róż', where: 'Kraków, socrealistyczne centrum dzielnicy (lata 50.)',
    blurb: 'Monumentalne, symetryczne bloki Placu Centralnego i Alei Róż z lotniczego skanu GUGiK: wysokie, boniowane partery, regularne okna, ciężkie gzymsy, szerokie aleje. Nocą, opuszczone: grzybnia na płytach chodników, tlące się okna, mutanci, kamera jeździ losowo po prawdziwych ulicach.' },
  { id: 'brodno', path: 'brodno', name: 'Bródno: wielka płyta', where: 'Warszawa, osiedle z wielkiej płyty (lata 70.)',
    blurb: 'Długie, wysokie bloki z wielkiej płyty z lotniczego skanu GUGiK: fugi płyt, rzędy jednakowych okien, szerokie przestrzenie między blokami, parkingi i skwery. Nocą, opuszczone, zarastające; kamera jeździ losowo między blokami.' },
  { id: 'lodz', path: 'lodz', name: 'Łódź: Księży Młyn', where: 'Łódź, robotnicze familoki i przędzalnia Scheiblera (XIX w.)',
    blurb: 'Ceglane familoki Księżego Młyna i bryły fabryki Scheiblera z lotniczego skanu GUGiK 2024: ciepła cegła, łukowe okna, kostka i ceglane chodniki. Nocą, po latach bez ludzi: grzybnia, tlące się okna, mutanci, losowe przejazdy ulicami.' },
  { id: 'corbero', path: 'corbero', name: 'Esplugues: Espai Xavier Corberó', where: 'Esplugues de Llobregat near Barcelona, a sculptor\'s complex of white concrete arches (from the 1960s)',
    blurb: 'The memory bank. The arches, vaults, terraces, courtyards and pools of the Corberó complex from the ICGC airborne scan, at night, long abandoned: white concrete dots, warm ember windows, mycelium on the terraces. Airborne lidar sees roofs, courtyards and pools only; the walls are raised from the roof outlines and there are no interiors.', source: 'Data: ICGC (Institut Cartogràfic i Geològic de Catalunya), CC BY 4.0, Territorial LiDAR v3.1 (2021–2023); streets © OpenStreetMap (ODbL)' },
  { id: 'yoyogi', path: 'yoyogi', name: 'Tokyo: Yoyogi National Gymnasium', where: 'Shibuya, Tokyo; Kenzō Tange, 1964',
    blurb: 'The two suspension-roof halls of Kenzō Tange’s Yoyogi National Gymnasium from the Tokyo Metropolitan Government airborne scan, at night, long abandoned: concrete and dark steel dots, the park’s trees, mycelium on the plazas. Airborne lidar sees roofs and ground; walls are raised from the roof outlines and there are no interiors.', source: 'Data: Tokyo Metropolitan Government, Digital Service Bureau (東京都デジタルサービス局), CC BY 4.0, 2024 airborne LiDAR; buildings and streets © OpenStreetMap (ODbL)' },
  { id: 'tokyo-cathedral', path: 'tokyo-cathedral', name: 'Tokyo: St. Mary’s Cathedral', where: 'Sekiguchi, Bunkyō, Tokyo; Kenzō Tange, 1964',
    blurb: 'The stainless steel shell of Kenzō Tange’s St. Mary’s Cathedral from the Tokyo Metropolitan Government airborne scan, at night, long abandoned: cold silver dots, warm ember windows below, mycelium on the forecourt. Airborne lidar sees roofs and ground; walls are raised from the roof outlines and there are no interiors.', source: 'Data: Tokyo Metropolitan Government, Digital Service Bureau (東京都デジタルサービス局), CC BY 4.0, 2024 airborne LiDAR; buildings and streets © OpenStreetMap (ODbL)' },
  { id: 'cumbernauld', path: 'cumbernauld', name: 'Scotland: Cumbernauld Town Centre', where: 'Cumbernauld, North Lanarkshire; the 1960s brutalist megastructure',
    blurb: 'The concrete decks and stepped roofs of the Cumbernauld Town Centre megastructure from the Scottish Government airborne lidar, at night, long abandoned: grey concrete dots, shuttered units, mycelium on the walkways. The scan is sparse (about 4 points per square metre), airborne lidar sees roofs and ground only, the walls are raised from the roof outlines and there are no interiors.', source: 'Contains public sector information licensed under the Open Government Licence v3.0. Lidar for Scotland Phase 3, Crown copyright Scottish Government, SEPA and Fugro (2020); buildings and streets © OpenStreetMap (ODbL)' },
]

const EXTRA_CSS = `
.cap{position:absolute;z-index:1;pointer-events:none;color:rgba(242,242,242,.72);font:13px/1.45 Georgia,'Times New Roman',serif;text-align:center;left:50%;transform:translateX(-50%);bottom:calc(18px + env(safe-area-inset-bottom));width:min(92vw,34rem);text-shadow:0 0 6px #000}
.cap.ink{color:#2a2118;text-shadow:none}
.ctl{position:fixed;z-index:3;left:calc(16px + env(safe-area-inset-left));bottom:calc(16px + env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;gap:8px;max-width:calc(100vw - 140px)}
.ctl button,.ctl label.btn{min-height:44px;padding:0 14px;display:inline-flex;align-items:center;font:inherit;font-size:14px;color:var(--ink);background:rgba(5,5,6,.6);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);border:1px solid var(--ink);border-radius:4px;cursor:pointer}
.ctl input[type=file]{position:absolute;width:1px;height:1px;opacity:0}
.note{color:#e8d9b0}
body.bare .ctl{display:none}
body.notext main{display:none}
body:not(.notext) main{display:block;max-height:calc(100dvh - 90px);overflow-y:auto}
#textToggle{position:fixed;z-index:3;top:24px;left:24px;background:rgba(5,5,6,.6);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
body:not(.notext) #textToggle{top:auto;bottom:calc(16px + env(safe-area-inset-bottom));left:auto;right:calc(140px + env(safe-area-inset-right))}
body.bare #textToggle{display:none}
#fsToggle{position:fixed;z-index:3;top:calc(16px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);min-height:40px;padding:0 12px;font-size:13px;background:rgba(5,5,6,.5);opacity:.7;display:none}
@media (pointer:coarse){#fsToggle{display:inline-flex;align-items:center}}
body.fs main,body.fs #textToggle,body.fs .ctl,body.fs #knobsToggle{display:none!important}
body.fs.noknobs #knobs{display:none}
body.fs #fsToggle{opacity:.25}
body.bare #fsToggle{display:none}
#panel summary{color:#e9c46a;border-left:3px solid #e9c46a;padding-left:10px;margin-left:-2px}
#panel details[open]>summary{margin-bottom:6px}
@media (max-width:899px){.cap:not(.plate-top):not(.plate-bot){bottom:calc(80px + env(safe-area-inset-bottom))}}
@media (max-width:899px){body:has(.ctl) .cap:not(.plate-top):not(.plate-bot){bottom:calc(84px + env(safe-area-inset-bottom));text-align:left;left:16px;transform:none;width:calc(100vw - 32px)}.ctl{bottom:calc(16px + env(safe-area-inset-bottom))}}
.cap.plate-top,.cap.plate-bot{font-size:14px;bottom:auto}
`
const GUGIK_CSS = `
.credit{position:fixed;z-index:2;right:calc(14px + env(safe-area-inset-right));bottom:calc(70px + env(safe-area-inset-bottom));pointer-events:none;text-align:right;color:rgba(242,242,242,.78);font:12px/1.4 system-ui,sans-serif;text-shadow:0 0 6px #000;max-width:min(70vw,26rem)}
.credit b{font:600 14px/1.3 Georgia,serif;color:#f2e6d0}
body.bare .credit{opacity:.8}

`

function page(d) {
  const out = buildSync({
    stdin: { contents: `import { startGugik } from './threejs/gugik-standalone'\nstartGugik(${JSON.stringify(d.id)})`, resolveDir: root, loader: 'ts', sourcefile: 'entry.ts' },
    bundle: true, write: false, format: 'iife', target: 'es2020', minify: true, legalComments: 'none', charset: 'utf8',
  })
  const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  return `<!doctype html>
<!--
  GUGiK lab: ${d.name}. Pointcloud walk, a real place from the open LIDAR data of GUGiK (Główny Urząd Geodezji
  i Kartografii), styled like the zone (a07-v3). Copyright (c) 2026 Eryk Orłowski, code under the MIT License.
  Data: Źródło danych: GUGiK (dane pomiarowe LIDAR, geoportal.gov.pl), free to use under the Polish geodetic law.
-->
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${d.name} · chmura punktów GUGiK</title>
<style>${FORMS_CSS}${EXTRA_CSS}${GUGIK_CSS}</style>
</head>
<body class="noknobs notext">
<div id="stage"><div id="frame"></div></div>
<main>
<section>
<h1>${d.name}</h1>
<p><i>${d.where}</i></p>
<p>${d.blurb}</p>
${d.source ? `<p><small>${d.source}. The points of roofs, ground and vegetation come from the scan; walls are raised from the roof outlines, and the decay, plants, mycelium, smouldering windows and figures are our layer, not documentation. <code>?knobs=1</code> opens the knobs (K), <code>?bare=1</code> the picture only, F full screen. <a href="./">All places</a>.</small></p>` : `<p><small>Źródło danych: GUGiK (Główny Urząd Geodezji i Kartografii), dane pomiarowe LIDAR z <a href="https://www.geoportal.gov.pl" target="_blank" rel="noopener">geoportal.gov.pl</a>. Punkty dachów, ziemi i zieleni pochodzą ze skanu; ściany są podniesione z obrysu dachów (skan lotniczy prawie ich nie widzi), a rozpad, rośliny, grzybnia, tlące się okna i mutanci to nasza warstwa, nie dokumentacja. <code>?knobs=1</code> otwiera pokrętła (klawisz K), <code>?bare=1</code> sam obraz, klawisz F pełny ekran. <a href="./">Wszystkie miejsca</a>.</small></p>`}
</section>
</main>
<aside id="knobs" aria-label="Scene knobs"><div id="panel"></div></aside>
<button type="button" id="textToggle" aria-expanded="false">About</button>
<button type="button" id="fsToggle" aria-label="Full screen">⛶ Full screen</button>
<script>
// fullscreen: F toggles (not while typing), Esc leaves (the browser's own), K shows or hides the knobs; on phones a
// button; where the Fullscreen API is missing (iPhone Safari) the same button only hides the interface
(function(){
  var d=document,b=d.body,btn=d.getElementById('fsToggle'),el=d.documentElement
  var can=!!(el.requestFullscreen||el.webkitRequestFullscreen)
  var cur=function(){return d.fullscreenElement||d.webkitFullscreenElement}
  var sync=function(){var on=!!cur()||b.classList.contains('fsfake');b.classList.toggle('fs',on);btn.textContent=on?'✕ Exit full screen':'⛶ Full screen'}
  var toggle=function(){
    if(!can){b.classList.toggle('fsfake');sync();return}
    if(cur()){(d.exitFullscreen||d.webkitExitFullscreen).call(d)}else{var r=(el.requestFullscreen||el.webkitRequestFullscreen).call(el);if(r&&r.catch)r.catch(function(){b.classList.toggle('fsfake');sync()})}
  }
  d.addEventListener('fullscreenchange',sync);d.addEventListener('webkitfullscreenchange',sync)
  btn.addEventListener('click',toggle)
  d.addEventListener('keydown',function(e){
    var t=e.target,tag=t&&t.tagName;if(e.metaKey||e.ctrlKey||e.altKey||(t&&(t.isContentEditable||tag==='INPUT'&&t.type!=='range'||tag==='TEXTAREA'||tag==='SELECT')))return
    if(e.key==='f'||e.key==='F'){e.preventDefault();toggle()}
    else if(e.key==='k'||e.key==='K'){b.classList.toggle('noknobs');var k=d.getElementById('knobsToggle');if(k){k.textContent=b.classList.contains('noknobs')?'Knobs':'Close';k.setAttribute('aria-expanded',String(!b.classList.contains('noknobs')))}}
    else if(e.key==='Escape'&&b.classList.contains('fsfake')){b.classList.remove('fsfake');sync()}
  })
})();
</script>
<script>
(function(){var b=document.getElementById('textToggle'),q=new URLSearchParams(location.search);if(q.get('text')==='1')document.body.classList.remove('notext');function s(){var o=!document.body.classList.contains('notext');b.textContent=o?'Close':'About';b.setAttribute('aria-expanded',String(o))}b.addEventListener('click',function(){document.body.classList.toggle('notext');s()});s()})();
</script>
<script>
${js}
</script>
</body>
</html>
`
}

function index() {
  const items = PAGES.map((d) => `<li><a class="go" href="./${d.path}">${d.name}</a><p class="where">${d.where}</p><p>${d.blurb}</p></li>`).join('\n')
  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>GUGiK lab: prawdziwe miejsca z chmur punktów</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#050506;color:#f2f2f2;font:16px/1.55 system-ui,sans-serif}
main{max-width:48rem;margin:0 auto;padding:32px 16px 64px}
h1{font:600 1.6rem/1.2 Georgia,'Times New Roman',serif;margin:0 0 8px}
.lead{color:#c8c8cc;margin:0 0 24px}
ol{list-style:none;padding:0;margin:0;display:grid;gap:14px}
li{border:1px solid rgba(242,242,242,.16);border-radius:6px;padding:14px 16px}
li p{margin:6px 0 0}
.where{color:#e9c46a;font-size:.9rem}
a{color:inherit}
a.go{display:inline-flex;align-items:center;min-height:44px;font:600 1.15rem/1.3 Georgia,serif;text-decoration:none}
a.go:hover{text-decoration:underline}
footer{margin-top:28px;color:#a9acb2;font-size:.85rem}
</style>
</head>
<body>
<main>
<h1>GUGiK lab: prawdziwe miejsca z chmur punktów</h1>
<p class="lead">Prawdziwe polskie miejsca z otwartych danych lotniczego skanowania laserowego GUGiK, w języku „Strefy”: nocą, zarośnięte, z grzybnią, tlącymi się oknami i mutantami. Po kolei: stare ceglane familoki ze Śląska, socrealistyczne bloki Nowej Huty, wielka płyta Bródna. Działa na telefonie; pokrętła otwiera <code>?knobs=1</code>.</p>
<ol>
${items}
</ol>
<footer>Źródło danych: GUGiK (Główny Urząd Geodezji i Kartografii), dane pomiarowe LIDAR, <a href="https://www.geoportal.gov.pl">geoportal.gov.pl</a>. Rozpad, roślinność, grzybnia i postacie są zmyślone.</footer>
</main>
</body>
</html>
`
}

for (const d of PAGES) {
  if (process.env.GUGIK && !process.env.GUGIK.split(',').includes(d.id)) continue
  const html = page(d)
  writeFileSync(join(outDir, `${d.path}.html`), html)
  console.log(`dist/gugik/${d.path}.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`)
}
writeFileSync(join(outDir, 'index.html'), index())
console.log('dist/gugik/index.html')
