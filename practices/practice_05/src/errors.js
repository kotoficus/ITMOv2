const messages = Object.freeze({
  INVALID_INPUT: "Выражение должно быть строкой.",
  EMPTY_EXPRESSION: "Введите выражение.",
  SYNTAX_ERROR: "Некорректное выражение.",
  DIVISION_BY_ZERO: "Деление на ноль.",
  NUMERIC_OVERFLOW: "Число выходит за допустимый диапазон.",
});

export class CalculationError extends Error {
  constructor(code, span = null) {
    super(messages[code]);
    this.name = "CalculationError";
    this.code = code;
    this.span = span;
  }
}

export function finite(value) {
  if (!Number.isFinite(value)) throw new CalculationError("NUMERIC_OVERFLOW");
  return value === 0 ? 0 : value;
}
