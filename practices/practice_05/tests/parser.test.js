import test from "node:test";
import assert from "node:assert/strict";
import { lex } from "../src/lexer.js";
import { parse } from "../src/parser.js";
import { evaluate } from "../src/evaluator.js";

test("лексер сохраняет токены и позиции исходного ввода", () => {
  assert.deepEqual(lex(" 2i + .5").map(({ type, span }) => [type, span]), [
    ["NUMBER", { start: 1, end: 2 }], ["I", { start: 2, end: 3 }],
    ["PLUS", { start: 4, end: 5 }], ["NUMBER", { start: 6, end: 8 }],
    ["EOF", { start: 8, end: 8 }],
  ]);
});
test("AST выражает приоритет и левую ассоциативность", () => {
  const tree = parse(lex("2+3*4"));
  assert.equal(tree.operator, "+");
  assert.equal(tree.right.operator, "*");
  assert.equal(tree.left.coefficient, "2");
  const division = parse(lex("8/4/2"));
  assert.equal(division.left.operator, "/");
});
test("парсер не выполняет арифметику и сохраняет диапазон скобок", () => {
  const tree = parse(lex("1/(i-i)"));
  assert.equal(tree.right.type, "Group");
  assert.deepEqual(tree.right.span, { start: 2, end: 7 });
  assert.throws(() => evaluate(tree), { code: "DIVISION_BY_ZERO", span: { start: 2, end: 7 } });
  assert.equal(parse(lex("9".repeat(400))).coefficient.length, 400);
});
test("вычислитель работает с готовым деревом, не меняя его", () => {
  const tree = parse(lex("(1+2i)*i"));
  const before = structuredClone(tree);
  assert.deepEqual(evaluate(tree), { re: -2, im: 1 });
  assert.deepEqual(tree, before);
});
