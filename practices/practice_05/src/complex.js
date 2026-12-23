import { CalculationError, finite } from "./errors.js";

export function complex(re, im = 0) {
  return { re: finite(re), im: finite(im) };
}

export function add(a, b) {
  return complex(a.re + b.re, a.im + b.im);
}

export function subtract(a, b) {
  return complex(a.re - b.re, a.im - b.im);
}

export function multiply(a, b) {
  const ac = finite(a.re * b.re);
  const bd = finite(a.im * b.im);
  const ad = finite(a.re * b.im);
  const bc = finite(a.im * b.re);
  return complex(ac - bd, ad + bc);
}

export function divide(a, b) {
  const scale = Math.max(Math.abs(b.re), Math.abs(b.im));
  if (scale === 0) throw new CalculationError("DIVISION_BY_ZERO");
  // Scale the denominator to avoid squaring huge or subnormal components.
  const c = b.re / scale;
  const d = b.im / scale;
  const q = c * c + d * d;
  const re = finite(a.re / scale);
  const im = finite(a.im / scale);
  return complex(
    finite(finite(re * c) + finite(im * d)) / q,
    finite(finite(im * c) - finite(re * d)) / q,
  );
}
