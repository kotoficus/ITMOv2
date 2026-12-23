export function formatComplex({ re, im }) {
  if (im === 0) return String(re === 0 ? 0 : re);
  const coefficient = Math.abs(im) === 1 ? "" : String(Math.abs(im));
  const imaginary = `${coefficient}i`;
  if (re === 0) return `${im < 0 ? "-" : ""}${imaginary}`;
  return `${re} ${im < 0 ? "-" : "+"} ${imaginary}`;
}
