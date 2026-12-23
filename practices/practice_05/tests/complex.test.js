import test from "node:test";
import assert from "node:assert/strict";
import { complex, add, subtract, multiply, divide } from "../src/complex.js";
import { formatComplex } from "../src/format.js";

test("четыре операции над комплексными значениями без парсера", () => {
  const a = Object.freeze({ re: 1, im: 2 });
  const b = Object.freeze({ re: 3, im: -4 });
  assert.deepEqual(add(a, b), { re: 4, im: -2 });
  assert.deepEqual(subtract(a, b), { re: -2, im: 6 });
  assert.deepEqual(multiply(a, b), { re: 11, im: 2 });
  assert.deepEqual(divide(a, b), { re: -0.2, im: 0.4 });
});
test("частное восстанавливает числитель, включая разные знаки и масштабы", () => {
  for (const b of [complex(3, -4), complex(0, 5), complex(-8, 2), complex(1e200, 1e200), complex(1e-200, 1e-200)]) {
    const a = complex(2, -3);
    const back = multiply(divide(a, b), b);
    assert.ok(Math.abs(back.re - a.re) < 1e-12);
    assert.ok(Math.abs(back.im - a.im) < 1e-12);
  }
});
test("только точный комплексный ноль запрещён в делителе", () => {
  assert.throws(() => divide(complex(1), complex(0, -0)), { code: "DIVISION_BY_ZERO" });
  assert.deepEqual(divide(complex(1), complex(1e-200)), complex(1e200));
});
test("компоненты конечны, -0 нормализован", () => {
  assert.deepEqual(complex(-0, -0), { re: 0, im: 0 });
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.throws(() => complex(value), { code: "NUMERIC_OVERFLOW" });
  }
  assert.throws(() => multiply(complex(1e200), complex(1e200)), { code: "NUMERIC_OVERFLOW" });
});
test("вся таблица форматирования контракта", () => {
  for (const [re, im, text] of [[0, 0, "0"], [5, 0, "5"], [0, 1, "i"], [0, -1, "-i"], [0, 2, "2i"], [0, -2, "-2i"], [3, 1, "3 + i"], [3, -2, "3 - 2i"], [-0.2, 0.4, "-0.2 + 0.4i"], [0, 1e-15, "1e-15i"]]) {
    assert.equal(formatComplex({ re, im }), text);
  }
});
