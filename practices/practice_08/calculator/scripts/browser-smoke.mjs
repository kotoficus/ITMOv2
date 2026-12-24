import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createCalculatorServer } from "../src/server.js";

if (typeof WebSocket !== "function") throw new Error("Браузерная проверка требует Node.js >=22.");
const chrome = process.env.CHROME_BIN ?? (process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome");
const temporary = await mkdtemp(join(tmpdir(), "practice05-browser-"));
const historyFile = join(temporary, "history.json");
let browser, socket, server;

async function startServer() {
  server = await createCalculatorServer({ historyFile });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}
async function closeServer() {
  if (!server) return;
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
}

try {
  let url = await startServer();
  browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run",
    "--no-default-browser-check", "--disable-background-networking",
    "--remote-debugging-port=0", `--user-data-dir=${join(temporary, "profile")}`, "about:blank"],
  { stdio: ["ignore", "ignore", "pipe"] });
  const endpoint = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Chrome не запустился за 15 секунд.")), 15000);
    browser.once("error", (error) => { clearTimeout(timeout); reject(error); });
    browser.once("exit", () => { clearTimeout(timeout); reject(new Error("Chrome завершился до подключения.")); });
    let output = "";
    browser.stderr.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const item = pending.get(message.id);
    if (item) {
      pending.delete(message.id);
      clearTimeout(item.timeout);
      if (message.error) item.reject(new Error(message.error.message));
      else item.resolve(message.result);
    }
  });
  function call(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const requestId = ++id;
      const timeout = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`Chrome timeout: ${method}`));
      }, 10000);
      pending.set(requestId, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id: requestId, method, params, sessionId }));
    });
  }
  const version = await call("Browser.getVersion");
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const page = (method, params = {}) => call(method, params, sessionId);
  await page("Page.enable");
  await page("Emulation.setDeviceMetricsOverride", { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
  async function evaluate(expression) {
    const response = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
    return response.result.value;
  }
  async function wait(expression) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (await evaluate(expression)) return;
      await delay(50);
    }
    throw new Error(`Не выполнено условие UI: ${expression}`);
  }
  const ready = () => wait(
    `location.origin === ${JSON.stringify(url)}
    && document.querySelector('#calculator')?.getAttribute('aria-busy') === 'false'
    && document.querySelector('#calculate')?.disabled === false`
  );
  const text = () => evaluate("document.querySelector('#result').textContent");
  const count = () => evaluate("document.querySelector('#history').children.length");
  async function submit(expression) {
    await evaluate(`document.querySelector('#expression').value=${JSON.stringify(expression)}; document.querySelector('form').requestSubmit()`);
    await ready();
  }
  await page("Page.navigate", { url });
  await ready();
  assert.equal(await count(), 0);
  // Очистка: отмена подтверждения не отправляет запрос и не меняет состояние
  assert.equal(await evaluate("document.querySelector('#clear').disabled"), true);
  await submit("2+3");
  assert.equal(await evaluate("document.querySelector('#clear').disabled"), false);
  // Перехват fetch, чтобы убедиться, что при отмене не было POST /api/clear-history
  await evaluate(`(function(){
    window.__calls = [];
    const orig = window.fetch; window.fetch = async (...args) => { window.__calls.push(args[0]); return orig(...args); };
  })()`);
  // Вызов подтверждения с Cancel
  await evaluate(`(function(){ window.confirm = () => false; document.querySelector('#clear').click(); })()`);
  await delay(50);
  assert.equal(await evaluate(`window.__calls.some(x => typeof x === 'string' ? x.endsWith('/api/clear-history') : x?.url?.endsWith('/api/clear-history'))`), false);
  assert.equal(await count(), 1);
  assert.equal(await text(), "5");
  // Подтвердить очистку программно и выполнить успешную очистку
  await evaluate(`window.confirm = () => true; document.querySelector('#clear').click()`);
  await ready();
  await evaluate(`delete window.confirm`);
  assert.equal(await count(), 0);
  assert.equal(await evaluate("document.querySelector('#empty').hidden"), false);
  assert.equal(await text(), "Пока нет вычислений");
  await submit("(2+3)*4");
  assert.equal(await text(), "20");
  await submit("(1+2i)*(3-4i)");
  assert.equal(await text(), "11 + 2i");
  assert.equal(await count(), 2);
  if (process.argv[2]) {
    const capture = await page("Page.captureScreenshot", { format: "png" });
    await writeFile(process.argv[2], Buffer.from(capture.data, "base64"));
  }
  await submit("1/(i-i)");
  assert.equal(await evaluate("document.querySelector('#error').textContent"), "Деление на ноль.");
  assert.deepEqual(await evaluate("[document.querySelector('#expression').selectionStart,document.querySelector('#expression').selectionEnd]"), [2, 7]);
  assert.equal(await count(), 2);
  await evaluate("document.querySelector('#undo').click()");
  await ready();
  assert.equal(await text(), "20");
  assert.equal(await count(), 1);
  await closeServer();
  url = await startServer();
  await page("Page.navigate", { url });
  await ready();
  assert.equal(await text(), "20");
  assert.equal(await count(), 1);
  // Подготовить ещё записи, затем проверить очистку и перезапуск
  await evaluate(`window.confirm = () => true; document.querySelector('#clear').click()`);
  await ready();
  await evaluate(`delete window.confirm`);
  assert.equal(await count(), 0);
  assert.equal(await evaluate("document.querySelector('#undo').disabled"), true);
  assert.deepEqual(JSON.parse(await readFile(historyFile, "utf8")), { version: 1, entries: [] });
  // Ошибка очистки: эмуляция сетевого сбоя — закрыть сервер ДО запроса
  await submit("2+3");
  // Подтвердим очистку и сразу разорвём соединение до запроса
  await evaluate(`window.confirm = () => true;`);
  await closeServer();
  await evaluate(`document.querySelector('#clear').click()`);
  // UI должен показать сетевую ошибку, история не изменилась
  await wait(`document.querySelector('#calculator').getAttribute('aria-busy') === 'false'`);
  assert.equal(await evaluate("document.querySelector('#error').textContent"), "Не удалось связаться с сервером.");
  assert.equal(await count(), 1);
  // Перезапуск и проверка, что состояние сохранялось на диске как до сбоя
  url = await startServer();
  await page("Page.navigate", { url });
  await ready();
  assert.equal(await count(), 1);
  await evaluate("document.querySelector('#undo').click()");
  await ready();
  assert.equal(await count(), 0);
  assert.equal(await evaluate("document.querySelector('#undo').disabled"), true);
  assert.deepEqual(JSON.parse(await readFile(historyFile, "utf8")), { version: 1, entries: [] });
  console.log(JSON.stringify({ browser: version.product, status: "PASS",
    checks: [
      "clear cancel doesn't send request",
      "clear success renders empty state",
      "real expression",
      "complex expression",
      "error selection",
      "history unchanged on error",
      "Undo",
      "server restart",
      "clear after restart",
      "network failure shows message and keeps history",
      "empty history persisted"
    ] }, null, 2));
} finally {
  socket?.close();
  if (browser && browser.exitCode === null) {
    browser.kill("SIGTERM");
    for (let attempt = 0; attempt < 20 && browser.exitCode === null; attempt += 1) await delay(100);
    if (browser.exitCode === null) browser.kill("SIGKILL");
  }
  await closeServer();
  await rm(temporary, { recursive: true, force: true });
}
