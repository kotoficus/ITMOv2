import { CalculationError } from "./errors.js";
import { lex } from "./lexer.js";
import { parse } from "./parser.js";
import { evaluate } from "./evaluator.js";
import { formatComplex } from "./format.js";

export function calculate(expression) {
  try {
    if (typeof expression !== "string") throw new CalculationError("INVALID_INPUT");
    if (/^[ \t\r\n]*$/.test(expression)) {
      throw new CalculationError("EMPTY_EXPRESSION", { start: 0, end: expression.length });
    }
    const value = evaluate(parse(lex(expression)));
    return { ok: true, value, text: formatComplex(value) };
  } catch (error) {
    if (!(error instanceof CalculationError)) throw error;
    return { ok: false, error: { code: error.code, message: error.message, span: error.span } };
  }
}
