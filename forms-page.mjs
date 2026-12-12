// The full-window page style of the generative-form prototypes, shared by build.mjs (forms) and build-myth.mjs
// (the growth directions of the myth lab).
export const FORMS_CSS = `
:root{color-scheme:dark;--ink:#f2f2f2;--bg:#000;--apla:rgba(5,5,6,.5)}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif;overflow:hidden;height:100%;overscroll-behavior:none}
#stage{position:fixed;inset:0;z-index:0;background:#000;overflow:hidden;container-type:size}
canvas{display:block;width:100vw;height:100vh;height:100dvh;touch-action:none}
#frame{position:absolute;top:50%;left:50%;height:min(100cqh,calc(100cqw * 16 / 9));aspect-ratio:9/16;transform:translate(-50%,-50%);outline:1px solid rgba(242,242,242,.3);pointer-events:none;display:none}
body.frame #frame{display:block}
.nogl{position:absolute;inset:auto 16px 16px;margin:0}
main{position:relative;z-index:1;width:min(100%,26rem);padding:16px}
main>section{background:var(--apla);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);padding:12px 16px;border-radius:6px;display:grid;gap:8px}
h1{margin:0;font-size:1.2rem;line-height:1.25}
p{margin:0}
small{color:#b4b7b1}
a{color:inherit}
code{font:.85em ui-monospace,monospace;background:rgba(26,26,26,.8);padding:1px 4px;border-radius:3px}
#knobs{position:fixed;z-index:2;top:16px;right:16px;bottom:16px;width:min(20rem,calc(100vw - 32px));overflow-y:auto;overscroll-behavior:contain;background:var(--apla);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);border-radius:6px;padding:56px 16px 16px}
#knobsToggle{position:fixed;z-index:3;top:24px;right:24px;background:rgba(5,5,6,.6);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
body.noknobs #knobs{display:none}
#panel{display:grid;gap:4px}
#panel details{border-bottom:1px solid rgba(242,242,242,.18);padding:4px 0 10px}
#panel summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font:600 .78rem/1.3 ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase}
#panel details>div{display:grid;gap:12px}
.knob{display:grid;grid-template-columns:1fr auto;gap:4px 12px;align-items:center}
.knob input{grid-column:1 / -1;width:100%;min-height:40px}
output{font:500 .85rem/1 ui-monospace,monospace}
.actions{display:flex;flex-wrap:wrap;gap:8px;padding-top:8px}
button{min-height:44px;padding:0 16px;font:inherit;color:var(--ink);background:transparent;border:1px solid var(--ink);border-radius:4px;cursor:pointer}
button[aria-pressed=true]{background:var(--ink);color:#000}
/* phones: the animation is always full screen, no text column; the knobs open as a bottom sheet (portrait) or a side sheet (landscape) */
@media (max-width:899px),(max-height:500px){main{display:none}}
@media (max-width:899px) and (min-height:501px){
#knobs{top:auto;left:calc(8px + env(safe-area-inset-left));right:calc(8px + env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom));width:auto;max-height:58dvh;padding-top:12px}
#knobsToggle{top:auto;right:calc(16px + env(safe-area-inset-right));bottom:calc(58dvh + 20px + env(safe-area-inset-bottom))}
body.noknobs #knobsToggle{bottom:calc(16px + env(safe-area-inset-bottom))}}
@media (max-height:500px){
#knobs{top:calc(8px + env(safe-area-inset-top));bottom:calc(8px + env(safe-area-inset-bottom));right:calc(8px + env(safe-area-inset-right));width:min(19rem,48vw);padding-top:56px}
#knobsToggle{top:calc(14px + env(safe-area-inset-top));right:calc(16px + env(safe-area-inset-right))}}
body.bare main,body.bare #knobs,body.bare #knobsToggle{display:none}
`
