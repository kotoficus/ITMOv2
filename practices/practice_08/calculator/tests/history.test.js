import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { HistoryStore } from "../src/history.js";
import { CalculatorSession } from "../src/session.js";

async function fixture(t) {
  const dir = await fs.mkdtemp(join(tmpdir(), "practice05-history-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return join(dir, "history.json");
}

test("H01/H02: только успешные вычисления сохраняются и восстанавливаются", async (t) => {
  const file = await fixture(t);
  const store = await HistoryStore.open(file);
  const session = new CalculatorSession(store);
  await session.calculate(" 2+3 ");
  await session.calculate("i*i");
  const before = await fs.readFile(file, "utf8");
  assert.equal((await session.calculate("1/0")).error.code, "DIVISION_BY_ZERO");
  assert.equal(await fs.readFile(file, "utf8"), before);
  const expected = { version: 1, entries: [
    { expression: " 2+3 ", value: { re: 5, im: 0 } },
    { expression: "i*i", value: { re: -1, im: 0 } },
  ] };
  assert.deepEqual(JSON.parse(before), expected);
  assert.deepEqual((await HistoryStore.open(file)).snapshot(), expected);
});
test("H03: повторы сохраняются, выдача состояния не позволяет его изменить", async (t) => {
  const store = await HistoryStore.open(await fixture(t));
  const value = { re: 5, im: -0 };
  await store.append("2+3", value);
  value.re = 100;
  await store.append("2+3", { re: 5, im: 0 });
  const snapshot = store.snapshot();
  snapshot.entries[0].value.re = 200;
  snapshot.entries.length = 0;
  assert.equal(store.snapshot().entries.length, 2);
  assert.deepEqual(store.snapshot().entries[0].value, { re: 5, im: 0 });
});
test("H04/H05/H06: Undo удаляет последнюю успешную запись и переживает перезапуск", async (t) => {
  const file = await fixture(t);
  const session = new CalculatorSession(await HistoryStore.open(file));
  await session.calculate("2+3");
  await session.calculate("i*i");
  await session.calculate("1/0");
  const undone = await session.undo();
  assert.equal(undone.removed.expression, "i*i");
  assert.equal(undone.current.expression, "2+3");
  const restarted = new CalculatorSession(await HistoryStore.open(file));
  assert.equal(restarted.history().length, 1);
  assert.equal((await restarted.undo()).current, null);
  const before = await fs.readFile(file, "utf8");
  assert.deepEqual(await restarted.undo(), { ok: true, removed: null, history: [], current: null });
  assert.equal(await fs.readFile(file, "utf8"), before);
});
test("H06: пустой Undo не создаёт файл", async (t) => {
  const file = await fixture(t);
  await (await HistoryStore.open(file)).undo();
  await assert.rejects(fs.readFile(file), { code: "ENOENT" });
});
test("H07: повреждённый файл, версия и структура не перезаписываются", async (t) => {
  const file = await fixture(t);
  for (const invalid of ["{broken", "null", '{"version":2,"entries":[]}', '{"version":1,"entries":{}}', '{"version":1,"entries":[{"expression":"i","value":{"re":0}}]}', '{"version":1,"entries":[{"expression":"i","value":{"re":"0","im":1}}]}', '{"version":1,"entries":[{"expression":"i","value":{"re":1e999,"im":0}}]}']) {
    await fs.writeFile(file, invalid);
    await assert.rejects(HistoryStore.open(file), { code: "HISTORY_INVALID" });
    assert.equal(await fs.readFile(file, "utf8"), invalid);
  }
});
test("H08: сбои writeFile и rename не меняют память и старый JSON", async (t) => {
  const file = await fixture(t);
  const original = new CalculatorSession(await HistoryStore.open(file));
  await original.calculate("2+3");
  const before = await fs.readFile(file, "utf8");
  for (const method of ["writeFile", "rename"]) {
    let fail = true;
    const io = { ...fs, [method]: async (...args) => {
      if (fail) throw Object.assign(new Error("simulated disk failure"), { code: "EIO" });
      return fs[method](...args);
    } };
    const store = await HistoryStore.open(file, { io });
    const snapshot = store.snapshot();
    await assert.rejects(store.append("i", { re: 0, im: 1 }), { code: "HISTORY_IO_ERROR" });
    assert.deepEqual(store.snapshot(), snapshot);
    await assert.rejects(store.undo(), { code: "HISTORY_IO_ERROR" });
    assert.deepEqual(store.snapshot(), snapshot);
    assert.equal(await fs.readFile(file, "utf8"), before);
    assert.deepEqual(await fs.readdir(join(file, "..")), ["history.json"]);
    fail = false;
    await store.append("i", { re: 0, im: 1 });
    assert.equal(store.snapshot().entries.length, 2, "очередь восстанавливается после отказа");
    await fs.writeFile(file, before);
  }
});
test("H09: конкурентные операции одного экземпляра не теряют записи", async (t) => {
  const file = await fixture(t);
  const store = await HistoryStore.open(file);
  const pending = Array.from({ length: 20 }, (_, i) => store.append(String(i), { re: i, im: 0 }));
  pending.push(store.undo());
  await Promise.all(pending);
  assert.deepEqual(store.snapshot().entries.map((entry) => entry.value.re), Array.from({ length: 19 }, (_, i) => i));
  assert.deepEqual((await HistoryStore.open(file)).snapshot(), store.snapshot());
});
test("H10: clear очищает историю атомарно и идемпотентно, не пишет при пустой истории", async (t) => {
  const tmp = await fixture(t);
  const store = await HistoryStore.open(tmp);
  // Пустая история: clear не создаёт файла
  await store.clear();
  await assert.rejects(fs.readFile(tmp), { code: "ENOENT" });
  // Непустая история → clear атомарно очищает
  await store.append("a", { re: 1, im: 0 });
  await store.append("b", { re: 2, im: 0 });
  const state = await store.clear();
  assert.equal(state.cleared, 2);
  assert.deepEqual(store.snapshot().entries, []);
  // Идемпотентность: повторная очистка не пишет на диск
  const io = { ...fs, writeFile: async (...args) => fs.writeFile(...args) };
  const reopened = await HistoryStore.open(tmp, { io });
  const before = await fs.readFile(tmp, "utf8");
  await reopened.clear();
  assert.equal(await fs.readFile(tmp, "utf8"), before);
});
test("H11: clear при сбое I/O не меняет состояние и очередь остаётся работоспособной", async (t) => {
  const tmp = await fixture(t);
  // Сначала создаём историю на обычном IO
  const base = await HistoryStore.open(tmp);
  await base.append("a", { re: 1, im: 0 });
  const snapshot = base.snapshot();
  // Затем открываем стор с отказом rename и пробуем очистить
  const ioFail = { ...fs, rename: async () => { throw Object.assign(new Error("fail"), { code: "EIO" }); } };
  const failing = await HistoryStore.open(tmp, { io: ioFail });
  await assert.rejects(failing.clear(), { code: "HISTORY_IO_ERROR" });
  assert.deepEqual(failing.snapshot(), snapshot);
  // Очередь и файл остаются работоспособными на обычном IO
  const store2 = await HistoryStore.open(tmp);
  await store2.append("b", { re: 2, im: 0 });
  assert.equal(store2.snapshot().entries.length, 2);
});
test("ошибка чтения отличается от отсутствующего или повреждённого файла", async (t) => {
  const file = await fixture(t);
  await assert.rejects(HistoryStore.open(file, { io: { ...fs, readFile: async () => { throw Object.assign(new Error("denied"), { code: "EACCES" }); } } }), { code: "HISTORY_IO_ERROR" });
});
