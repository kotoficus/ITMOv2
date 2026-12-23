import { CalculationError } from "./errors.js";

const priority = { "+": 1, "-": 1, "*": 2, "/": 2 };

export function parse(tokens) {
  const values = [];
  const operators = [];
  let expectingOperand = true;
  const fail = (token) => { throw new CalculationError("SYNTAX_ERROR", token.span); };

  function reduce() {
    const token = operators.pop();
    const right = values.pop();
    if (token.unary) {
      values.push({ type: "Unary", operator: token.lexeme, operand: right,
        span: { start: token.span.start, end: right.span.end } });
    } else {
      const left = values.pop();
      values.push({ type: "Binary", operator: token.lexeme, left, right,
        span: { start: left.span.start, end: right.span.end } });
    }
  }

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type === "EOF") {
      if (expectingOperand) fail(token);
      while (operators.length) {
        if (operators.at(-1).type === "LPAREN") fail(token);
        reduce();
      }
      return values[0];
    }
    if (expectingOperand) {
      if (token.type === "PLUS" || token.type === "MINUS") {
        operators.push({ ...token, unary: true });
      } else if (token.type === "LPAREN") {
        operators.push(token);
      } else if (token.type === "NUMBER" || token.type === "I") {
        const coefficient = token.type === "I" ? "1" : token.lexeme;
        const suffix = token.type === "NUMBER" && tokens[index + 1].type === "I";
        const end = suffix ? tokens[++index].span.end : token.span.end;
        values.push({ type: "Literal", kind: token.type === "I" || suffix ? "imaginary" : "real",
          coefficient, span: { start: token.span.start, end } });
        expectingOperand = false;
      } else {
        fail(token);
      }
    } else if (token.type === "RPAREN") {
      while (operators.length && operators.at(-1).type !== "LPAREN") reduce();
      if (!operators.length) fail(token);
      const opening = operators.pop();
      values.push({ type: "Group", expression: values.pop(),
        span: { start: opening.span.start, end: token.span.end } });
    } else if (Object.hasOwn(priority, token.lexeme)) {
      while (operators.length && operators.at(-1).type !== "LPAREN"
          && (operators.at(-1).unary || priority[operators.at(-1).lexeme] >= priority[token.lexeme])) {
        reduce();
      }
      operators.push(token);
      expectingOperand = true;
    } else {
      fail(token);
    }
  }
  throw new TypeError("Token stream must end with EOF");
}
