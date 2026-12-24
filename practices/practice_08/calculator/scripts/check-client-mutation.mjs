import { mkdtemp, cp, symlink, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const dir = await mkdtemp(join(tmpdir(),"practice08-mutation-"));
try {
  for (const name of ["src","web","tests-client","playwright.config.js","package.json"]) {
    await cp(join(root,name),join(dir,name),{recursive:true});
  }
  await symlink(join(root,"node_modules"),join(dir,"node_modules"),"dir");
  const file=join(dir,"web/app.js");
  const app=await readFile(file,"utf8");
  const original="error.hidden = false;";
  if(app.split(original).length!==2) throw new Error("Не удалось однозначно выбрать проверяемое поведение.");
  await writeFile(file,app.replace(original,"error.hidden = true;"));
  const cli=resolve(root,"node_modules/@playwright/test/cli.js");
  const args=[cli,"test","--grep","Валидация: обязательное поле","--reporter=list"];
  const run=spawnSync(process.execPath,args,{cwd:dir,encoding:"utf8",timeout:60000});
  const output=(run.stdout??"")+(run.stderr??"");
  console.log(output);
  if(run.status===0 || !output.includes("toBeVisible") || !output.includes("#error")) {
    throw new Error("Не удалось подтвердить, что тест упал именно из-за скрытого сообщения об ошибке.");
  }
  console.log("OK: изменение UI во временной копии обнаружено тестом. Рабочий код не изменялся.");
  const baseline=spawnSync(process.execPath,args,{cwd:root,stdio:"inherit",timeout:60000});
  if(baseline.status!==0) throw new Error("Исходный тест не прошёл.");
  console.log("OK: восстановленное (исходное) поведение проходит тест.");
} finally {
  await rm(dir,{recursive:true,force:true});
}
