// Macht die Bildschirm-Anzeige (screen.html) auch für alte Fernseher-Browser lesbar,
// z. B. Samsung-TVs von 2017 (Chrome 47): JavaScript wird auf ES5 übersetzt,
// für neuere CSS-Funktionen werden Ersatzwerte davorgeschrieben. Moderne Browser
// nutzen weiterhin die neuen Angaben, alte nehmen die Ersatzwerte.
// Aufruf: node legacy.js <quelle> <ziel>
const fs = require("fs");
const babel = require("@babel/core");
const acorn = require("acorn");

const [src, dst] = process.argv.slice(2);
let html = fs.readFileSync(src, "utf8");

/* ---------- CSS ---------- */
html = html.replace(/<style>([\s\S]*?)<\/style>/, (all, css) => {
  const root = {};
  const rm = css.match(/:root\{([^}]*)\}/);
  if (rm) rm[1].split(";").forEach(d => { const i = d.indexOf(":"); if (i > 0) root[d.slice(0, i).trim()] = d.slice(i + 1).trim(); });
  // var(--x) / var(--x,ersatz) durch feste Werte ersetzen (mehrfach, falls verschachtelt)
  const subst = v => {
    for (let n = 0; n < 5 && /var\(/.test(v); n++)
      v = v.replace(/var\((--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (m, name, fb) => root[name] != null ? root[name] : (fb != null ? fb.trim() : "initial"));
    v = v.replace(/clamp\(\s*[^,()]+,\s*([^,()]+),\s*[^,()]+\)/g, "$1");
    v = v.replace(/min\(\s*[^,()]+,\s*([^,()]+)\)/g, "$1");
    return v;
  };
  css = css.replace(/([{;])(\s*)([a-z-]+)\s*:\s*([^;{}]*)(?=[;}])/g, (m, pre, ws, prop, val) => {
    const out = [];
    if (prop === "inset") {
      const p = subst(val).trim().split(/\s+/), [t, r = t, b = t, l = r] = p;
      out.push(`top:${t};right:${r};bottom:${b};left:${l}`);
    } else if (/var\(|clamp\(|min\(/.test(val)) out.push(`${prop}:${subst(val)}`);
    out.push(`${prop}:${val}`);
    return pre + ws + out.join(";");
  });
  // Ohne CSS-Grid und ohne „gap“ bei Flexbox: Abstände per Rand, Spalten per Flexbox
  css += `
@supports not (display:grid){
.logo{display:flex;align-items:center;justify-content:center}
.grid{display:flex;flex-wrap:wrap;margin-right:-.8em}
.grid>*{flex:1 1 14em;margin:0 .8em .8em 0}
.cols .grid>*{flex-basis:11em}
.cols{display:flex}
.cols>div{flex:1 1 0;margin-right:1.4em}.cols>div:first-child{flex:1.25 1 0}.cols>div:last-child{margin-right:0}
}
@supports not (gap:1em){
header>*{margin-right:1em}
.view>*,.cols>div>*{margin-bottom:1em}
.stats span{margin-left:.5em}
.queue>*{margin:0 .4em .4em 0}
.pl>*+*{margin-left:.5em}
.kr i{margin-right:.22em}
}`;
  return `<style>${css}</style>`;
});

/* ---------- JavaScript ---------- */
const POLY = `if(window.NodeList&&!NodeList.prototype.forEach)NodeList.prototype.forEach=Array.prototype.forEach;
if(!window.Promise||!window.fetch){document.addEventListener("DOMContentLoaded",function(){document.body.innerHTML='<p style="padding:2em;font-size:2em">Dieser Browser ist zu alt für die Anzeige.</p>';});}
`;
let scripts = 0;
html = html.replace(/<script>([\s\S]*?)<\/script>/g, (all, code) => {
  const out = babel.transformSync(code, {
    babelrc: false, configFile: false, compact: false, comments: false, sourceType: "script",
    presets: [[require.resolve("@babel/preset-env"), { targets: { chrome: "38" }, modules: false, bugfixes: true }]],
  }).code;
  acorn.parse(out, { ecmaVersion: 5 });          // Kontrolle: reines ES5
  return `<script>${scripts++ ? "" : POLY}${out}</script>`;
});
fs.writeFileSync(dst, html);
console.log(`Anzeige für alte Fernseher übersetzt (${scripts} Skript${scripts === 1 ? "" : "e"})`);
