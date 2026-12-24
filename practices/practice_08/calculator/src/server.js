import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { HistoryStore, HistoryError } from "./history.js";
import { CalculatorSession } from "./session.js";

const assets = new Map([
  ["/bootstrap.min.css", [new URL("../node_modules/bootstrap/dist/css/bootstrap.min.css", import.meta.url), "text/css"]],
  ["/", [new URL("../web/index.html", import.meta.url), "text/html"]],
  ["/app.js", [new URL("../web/app.js", import.meta.url), "text/javascript"]],
  ["/style.css", [new URL("../web/style.css", import.meta.url), "text/css"]],
  ["/format.js", [new URL("./format.js", import.meta.url), "text/javascript"]],
]);
const methods = new Map([["/api/history", "GET"], ["/api/calculate", "POST"], ["/api/undo", "POST"], ["/api/clear-history", "POST"]]);

class RequestError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function readJson(request) {
  if (request.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError("INVALID_REQUEST", "Ожидается JSON-запрос.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 65536) chunks.push(chunk);
  }
  if (size > 65536) throw new RequestError("REQUEST_TOO_LARGE", "Запрос превышает 64 KiB.", 413);
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new SyntaxError();
    return body;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new RequestError("INVALID_REQUEST", "Некорректный JSON-запрос.");
  }
}

function json(response, status, body, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  response.end(JSON.stringify(body));
}

export async function createCalculatorServer({ historyFile, io } = {}) {
  const file = historyFile ?? fileURLToPath(new URL("../data/history.json", import.meta.url));
  const session = new CalculatorSession(await HistoryStore.open(file, { io }));
  return createServer(async (request, response) => {
    try {
      const path = new URL(request.url, "http://127.0.0.1").pathname;
      if (methods.has(path)) {
        if (request.method !== methods.get(path)) {
          response.setHeader("Allow", methods.get(path));
          throw new RequestError("METHOD_NOT_ALLOWED", "Метод не поддерживается.", 405);
        }
        if (request.method === "POST" && request.headers.origin
            && request.headers.origin !== `http://${request.headers.host}`) {
          throw new RequestError("INVALID_REQUEST", "Запрос должен исходить из локального интерфейса.");
        }
        if (path === "/api/history") return json(response, 200, { ok: true, history: session.history() });
        const body = await readJson(request);
        if (path === "/api/undo") return json(response, 200, await session.undo());
        if (path === "/api/clear-history") return json(response, 200, await session.clear());
        if (!Object.hasOwn(body, "expression")) throw new RequestError("INVALID_REQUEST", "Нужно поле expression.");
        const result = await session.calculate(body.expression);
        return json(response, result.ok ? 200 : 400, result);
      }
      if (request.method === "GET" && assets.has(path)) {
        const [file, type] = assets.get(path);
        const contents = await readFile(file);
        response.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "X-Content-Type-Options": "nosniff" });
        return response.end(contents);
      }
      throw new RequestError("NOT_FOUND", "Страница не найдена.", 404);
    } catch (error) {
      const known = error instanceof RequestError || error instanceof HistoryError;
      json(response, error instanceof RequestError ? error.status : 500, { ok: false, error: {
        code: known ? error.code : "INTERNAL_ERROR",
        message: known ? error.message : "Внутренняя ошибка сервиса.", span: null,
      } });
    }
  });
}
