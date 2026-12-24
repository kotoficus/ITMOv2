import { readFile, writeFile, access } from "node:fs/promises";

// Only add one public asset to the exact allowlist; never serve node_modules as a directory.
await access("node_modules/bootstrap/dist/css/bootstrap.min.css");
await access("node_modules/@playwright/test/package.json");
const serverFile = "src/server.js";
let server = await readFile(serverFile, "utf8");
const route = '  ["/bootstrap.min.css", [new URL("../node_modules/bootstrap/dist/css/bootstrap.min.css", import.meta.url), "text/css"]],';
if (!server.includes('["/bootstrap.min.css",')) {
  const anchor = 'const assets = new Map([';
  if (!server.includes(anchor)) throw new Error("Не найден список assets в src/server.js. Файл не изменён.");
  server = server.replace(anchor, anchor + "\n" + route);
  await writeFile(serverFile, server);
}
const p = JSON.parse(await readFile("package.json","utf8"));
p.scripts ??= {};
p.scripts["test:client"] = "playwright test";
p.scripts["test:mutation"] = "node scripts/check-client-mutation.mjs";
await writeFile("package.json", JSON.stringify(p,null,2)+"\n");
let ignore = "";
try { ignore = await readFile(".gitignore","utf8"); } catch (e) { if(e.code !== "ENOENT") throw e; }
const lines=ignore.split(/\r?\n/);
for (const path of ["data/","node_modules/","test-results/","playwright-report/","*.log"]) {
  if (!lines.includes(path)) lines.push(path);
}
await writeFile(".gitignore",lines.filter(Boolean).join("\n")+"\n");
console.log("Настроены Bootstrap, команды клиентских тестов и .gitignore.");
