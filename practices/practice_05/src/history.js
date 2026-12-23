import * as fs from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";

export class HistoryError extends Error {
  constructor(code, cause) {
    super(code === "HISTORY_INVALID"
      ? "Файл истории повреждён или имеет неподдерживаемый формат."
      : "Не удалось прочитать или сохранить историю.", { cause });
    this.name = "HistoryError";
    this.code = code;
  }
}

function hasKeys(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function validate(state) {
  const valid = hasKeys(state, ["version", "entries"]) && state.version === 1
    && Array.isArray(state.entries) && state.entries.every((entry) =>
      hasKeys(entry, ["expression", "value"]) && typeof entry.expression === "string"
      && hasKeys(entry.value, ["re", "im"])
      && Number.isFinite(entry.value.re) && Number.isFinite(entry.value.im));
  if (!valid) throw new HistoryError("HISTORY_INVALID");
  return { version: 1, entries: state.entries.map(({ expression, value }) => ({
    expression, value: { re: value.re === 0 ? 0 : value.re, im: value.im === 0 ? 0 : value.im },
  })) };
}

export class HistoryStore {
  #state = { version: 1, entries: [] };
  #queue = Promise.resolve();
  #file;
  #io;

  constructor(file, io) {
    this.#file = resolve(file);
    this.#io = io;
  }

  static async open(file, { io = fs } = {}) {
    const store = new HistoryStore(file, io);
    let contents;
    try {
      contents = await io.readFile(store.#file, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return store;
      throw new HistoryError("HISTORY_IO_ERROR", error);
    }
    try {
      store.#state = validate(JSON.parse(contents));
    } catch (error) {
      if (error instanceof HistoryError) throw error;
      throw new HistoryError("HISTORY_INVALID", error);
    }
    return store;
  }

  snapshot() {
    return structuredClone(this.#state);
  }

  append(expression, value) {
    const entry = validate({ version: 1, entries: [{ expression, value }] }).entries[0];
    return this.#change((entries) => ({ entries: [...entries, entry], removed: null }));
  }

  undo() {
    return this.#change((entries) => entries.length
      ? { entries: entries.slice(0, -1), removed: entries.at(-1) }
      : { entries, removed: null });
  }

  clear() {
    // Полная очистка: меняем состояние только если оно непустое, чтобы избежать лишней записи на диск
    return this.#change((entries) => entries.length
      ? { entries: [], removed: null, cleared: entries.length }
      : { entries, removed: null, cleared: 0 });
  }

  #change(update) {
    const operation = this.#queue.then(async () => {
      const result = update(this.#state.entries);
      const { entries, removed } = result;
      if (entries !== this.#state.entries) {
        const state = { version: 1, entries };
        await this.#save(state);
        this.#state = state;
      }
      // Прокидываем вспомогательные поля (например, cleared) через общий механизм ответа
      const rest = { ...result };
      delete rest.entries;
      delete rest.removed;
      return { ...this.snapshot(), removed: structuredClone(removed), ...rest };
    });
    // A failed operation must not poison later transactions.
    this.#queue = operation.catch(() => {});
    return operation;
  }

  async #save(state) {
    const temporary = `${this.#file}.${randomUUID()}.tmp`;
    try {
      await this.#io.mkdir(dirname(this.#file), { recursive: true });
      await this.#io.writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { flag: "wx", mode: 0o600 });
      await this.#io.rename(temporary, this.#file);
    } catch (error) {
      await this.#io.unlink(temporary).catch(() => {});
      throw new HistoryError("HISTORY_IO_ERROR", error);
    }
  }
}
