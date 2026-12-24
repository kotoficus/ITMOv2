import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCalculatorServer } from "../src/server.js";

async function fixture(t) {
  const dir = await fs.mkdtemp(join(tmpdir(), "practice05-http-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return join(dir, "history.json");
}
async function start(t, historyFile, options = {}) {
  const server = await createCalculatorServer({ historyFile, ...options });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    get: (path) => fetch(url + path),
    post: (path, data = {}) => fetch(url + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    raw: (path, init) => fetch(url + path, init),
  };
}

test("сквозной HTTP: вычисление → JSON → ошибка → Undo → перезапуск", async (t) => {
  const file = await fixture(t);
  const client = await start(t, file);
  assert.deepEqual(await (await client.get("/api/history")).json(), { ok: true, history: [] });
  const result = await (await client.post("/api/calculate", { expression: "(1+2i)*(3-4i)" })).json();
  assert.deepEqual(result.value, { re: 11, im: 2 });
  assert.equal(result.text, "11 + 2i");
  await client.post("/api/calculate", { expression: "2+3" });
  const error = await client.post("/api/calculate", { expression: "1/(i-i)" });
  assert.equal(error.status, 400);
  assert.deepEqual((await error.json()).error.span, { start: 2, end: 7 });
  const undo = await (await client.post("/api/undo")).json();
  assert.equal(undo.removed.expression, "2+3");
  assert.equal(undo.current.expression, "(1+2i)*(3-4i)");
  const restarted = await start(t, file);
  assert.deepEqual((await (await restarted.get("/api/history")).json()).history, undo.history);
  await restarted.post("/api/undo");
  assert.deepEqual((await (await restarted.post("/api/undo")).json()).history, []);
});
test("HTTP: очистка истории — непустая, пустая, перезапуск, невозможность Undo восстановить", async (t) => {
  const file = await fixture(t);
  const client = await start(t, file);
  await client.post("/api/calculate", { expression: "(1+2i)*(3-4i)" });
  await client.post("/api/calculate", { expression: "2+3" });
  const cleared = await (await client.post("/api/clear-history", {})).json();
  assert.equal(cleared.ok, true);
  assert.equal(cleared.cleared, 2);
  assert.deepEqual(cleared.history, []);
  assert.equal(cleared.current, null);
  // Undo не восстанавливает
  const afterUndo = await (await client.post("/api/undo", {})).json();
  assert.deepEqual(afterUndo.history, []);
  // Перезапуск сохраняет пустую историю
  const restarted = await start(t, file);
  assert.deepEqual((await (await restarted.get("/api/history")).json()).history, []);
  // Идемпотентность очистки пустой истории
  const clearedAgain = await (await restarted.post("/api/clear-history", {})).json();
  assert.equal(clearedAgain.cleared, 0);
});
test("HTTP: неверный ввод, JSON, маршруты, методы и размер запроса", async (t) => {
  const client = await start(t, await fixture(t));
  for (const body of [null, [], {}]) {
    const response = await client.post("/api/calculate", body);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "INVALID_REQUEST");
  }
  const bad = await client.raw("/api/calculate", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert.equal((await bad.json()).error.code, "INVALID_REQUEST");
  const method = await client.get("/api/calculate");
  assert.equal(method.status, 405);
  assert.equal((await method.json()).error.code, "METHOD_NOT_ALLOWED");
  assert.equal((await client.get("/missing")).status, 404);
  assert.equal((await client.get("/src/history.js")).status, 404);
  const large = await client.post("/api/calculate", { expression: "1".repeat(65536) });
  assert.equal(large.status, 413);
  assert.equal((await large.json()).error.code, "REQUEST_TOO_LARGE");
});
test("HTTP: сбой сохранения не возвращает ложный успех и историю", async (t) => {
  const client = await start(t, await fixture(t), { io: { ...fs, rename: async () => { throw new Error("disk failure"); } } });
  const response = await client.post("/api/calculate", { expression: "2+3" });
  assert.equal(response.status, 500);
  const failure = await response.json();
  assert.equal(failure.error.code, "HISTORY_IO_ERROR");
  assert.equal("value" in failure, false);
  assert.deepEqual((await (await client.get("/api/history")).json()).history, []);
});
test("HTTP: очистка — сбой сохранения и ограничения запроса", async (t) => {
  // Подготовка непустой истории на обычном IO
  const file = await fixture(t);
  const normal = await start(t, file);
  await normal.post("/api/calculate", { expression: "2+3" });
  // Сбой I/O на clear-history при непустой истории
  const io = { ...fs, rename: async () => { throw new Error("disk failure"); } };
  const client = await start(t, file, { io });
  const response = await client.post("/api/clear-history", {});
  assert.equal(response.status, 500);
  const failure = await response.json();
  assert.equal(failure.error.code, "HISTORY_IO_ERROR");
  // Неверный метод
  const method = await client.get("/api/clear-history");
  assert.equal(method.status, 405);
  assert.equal((await method.json()).error.code, "METHOD_NOT_ALLOWED");
  // Неверный JSON
  const bad = await client.raw("/api/clear-history", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert.equal((await bad.json()).error.code, "INVALID_REQUEST");
  // Origin: проверка только при наличии
  const foreign = await client.raw("/api/clear-history", { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://evil" }, body: "{}" });
  assert.equal(foreign.status, 400);
  assert.equal((await foreign.json()).error.code, "INVALID_REQUEST");
  // Большое тело
  const large = await client.post("/api/clear-history", JSON.parse(JSON.stringify({ a: "x".repeat(70000) })));
  assert.equal(large.status, 413);
});
test("HTTP: интерфейс и общий formatter доступны, история не раздаётся как файл", async (t) => {
  const client = await start(t, await fixture(t));
  const page = await client.get("/");
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(await page.text(), /Вычислить/);
  for (const path of ["/app.js", "/style.css", "/format.js"]) assert.equal((await client.get(path)).status, 200);
  assert.equal((await client.get("/data/history.json")).status, 404);
});
test("повреждённая история останавливает запуск без перезаписи", async (t) => {
  const historyFile = await fixture(t);
  await fs.writeFile(historyFile, "broken");
  await assert.rejects(createCalculatorServer({ historyFile }), { code: "HISTORY_INVALID" });
  assert.equal(await fs.readFile(historyFile, "utf8"), "broken");
});
