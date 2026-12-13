// Builds the "Wzrost: sztuka, kultura, mit" lab: ten growth directions as single-file pages dist/myth/aNN.html plus
// an index dist/myth/index.html. Each page is three.js bundled, procedural, no assets and no network.
//   node build-myth.mjs            (MYTH=a01,a04 builds only those)
import { buildSync } from 'esbuild'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FORMS_CSS } from './forms-page.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const outDir = join(root, 'dist', 'myth')
mkdirSync(outDir, { recursive: true })

export const MYTH = [
  { id: 'a01', file: 'growth-a01-kwiat-paproci', mount: 'mountA01', groups: true, name: 'Kwiat paproci', ref: 'https://en.wikipedia.org/wiki/Kupala_Night',
    blurb: 'Noc Kupały w alei Wzrostu. Nici z całej alei zbiegają do ciemnego pąka paproci przy latarni, a gdy front dociera, pąk otwiera się złotym kwiatem, który rozświetla aleję. Potem wszystko wraca do ciemności.' },
  { id: 'a02', file: 'growth-a02-wycinanka', mount: 'mountA02', name: 'Wycinanka', ref: 'https://pl.wikipedia.org/wiki/Wycinanka_%C5%82owicka',
    blurb: 'Wzrost jako ludowa wycinanka: płaskie barwne pasy i rozety na czarnym papierze, lustrzana symetria. Drzewo-kwiat „wycina się” od środka; tylko latarnia jest rysowana światłem. Wzory budowane regułą, nie kopiowane.' },
  { id: 'a03', file: 'growth-a03-kintsugi', mount: 'mountA03', name: 'Kintsugi miasta', ref: 'https://en.wikipedia.org/wiki/Kintsugi', reduced: 'Wersja mniejsza: sylwetka gmachu jest narysowana regułą (schodkowa wieża z iglicą, hołd dla Pałacu Kultury), bez skanu ani modelu 3D.',
    blurb: 'Schodkowy gmach z iglicą (hołd dla Pałacu Kultury i Nauki) jako czarna bryła z siatką pęknięć. Złota nić wpływa w pęknięcia i skleja gmach światłem jak kintsugi, a na końcu pętli złoto się cofa i zostają rysy.' },
  { id: 'a04', file: 'growth-a04-wiersz', mount: 'mountA04', name: 'Wiersz, który rośnie', ref: 'https://pl.wikipedia.org/wiki/Boles%C5%82aw_Le%C5%9Bmian',
    blurb: 'Słowa wiersza Leśmiana wyrastają z gleby jak pnącza: litery uformowane z nici grzybni, ostatnia litera kwitnie, na końcu zarodniki unoszą się nad ziemią. Własne słowo: <code>?words=twoje słowo</code> (ukośnik łamie wiersz).' },
  { id: 'a05', file: 'growth-a05-haeckel', mount: 'mountA05', name: 'Tablica Haeckla', ref: 'https://en.wikipedia.org/wiki/Kunstformen_der_Natur',
    blurb: 'Plansza w duchu „Kunstformen der Natur”: na kremowym papierze rośnie tuszem forma w symetrii promienistej, z łacińską nazwą wymyślonego gatunku. Co pętlę nowa tablica, nowy gatunek. Forma z własnej reguły, bez kopiowania rycin.' },
  { id: 'a06', file: 'growth-a06-drzewo-swiata', mount: 'mountA06', name: 'Drzewo Świata', ref: 'https://en.wikipedia.org/wiki/World_tree',
    blurb: 'Spadek w pionie przez jedno ogromne drzewo: od korony wśród gwiazd, przez pień jak wieżowiec i gniazda, przez ziemię do korzeni, gdzie sieć świeci jak miasto. Trzy sfery, trzy palety (niebo, kora, Nawia).' },
  { id: 'a07', file: 'growth-a07-prypec', mount: 'mountA07', name: 'Prypeć zarasta', ref: 'https://en.wikipedia.org/wiki/Pripyat',
    blurb: 'Opuszczony blok z wielkiej płyty nocą. Grzybnia schodzi z dachu i wychodzi z piwnicy, a gdzie dotrze, zapala światło w mieszkaniu, okno po oknie, aż fasada świeci jak za życia. Obok rude, martwe drzewa.' },
  { id: 'a07-v2', file: 'growth-a07v2-dzielnica', mount: 'mountA07v2', name: 'Prypeć zarasta, wersja 2: dzielnica', ref: 'https://en.wikipedia.org/wiki/Pripyat',
    blurb: 'Cała opuszczona dzielnica w 3D, cienką kreską: obwodnica z martwymi latarniami i porzuconymi autami, park z zatrzymanym diabelskim młynem (własny projekt), bloki i punktowce dookoła. Kamera okrąża dzielnicę, bliższe i dalsze rzeczy przesuwają się względem siebie. Ciemność przeważa: tli się tylko kilka okien i jedna latarnia. W niektórych ciemnych oknach na chwilę pojawia się ledwie zarysowana sylwetka mutanta z żarzącymi się oczami. Grzybnia zarasta ziemię, fasady i młyn.' },
  { id: 'a07-v3', file: 'growth-a07v3-dzielnica-chmura', mount: 'mountA07v3', groups: true, limits: true,
    en: true, nameEn: 'The Zone: the overgrown district', titleEn: 'The Zone: the overgrown district',
    blurbEn: 'An abandoned estate as a point-cloud scan: panel blocks and towers with their marks of time, a ring street with dead lamps and rusting cars, a park with a stopped Ferris wheel that sways and creaks in the wind. Mycelium and plants overgrow everything in fine glowing lines. Only a few windows smoulder, and now and then something watches from a dark window or stands far down the street.', name: 'Prypeć zarasta, wersja 3: dzielnica jako skan', ref: 'https://en.wikipedia.org/wiki/Pripyat',
    blurb: 'Dzielnica z wersji 2 jako chmura punktów w języku Parku (punkty na prawdziwych powierzchniach, pierścienie skanu i cienie skanu, fala skanu od kamery, smugi ruchu) i z dużo większą liczbą detali w duchu sowieckiego modernizmu, własnego projektu: fugi płyt, ramy i szprosy okien, wybite szyby, balkony z balustradami i gratami, daszki wejść, pasy luksferów klatek, litery na dachach, anteny, klimatyzatory, rynny, odpadający tynk, zbrojenie w wyrwach, płyty na ziemi; latarnie, ławki, betonowy przystanek, kioski, diabelski młyn i autodrom. Grzybnia i rośliny przebijające asfalt to świecące nici na wierzchu. Tli się kilka okien, w ciemnych oknach pojawiają się mutanci. Na telefonie w pionie kamera idzie wyżej i patrzy przez park.' },
  { id: 'a08', file: 'growth-a08-dwie-sieci', mount: 'mountA08', name: 'Dwie sieci', ref: 'https://en.wikipedia.org/wiki/Mycorrhizal_network',
    blurb: 'Dwie latarnie na końcach alei, złota i turkusowa. Każda wypuszcza swoją grzybnię; sieci szukają się, omijają kamienie, jedna chwilę się waha, a w miejscu spotkania wyrasta wspólny kwiat. <code>?meet=0</code> to wariant, w którym mijają się o włos.' },
  { id: 'a09', file: 'growth-a09-siec-gra', mount: 'mountA09', name: 'Sieć, która gra', ref: 'https://en.wikipedia.org/wiki/Nocturnes,_Op._9_(Chopin)', reduced: 'Wersja mniejsza: dźwięk to prosta synteza w przeglądarce (bez projektu dźwiękowego i eksportu MIDI). Włącz dźwięk przyciskiem.',
    blurb: 'Wzrost jako partytura: każde rozgałęzienie to nuta skali pentatonicznej, korzenie grają basem, korona dzwonkami. Obraz i dźwięk z tej samej reguły; inne ziarno to inny utwór.' },
  { id: 'a10', file: 'growth-a10-sylwetka', mount: 'mountA10', name: 'Sylwetka z nici', ref: 'https://en.wikipedia.org/wiki/Santiago_Ram%C3%B3n_y_Cajal', reduced: 'Wersja mniejsza: wbudowana sylwetka albo wgrane zdjęcie (przetwarzane tylko w przeglądarce), bez kamery na żywo i bez wykrywania twarzy.',
    blurb: 'Ciemna sylwetka w pustce. Grzybnia wychodzi z latarni u stóp i wypełnia ją od nóg do głowy jak drzewa neuronów z rysunków Cajala, a na końcu zapalają się oczy. Można wgrać własne zdjęcie; nie opuszcza przeglądarki.' },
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

function page(d) {
  // pages shown on the English site (en: true) get English chrome; the lab's own pages stay Polish
  const en = !!d.en
  const t = en ? { about: 'About', closeAbout: 'Close about', fs: '⛶ Fullscreen', fsClose: '✕ Exit fullscreen', knobs: 'Knobs', close: 'Close', knobsAria: 'Scene knobs', ref: 'Reference', homage: 'An homage, not a copy: everything is code, no files and no network.', help: '<code>?knobs=1</code> opens the knobs (key K), <code>?text=1</code> this text, <code>?bare=1</code> the picture only, key F fullscreen (Esc leaves).', all: 'All directions' } : { about: 'Opis', closeAbout: 'Zamknij opis', fs: '⛶ Pełny ekran', fsClose: '✕ Zamknij pełny ekran', knobs: 'Pokrętła', close: 'Zamknij', knobsAria: 'Pokrętła sceny', ref: 'Odniesienie', homage: 'Hołd, nie kopia: wszystko jest kodem, bez plików i bez sieci.', help: '<code>?knobs=1</code> otwiera pokrętła (klawisz K), <code>?text=1</code> ten opis, <code>?bare=1</code> sam obraz, klawisz F pełny ekran (Esc wychodzi).', all: 'Wszystkie kierunki' }
  const out = buildSync({
    stdin: {
      contents: `import { startForm } from './threejs/forms-standalone'\nimport * as m from './threejs/${d.file}'\nstartForm(${JSON.stringify(d.id)}, m.${d.mount}, { knobs: m.knobs, groups: ${d.groups ? 'm.groups' : 'undefined'}, limits: ${d.limits ? 'm.limits' : 'undefined'}, label: ${JSON.stringify(en ? d.nameEn : d.name)}, lang: ${JSON.stringify(en ? 'en' : 'pl')} })`,
      resolveDir: root, loader: 'ts', sourcefile: 'entry.ts',
    },
    bundle: true, write: false, format: 'iife', target: 'es2020', minify: true, legalComments: 'none', charset: 'utf8',
  })
  const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  const title = en ? d.titleEn : `Wzrost / mit ${d.id.slice(1)}: ${d.name}`
  return `<!doctype html>
<!--
  ${title}. Pointcloud walk, growth direction ${d.id} (category: art, culture, myth).
  Copyright (c) 2026 Eryk Orłowski. MIT License (see LICENSE in the repository).
  Built on three.js r160 (bundled; MIT), procedural, no assets and no network. Generated by build-myth.mjs from threejs/${d.file}.ts.
-->
<html lang="${en ? 'en' : 'pl'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<style>${FORMS_CSS}${EXTRA_CSS}</style>
</head>
<body class="noknobs notext">
<div id="stage"><div id="frame"></div></div>
<main>
<section>
<h1>${en ? d.nameEn : `${d.id.toUpperCase()} · ${d.name}`}</h1>
<p>${en ? d.blurbEn : d.blurb}</p>
${!en && d.reduced ? `<p class="note"><small>${d.reduced}</small></p>` : ''}
<p><small>${t.ref}: <a href="${d.ref}" target="_blank" rel="noopener">${decodeURIComponent(d.ref.replace(/^https?:\/\//, ''))}</a>. ${t.homage} ${t.help} <a href="./">${t.all}</a>.</small></p>
</section>
</main>
<aside id="knobs" aria-label="${t.knobsAria}"><div id="panel"></div></aside>
<button type="button" id="textToggle" aria-expanded="false">${t.about}</button>
<button type="button" id="fsToggle" aria-label="${t.fs}">${t.fs}</button>
<script>
// fullscreen: F toggles (not while typing), Esc leaves (the browser's own), K shows or hides the knobs; on phones a
// button; where the Fullscreen API is missing (iPhone Safari) the same button only hides the interface
(function(){
  var d=document,b=d.body,btn=d.getElementById('fsToggle'),el=d.documentElement
  var can=!!(el.requestFullscreen||el.webkitRequestFullscreen)
  var cur=function(){return d.fullscreenElement||d.webkitFullscreenElement}
  var sync=function(){var on=!!cur()||b.classList.contains('fsfake');b.classList.toggle('fs',on);btn.textContent=on?${JSON.stringify(t.fsClose)}:${JSON.stringify(t.fs)}}
  var toggle=function(){
    if(!can){b.classList.toggle('fsfake');sync();return}
    if(cur()){(d.exitFullscreen||d.webkitExitFullscreen).call(d)}else{var r=(el.requestFullscreen||el.webkitRequestFullscreen).call(el);if(r&&r.catch)r.catch(function(){b.classList.toggle('fsfake');sync()})}
  }
  d.addEventListener('fullscreenchange',sync);d.addEventListener('webkitfullscreenchange',sync)
  btn.addEventListener('click',toggle)
  d.addEventListener('keydown',function(e){
    var t=e.target,tag=t&&t.tagName;if(e.metaKey||e.ctrlKey||e.altKey||(t&&(t.isContentEditable||tag==='INPUT'&&t.type!=='range'||tag==='TEXTAREA'||tag==='SELECT')))return
    if(e.key==='f'||e.key==='F'){e.preventDefault();toggle()}
    else if(e.key==='k'||e.key==='K'){b.classList.toggle('noknobs');var k=d.getElementById('knobsToggle');if(k){k.textContent=b.classList.contains('noknobs')?${JSON.stringify(t.knobs)}:${JSON.stringify(t.close)};k.setAttribute('aria-expanded',String(!b.classList.contains('noknobs')))}}
    else if(e.key==='Escape'&&b.classList.contains('fsfake')){b.classList.remove('fsfake');sync()}
  })
})();
</script>
<script>
(function(){var b=document.getElementById('textToggle'),q=new URLSearchParams(location.search);if(q.get('text')==='1')document.body.classList.remove('notext');function s(){var o=!document.body.classList.contains('notext');b.textContent=o?${JSON.stringify(t.closeAbout)}:${JSON.stringify(t.about)};b.setAttribute('aria-expanded',String(o))}b.addEventListener('click',function(){document.body.classList.toggle('notext');s()});s()})();
</script>
<script>
${js}
</script>
</body>
</html>
`
}

function index() {
  const items = MYTH.map((d) => `<li><a class="go" href="./${d.id}"><b>${d.id.toUpperCase()}</b> ${d.name}</a><p>${d.blurb.replace(/<code>.*?<\/code>/g, (m) => m)}</p>${d.reduced ? `<p class="note">${d.reduced}</p>` : ''}<p class="ref">Odniesienie: <a href="${d.ref}" target="_blank" rel="noopener">${decodeURIComponent(d.ref.replace(/^https?:\/\//, ''))}</a></p></li>`).join('\n')
  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Wzrost: sztuka, kultura, mit (lab)</title>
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
a{color:inherit}
a.go{display:inline-flex;align-items:center;gap:10px;min-height:44px;font:600 1.1rem/1.3 Georgia,serif;text-decoration:none}
a.go b{font:600 .8rem/1 ui-monospace,monospace;letter-spacing:.08em;color:#e9c46a}
a.go:hover{text-decoration:underline}
.ref{font-size:.85rem;color:#a9acb2;word-break:break-word}
.note{font-size:.9rem;color:#e8d9b0}
code{font:.85em ui-monospace,monospace;background:#1a1a1a;padding:1px 4px;border-radius:3px}
</style>
</head>
<body>
<main>
<h1>Wzrost: sztuka, kultura, mit</h1>
<p class="lead">Dziesięć kierunków rozwoju formy „Wzrost” z soczewki sztuki, kultury i mitu, każdy jako osobny prototyp do porównania. Bazą jest silnik Wzrostu (kolonizacja przestrzeni, cienkie nici, prawdziwe światło). Wszystkie strony działają na telefonie; pokrętła otwiera <code>?knobs=1</code>. Hołdy, nie kopie: wzory i kształty powstają z reguł, teksty są własne albo z domeny publicznej.</p>
<ol>
${items}
</ol>
</main>
</body>
</html>
`
}

for (const d of MYTH) {
  if (process.env.MYTH && !process.env.MYTH.split(',').includes(d.id)) continue
  const html = page(d)
  writeFileSync(join(outDir, `${d.id}.html`), html)
  console.log(`dist/myth/${d.id}.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`)
}
writeFileSync(join(outDir, 'index.html'), index())
console.log('dist/myth/index.html')
