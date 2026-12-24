import { test as base, expect } from "@playwright/test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createCalculatorServer } from "../src/server.js";

// Каждый тест получает независимый настоящий сервер и временную историю.
// В тестах отдельных состояний ответы API подменяются через page.route.
const test = base.extend({
  app: async ({}, use) => {
    const dir = await mkdtemp(join(tmpdir(), "practice08-client-"));
    let server;
    try {
      server = await createCalculatorServer({ historyFile: join(dir, "history.json") });
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      await use("http://127.0.0.1:" + server.address().port);
    } finally {
      if (server?.listening) {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
      }
      await rm(dir, { recursive: true, force: true });
    }
  },
});

const entry = { expression: "(1+2i)*(3-4i)", value: {re:11,im:2} };
const success = { ok:true, value:entry.value, text:"11 + 2i", history:[entry] };
async function open(page, app) {
  await page.goto(app);
  await expect(page.getByRole("button", {name:"Вычислить"})).toBeEnabled();
}
async function submit(page, expression, keyboard = false) {
  const input = page.getByLabel("Математическое выражение");
  await input.fill(expression);
  if (keyboard) await input.press("Enter");
  else await page.getByRole("button", {name:"Вычислить"}).click();
}
async function capture(page, name) {
  if (!process.env.EVIDENCE_DIR) return;
  const dir = resolve(process.env.EVIDENCE_DIR);
  await mkdir(dir,{recursive:true});
  await page.screenshot({path:join(dir,name),fullPage:true,animations:"disabled"});
}
const json = (route, data, status = 200) =>
  route.fulfill({ status, contentType:"application/json", body:JSON.stringify(data) });

test("Компоненты и пустая история: поля, кнопки и пустой результат", async ({page, app}) => {
  await page.route("**/api/history", r => json(r, {ok:true,history:[]}));
  await open(page, app);
  await expect(page.getByRole("heading", {name:"Complex Calculator"})).toBeVisible();
  await expect(page.getByLabel("Математическое выражение")).toBeEditable();
  await expect(page.locator("#result")).toHaveText("Пока нет вычислений");
  await expect(page.getByText("История пока пуста")).toBeVisible();
  await expect(page.getByRole("button", {name:"Отменить последнее"})).toBeDisabled();
  await expect(page.getByRole("button", {name:"Очистить историю"})).toBeDisabled();
  await capture(page,"app_empty.png");
});

test("Полный сценарий с настоящим API: ввод, вычисление, история, Undo", async ({page, app}) => {
  await open(page, app);
  await submit(page, entry.expression, true);
  await expect(page.locator("#result")).toHaveText("11 + 2i");
  await expect(page.locator("#history li")).toHaveCount(1);
  await expect(page.locator("#history li")).toContainText(entry.expression);
  await expect(page.locator("#status")).toContainText("Результат сохранён");
  await capture(page,"app_success.png");
  await page.reload();
  await expect(page.locator("#result")).toHaveText("11 + 2i");
  await page.getByRole("button", {name:"Отменить последнее"}).click();
  await expect(page.locator("#result")).toHaveText("Пока нет вычислений");
  await expect(page.locator("#empty")).toBeVisible();
});

test("Валидация: обязательное поле без сетевого запроса", async ({page, app}) => {
  let requests = 0;
  await page.route("**/api/calculate", r => {
    requests++;
    return json(r, success);
  });
  await open(page, app);
  await submit(page, "   ", true);
  await expect(page.locator("#error")).toBeVisible();
  await expect(page.locator("#error")).toHaveText("Введите математическое выражение.");
  await expect(page.getByLabel("Математическое выражение")).toHaveAttribute("aria-invalid","true");
  expect(requests).toBe(0);
});

test("Некорректный ввод и исправление: контрактная ошибка и успешный ответ", async ({page, app}) => {
  const previous = {expression:"2+3",value:{re:5,im:0}};
  await page.route("**/api/history", r => json(r, {ok:true,history:[previous]}));
  let sent;
  await page.route("**/api/calculate", r => {
    sent = r.request().postDataJSON().expression;
    if (sent === "1/0") return json(r, {ok:false,error:{code:"DIVISION_BY_ZERO",message:"Деление на ноль.",span:{start:2,end:3}}},400);
    return json(r, {...success,history:[previous,entry]});
  });
  await open(page, app);
  await submit(page, "1/0");
  await expect(page.locator("#error")).toHaveText("Деление на ноль.");
  await expect(page.locator("#error")).toBeVisible();
  await expect(page.locator("#result")).toHaveText("5");
  await expect(page.locator("#expression")).toBeFocused();
  expect(await page.locator("#expression").evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([2,3]);
  await submit(page, entry.expression);
  await expect(page.locator("#error")).toBeHidden();
  await expect(page.locator("#result")).toHaveText("11 + 2i");
  expect(sent).toBe(entry.expression);
  await expect(page.locator("#history li")).toHaveCount(2);
});

test("Загрузка и защита: повторный Enter и submit не создают второй запрос", async ({page, app}) => {
  let calls = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/api/calculate", async r => {
    calls++;
    await gate;
    await json(r, success);
  });
  await open(page, app);
  try {
    await submit(page, entry.expression);
    await expect(page.locator("#spinner")).toBeVisible();
    await expect(page.locator("#calculator")).toHaveAttribute("aria-busy","true");
    await expect(page.locator("#calculate")).toBeDisabled();
    await expect(page.locator("#expression")).not.toBeEditable();
    await expect.poll(()=>calls).toBe(1);
    await capture(page,"app_loading.png");
    await page.locator("#expression").press("Enter");
    // Повторные события даже в обход disabled проверяют внутренний guard.
    await page.locator("#calculator").evaluate(form => {
      form.requestSubmit();
      form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));
    });
    expect(calls).toBe(1);
  } finally { release(); }
  await expect(page.locator("#result")).toHaveText("11 + 2i");
  await expect(page.locator("#history li")).toHaveCount(1);
  await expect(page.locator("#spinner")).toBeHidden();
  await expect(page.locator("#calculate")).toBeEnabled();
  expect(calls).toBe(1);
});

test("Сетевая ошибка: повторная попытка приводит к видимому результату", async ({page, app}) => {
  let calls = 0;
  await page.route("**/api/calculate", r => ++calls === 1 ? r.abort() : json(r,success));
  await open(page, app);
  await submit(page, entry.expression);
  await expect(page.locator("#error")).toHaveText("Не удалось связаться с сервером.");
  await expect(page.locator("#calculate")).toBeEnabled();
  await expect(page.locator("#history li")).toHaveCount(0);
  await page.getByRole("button",{name:"Вычислить"}).click();
  await expect(page.locator("#result")).toHaveText("11 + 2i");
  await expect(page.locator("#error")).toBeHidden();
  expect(calls).toBe(2);
});

test("Ошибка загрузки истории: восстановление через кнопку повторной попытки", async ({page, app}) => {
  let calls = 0;
  await page.route("**/api/history", r => ++calls === 1
    ? json(r, {ok:false,error:{code:"INTERNAL_ERROR",message:"Внутренняя ошибка сервиса.",span:null}},500)
    : json(r,{ok:true,history:[entry]}));
  await page.goto(app);
  await expect(page.locator("#error")).toContainText("Внутренняя ошибка");
  await expect(page.locator("#calculate")).toBeDisabled();
  await page.getByRole("button",{name:"Повторить загрузку истории"}).click();
  await expect(page.locator("#result")).toHaveText("11 + 2i");
  await expect(page.locator("#calculate")).toBeEnabled();
  expect(calls).toBe(2);
});

test("Диалог очистки: отмена и Escape не изменяют историю, подтверждение очищает", async ({page, app}) => {
  let calls = 0;
  await page.route("**/api/history", r=>json(r,{ok:true,history:[entry]}));
  await page.route("**/api/clear-history", r=>{
    calls++;
    return json(r,{ok:true,cleared:1,history:[],current:null});
  });
  await open(page, app);
  const clear = page.getByRole("button",{name:"Очистить историю"});
  const modal = page.getByRole("dialog",{name:"Очистить историю?"});
  await clear.click();
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("button",{name:"Отмена"})).toBeFocused();
  await capture(page,"app_dialog.png");
  await modal.getByRole("button",{name:"Отмена"}).click();
  await expect(modal).toBeHidden();
  await clear.click();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  expect(calls).toBe(0);
  await expect(page.locator("#history li")).toHaveCount(1);
  await clear.click();
  await modal.getByRole("button",{name:"Очистить",exact:true}).click();
  await expect(modal).toBeHidden();
  await expect(page.locator("#empty")).toBeVisible();
  await expect(page.locator("#result")).toHaveText("Пока нет вычислений");
  expect(calls).toBe(1);
});

test("Мобильный экран и клавиатура: нет горизонтальной прокрутки, виден фокус", async ({page, app}) => {
  await page.setViewportSize({width:375,height:812});
  await open(page, app);
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Математическое выражение")).toBeFocused();
  const focus = await page.locator("#expression").evaluate(e=>getComputedStyle(e).outlineStyle);
  expect(focus).not.toBe("none");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.type("2+3*4");
  await page.keyboard.press("Enter");
  await expect(page.locator("#result")).toHaveText("14");
  await capture(page,"app_mobile.png");
});

test("Настоящий API: ошибка деления на ноль и подтверждённая очистка", async ({page, app}) => {
  await open(page, app);
  await submit(page,"2+3");
  await expect(page.locator("#result")).toHaveText("5");
  await submit(page,"1/0");
  await expect(page.locator("#error")).toHaveText("Деление на ноль.");
  await expect(page.locator("#history li")).toHaveCount(1);
  await capture(page,"app_error.png");
  await page.getByRole("button",{name:"Очистить историю"}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Очистить",exact:true}).click();
  await expect(page.locator("#empty")).toBeVisible();
  await page.reload();
  await expect(page.locator("#empty")).toBeVisible();
});
