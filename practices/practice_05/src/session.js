import { calculate } from "./expression.js";

export class CalculatorSession {
  #store;

  constructor(store) {
    this.#store = store;
  }

  history() {
    return this.#store.snapshot().entries;
  }

  async calculate(expression) {
    const result = calculate(expression);
    if (!result.ok) return result;
    const state = await this.#store.append(expression, result.value);
    return { ...result, history: state.entries };
  }

  async undo() {
    const state = await this.#store.undo();
    return { ok: true, removed: state.removed, history: state.entries, current: state.entries.at(-1) ?? null };
  }

  async clear() {
    const state = await this.#store.clear();
    return { ok: true, cleared: state.cleared ?? 0, history: state.entries, current: null };
  }
}
