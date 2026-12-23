import { CalculationError } from "./errors.js";

const symbols = Object.freeze({
  "+": "PLUS", "-": "MINUS", "*": "STAR", "/": "SLASH",
  "(": "LPAREN", ")": "RPAREN", i: "I",
});

export function lex(source) {
  const number = /(?:\d+(?:\.\d*)?|\.\d+)/y;
  const tokens = [];
  let offset = 0;
  while (offset < source.length) {
    if (/[ \t\r\n]/.test(source[offset])) {
      offset += 1;
      continue;
    }
    number.lastIndex = offset;
    const match = number.exec(source);
    const start = offset;
    if (match) {
      offset += match[0].length;
      tokens.push({ type: "NUMBER", lexeme: match[0], span: { start, end: offset } });
    } else if (Object.hasOwn(symbols, source[offset])) {
      const lexeme = source[offset++];
      tokens.push({ type: symbols[lexeme], lexeme, span: { start, end: offset } });
    } else {
      const length = source.codePointAt(offset) > 0xffff ? 2 : 1;
      throw new CalculationError("SYNTAX_ERROR", { start, end: start + length });
    }
  }
  tokens.push({ type: "EOF", lexeme: "", span: { start: offset, end: offset } });
  return tokens;
}
