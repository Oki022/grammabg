/** The look of the panel and of the small window. The colors are those of the site. */
export const STYLE = `
:host, body { --ink:#12241c; --soft:#56675f; --paper:#fff; --wash:#eef4f1; --line:#d5dfda; --brand:#137a4b; --on-brand:#fff; --wrong:#c8322b; --mark:#d3efe0;
  color-scheme: light; }
@media (prefers-color-scheme: dark) { :host, body { --ink:#e8f1ec; --soft:#a3b5ac; --paper:#101a16; --wash:#1a2822; --line:#2b3c34; --brand:#3cc487; --on-brand:#06110c; --wrong:#ff8f86; --mark:#1c4a35; color-scheme: dark; } }
* { box-sizing: border-box; }
.box { background: var(--paper); color: var(--ink); font: 14px/1.5 Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: start; }
.panel { width: 380px; max-width: calc(100vw - 16px); max-height: min(560px, calc(100vh - 16px)); display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 12px 40px rgb(0 0 0 / .22); overflow: hidden; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 8px 10px 14px; border-bottom: 1px solid var(--line); }
header b { font-size: 15px; } header b i { font-style: normal; color: var(--brand); }
header button { margin-inline-start: auto; }
main { padding: 14px; overflow-y: auto; overscroll-behavior: contain; }
h2 { margin: 0; font-size: 16px; line-height: 1.4; font-weight: 600; }
p { margin: 0; } .small { margin-top: 4px; font-size: 12.5px; color: var(--soft); }
.text { margin-top: 10px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; line-height: 1.75; max-height: 260px; overflow-y: auto; }
button, a.main, a.plain { font: inherit; font-weight: 550; cursor: pointer; border: 1px solid var(--line); border-radius: 9px; background: transparent; color: var(--ink); min-height: 38px; padding: 0 14px; display: inline-flex; align-items: center; justify-content: center; text-decoration: none; }
button:hover, a.plain:hover { background: var(--wash); }
button:disabled { opacity: .6; cursor: default; }
button:focus-visible, a:focus-visible, textarea:focus-visible, input:focus-visible, summary:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
button.main, a.main { background: var(--brand); border-color: var(--brand); color: var(--on-brand); } button.main:hover, a.main:hover { filter: brightness(1.07); background: var(--brand); }
button.ghost { border-color: transparent; min-height: 32px; padding: 0 10px; color: var(--soft); }
button.mark { display: inline; min-height: 0; padding: 1px 3px; margin: 0 -1px; border: 0; border-bottom: 2px solid var(--brand); border-radius: 4px 4px 0 0; background: var(--mark); color: inherit; font-weight: inherit; line-height: inherit; text-align: start; white-space: pre-wrap; }
button.mark.off { background: transparent; border-bottom-style: dotted; } button.mark.open { outline: 2px solid var(--brand); }
.card { margin-top: 12px; padding: 12px; border-radius: 10px; background: var(--wash); font-size: 13.5px; } .card p { margin-top: 2px; color: var(--soft); } .card button { margin-top: 10px; background: var(--paper); }
.card .pair { margin-top: 8px; color: var(--ink); font-size: 15px; } del { color: var(--wrong); } ins { color: var(--brand); text-decoration: none; font-weight: 600; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.note { padding: 12px; border-radius: 10px; background: var(--wash); } .note p { margin-top: 4px; color: var(--soft); }
.busy { display: flex; align-items: center; gap: 10px; font-weight: 550; padding: 8px 0; }
.spinner { width: 18px; height: 18px; border: 2.5px solid var(--line); border-top-color: var(--brand); border-radius: 50%; animation: turn .8s linear infinite; }
@keyframes turn { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 4s; } }
textarea, input { width: 100%; font: inherit; color: inherit; background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
textarea { min-height: 150px; resize: vertical; font-size: 15px; } input { margin-top: 8px; }
[hidden] { display: none !important; }
`;
