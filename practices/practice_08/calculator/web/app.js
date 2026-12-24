import { formatComplex } from "/format.js";

const $ = id => document.getElementById(id);
const form = $("calculator");
const input = $("expression");
const error = $("error");
const dialog = $("clear-dialog");
let entries = [];
let busy = false;
let loaded = false;
let inputError = false;

function plural(n) {
  const last = n % 10, tens = n % 100;
  return last === 1 && tens !== 11 ? "запись"
    : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? "записи" : "записей";
}

function controls() {
  $("calculate").disabled = busy || !loaded;
  $("undo").disabled = busy || !loaded || entries.length === 0;
  $("clear").disabled = busy || !loaded || entries.length === 0;
  $("retry-history").disabled = busy;
  input.readOnly = busy || !loaded;
  form.setAttribute("aria-busy", String(busy));
  $("spinner").hidden = !busy;
  $("button-label").textContent = busy ? "Подождите…" : "Вычислить";
}

function status(message, success = false) {
  $("status").textContent = message;
  $("status").classList.toggle("success", success);
}

function clearError() {
  error.hidden = true;
  error.textContent = "";
  input.removeAttribute("aria-invalid");
  inputError = false;
}

function displayError(message, invalid = false) {
  error.textContent = message;
  error.hidden = false;
  inputError = invalid;
  if (invalid) input.setAttribute("aria-invalid", "true");
}

function render(history, text) {
  entries = history;
  const list = $("history");
  list.replaceChildren();
  for (const entry of [...entries].reverse()) {
    const item = document.createElement("li");
    const expression = document.createElement("span");
    const value = document.createElement("span");
    expression.className = "expr";
    expression.textContent = entry.expression;
    value.className = "val";
    value.textContent = formatComplex(entry.value);
    item.append(expression, value);
    list.append(item);
  }
  $("count").textContent = entries.length + " " + plural(entries.length);
  $("empty").hidden = entries.length !== 0;
  $("result").textContent = entries.length
    ? text ?? formatComplex(entries.at(-1).value) : "Пока нет вычислений";
  $("result").classList.toggle("empty", entries.length === 0);
  controls();
}

async function request(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw data.error ?? new Error("Ошибка ответа");
  return data;
}

const pendingMessages = {
  load: "Загружается история…",
  calculate: "Выполняется запрос к серверу…",
  undo: "Отменяется последнее вычисление…",
  clear: "Очищается история…",
};

async function action(kind, run) {
  // Устанавливается синхронно до первого await: защищает даже от
  // повторного submit события, а не только от двойного клика.
  if (busy) return;
  busy = true;
  clearError();
  $("retry-history").hidden = true;
  status(pendingMessages[kind]);
  controls();
  let focusSpan = null;
  try {
    await run();
  } catch (failure) {
    const contract = failure && typeof failure === "object"
      && typeof failure.code === "string" && typeof failure.message === "string";
    const span = contract && failure.span;
    const validSpan = span && Number.isInteger(span.start) && Number.isInteger(span.end);
    const invalid = kind === "calculate" && !!validSpan;
    displayError(contract ? failure.message : "Не удалось связаться с сервером.", invalid);
    if (invalid) focusSpan = span;
    if (kind === "load") {
      loaded = false;
      $("retry-history").hidden = false;
      $("result").textContent = "История недоступна";
      status("Повторите загрузку истории.");
    } else {
      status("Предыдущий результат сохранён. Исправьте данные или повторите попытку.");
    }
  } finally {
    busy = false;
    controls();
    if (focusSpan) {
      input.focus();
      input.setSelectionRange(focusSpan.start, focusSpan.end);
    }
  }
}

function load() {
  return action("load", async () => {
    const data = await request("/api/history");
    loaded = true;
    render(data.history);
    status("Введите выражение и нажмите «Вычислить».");
  });
}

form.addEventListener("submit", event => {
  event.preventDefault();
  if (busy || !loaded) return;
  if (!input.value.trim()) {
    clearError();
    displayError("Введите математическое выражение.", true);
    status("Необходимо заполнить поле.");
    input.focus();
    return;
  }
  const expression = input.value;
  action("calculate", async () => {
    const data = await request("/api/calculate", { expression });
    render(data.history, data.text);
    status("Вычисление завершено. Результат сохранён в истории.", true);
  });
});

input.addEventListener("input", () => {
  if (inputError) {
    clearError();
    status("Введите выражение и нажмите «Вычислить».");
  }
});

$("retry-history").addEventListener("click", load);
$("undo").addEventListener("click", () => {
  if (busy || !loaded || !entries.length) return;
  action("undo", async () => {
    render((await request("/api/undo", {})).history);
    status("Последняя запись удалена.", true);
  });
});
$("clear").addEventListener("click", () => {
  if (busy || !loaded || !entries.length) return;
  dialog.showModal();
});
$("cancel").addEventListener("click", () => dialog.close());
$("confirm").addEventListener("click", () => {
  if (busy || !loaded) return;
  dialog.close();
  action("clear", async () => {
    render((await request("/api/clear-history", {})).history);
    status("История очищена.", true);
  });
});
load();
