import { formatComplex } from "/format.js";

const form = document.querySelector("#calculator");
const input = document.querySelector("#expression");
const result = document.querySelector("#result");
const error = document.querySelector("#error");
const list = document.querySelector("#history");
const empty = document.querySelector("#empty");
const undo = document.querySelector("#undo");
const clearBtn = document.querySelector("#clear");
const submit = document.querySelector("#calculate");
let entries = [];
let busy = false;

function controls() {
  submit.disabled = busy;
  undo.disabled = busy || entries.length === 0;
  if (clearBtn) clearBtn.disabled = busy || entries.length === 0;
  input.readOnly = busy;
  form.setAttribute("aria-busy", String(busy));
}

function render(history) {
  entries = history;
  list.replaceChildren();
  for (const entry of entries) {
    const item = document.createElement("li");
    item.textContent = `${entry.expression} = ${formatComplex(entry.value)}`;
    list.append(item);
  }
  empty.hidden = entries.length !== 0;
  result.textContent = entries.length ? formatComplex(entries.at(-1).value) : "Пока нет вычислений";
  controls();
}

async function request(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw data.error ?? new Error("Ошибка запроса.");
  return data;
}

async function action(run) {
  if (busy) return;
  busy = true;
  error.hidden = true;
  input.removeAttribute("aria-invalid");
  controls();
  try {
    await run();
  } catch (failure) {
    // Показываем сообщение сервера при контрактной ошибке; для сетевых/неожиданных — дефолтное
    const message = (failure && typeof failure === "object" && "code" in failure && typeof failure.message === "string")
      ? failure.message : "Не удалось связаться с сервером.";
    error.textContent = message;
    error.hidden = false;
    if (failure.span) {
      input.setAttribute("aria-invalid", "true");
      input.focus();
      input.setSelectionRange(failure.span.start, failure.span.end);
    }
  } finally {
    busy = false;
    controls();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  action(async () => {
    const data = await request("/api/calculate", { expression: input.value });
    render(data.history);
    result.textContent = data.text;
  });
});
undo.addEventListener("click", () => action(async () => render((await request("/api/undo", {})).history)));
if (clearBtn) {
  clearBtn.addEventListener("click", () => {
    // Нативное подтверждение, отмена не запускает запрос и не меняет UI
    const ok = window.confirm("Очистить всю историю? Это действие необратимо.");
    if (!ok) return;
    action(async () => {
      const data = await request("/api/clear-history", {});
      render(data.history);
    });
  });
}
action(async () => render((await request("/api/history")).history));
