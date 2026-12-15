// Prüft vor dem Bauen, dass alle Skripte in den HTML-Seiten fehlerfrei lesbar sind.
const fs = require("fs"), vm = require("vm");
let bad = 0;
for (const f of process.argv.slice(2)) {
  const html = fs.readFileSync(f, "utf8"), re = /<script>([\s\S]*?)<\/script>/g; let m, n = 0;
  while ((m = re.exec(html))) {
    n++;
    try { new vm.Script(m[1], { filename: f + " (Skript " + n + ")" }); }
    catch (e) { bad++; console.error("FEHLER in " + f + ": " + e.message + "\n" + (e.stack || "").split("\n").slice(0, 3).join("\n")); }
  }
}
if (bad) process.exit(1);
console.log("Skripte geprüft: ok");
