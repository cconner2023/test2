const FORMULA_START = /^[=+\-@\t\r]/
const PLAIN_NUMBER = /^-\d+(\.\d+)?$/

export function neutralizeCsvFormula(value: string): string {
  return FORMULA_START.test(value) && !PLAIN_NUMBER.test(value) ? `'${value}` : value
}

export function restoreCsvFormula(value: string): string {
  return value.length > 1 && value[0] === "'" && FORMULA_START.test(value.slice(1)) && !PLAIN_NUMBER.test(value.slice(1))
    ? value.slice(1)
    : value
}

export function csvCell(raw: string): string {
  const value = neutralizeCsvFormula(raw)
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}
