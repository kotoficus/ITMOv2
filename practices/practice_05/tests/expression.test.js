import test from "node:test";
import assert from "node:assert/strict";
import { calculate } from "../src/expression.js";

const examples = [
  ["A01", "2+3*4", 14, 0], ["A02", "(2+3)*4", 20, 0],
  ["A03", "8/4/2", 1, 0], ["A04", "-(2+3)*4", -20, 0],
  ["A05", " 1.5 + .5 ", 2, 0], ["A06", "2*(3+(4-1))", 12, 0],
  ["A07", "i*i", -1, 0], ["A08", "(1+2i)+(3-4i)", 4, -2],
  ["A09", "(1+2i)-(3-4i)", -2, 6], ["A10", "(1+2i)*(3-4i)", 11, 2],
  ["A11", "(1+2i)/(3-4i)", -0.2, 0.4], ["A12", "-i+2i", 0, 1],
  ["A13", "2+3*i", 2, 3], ["A14", "1/i", 0, -1],
];
for (const [id, expression, re, im] of examples) {
  test(`${id}: ${expression}`, () => {
    const result = calculate(expression);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(Object.keys(result).sort(), ["ok", "text", "value"]);
    for (const [key, expected] of [["re", re], ["im", im]]) {
      assert.ok(Math.abs(result.value[key] - expected) <= 1e-12 * Math.max(1, Math.abs(expected)));
    }
  });
}

const errors = [
  ["E01", null, "INVALID_INPUT", null],
  ["E02", "   ", "EMPTY_EXPRESSION", { start: 0, end: 3 }],
  ["E03", "2+", "SYNTAX_ERROR", { start: 2, end: 2 }],
  ["E04", "(2+3", "SYNTAX_ERROR", { start: 4, end: 4 }],
  ["E05", "2 3", "SYNTAX_ERROR", { start: 2, end: 3 }],
  ["E06", "2^3", "SYNTAX_ERROR", { start: 1, end: 2 }],
  ["E07", "1/0", "DIVISION_BY_ZERO", { start: 2, end: 3 }],
  ["E08", "1/(i-i)", "DIVISION_BY_ZERO", { start: 2, end: 7 }],
  ["E09", "9".repeat(400), "NUMERIC_OVERFLOW", { start: 0, end: 400 }],
  ["E10", "1/0+", "SYNTAX_ERROR", { start: 4, end: 4 }],
];
for (const [id, input, code, span] of errors) {
  test(`${id}: ${code}`, () => {
    const result = calculate(input);
    assert.equal(result.ok, false);
    assert.deepEqual(Object.keys(result).sort(), ["error", "ok"]);
    assert.equal(result.error.code, code);
    assert.deepEqual(result.error.span, span);
    assert.equal(typeof result.error.message, "string");
  });
}
test("E11: отказ не влияет на следующий вызов", () => {
  calculate("1/0");
  assert.deepEqual(calculate("2+2"), { ok: true, value: { re: 4, im: 0 }, text: "4" });
});

test("уна́рные знаки, дроби и коэффициент i", () => {
  for (const [input, re, im] of [["1+-2", -1, 0], ["1++2", 3, 0], ["--i", 0, 1], ["2 i", 0, 2], ["2.", 2, 0], ["\t.5\n+ .5", 1, 0]]) {
    assert.deepEqual(calculate(input).value, { re, im });
  }
});
test("неподдерживаемая грамматика отклоняется без исполнения кода", () => {
  for (const input of ["2(3+4)", "(1+i)(1-i)", "ii", "i2", "1**2", "1,5", "1e2", "I", "()", "2)", "process.exit()", "globalThis.x=1"]) {
    assert.equal(calculate(input).error.code, "SYNTAX_ERROR", input);
  }
});
test("нестроковые значения и точное пустое выражение", () => {
  for (const input of [undefined, 2, {}, [], new String("2"), Symbol("x")]) {
    assert.equal(calculate(input).error.code, "INVALID_INPUT");
  }
  assert.deepEqual(calculate("").error.span, { start: 0, end: 0 });
});
test("позиции относятся к исходной строке, в том числе UTF-16", () => {
  assert.deepEqual(calculate(" 2+ ").error.span, { start: 4, end: 4 });
  assert.deepEqual(calculate("2+😀").error.span, { start: 2, end: 4 });
  assert.deepEqual(calculate("1/0+2/0").error.span, { start: 2, end: 3 });
});
test("приоритет лексической ошибки над вычислением", () => {
  assert.equal(calculate("1/0+^").error.code, "SYNTAX_ERROR");
});
test("форматирование результата и нормализация -0", () => {
  for (const [input, text] of [["-0", "0"], ["i", "i"], ["-i", "-i"], ["-2i", "-2i"], ["3+i", "3 + i"], ["3-2i", "3 - 2i"]]) {
    const result = calculate(input);
    assert.equal(result.text, text);
    assert.equal(Object.is(result.value.re, -0), false);
    assert.equal(Object.is(result.value.im, -0), false);
  }
});
test("малое ненулевое значение не считается нулём", () => {
  assert.equal(calculate("1/0.0000000000001").value.re, 1e13);
});
test("переполнение промежуточного вычисления возвращает ошибку", () => {
  assert.equal(calculate(`${"9".repeat(200)}*${"9".repeat(200)}`).error.code, "NUMERIC_OVERFLOW");
});

test("глубокие скобки, длинные цепочки знаков и операций не переполняют стек", () => {
  for (const [input, re] of [
    ["(".repeat(3000) + "1" + ")".repeat(3000), 1],
    ["-".repeat(5000) + "1", 1],
    [Array(5000).fill("1").join("+"), 5000],
  ]) assert.deepEqual(calculate(input).value, { re, im: 0 });
});
