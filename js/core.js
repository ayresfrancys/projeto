// DOM, quantidade em unidades inteiras e normalização de identificadores.

export const $ = (selector, root = document) => root.querySelector(selector);
export const cardsContainer = $("#cardsContainer");
export const SCALE = 100000;
// MISSING is an editable display suffix, not part of the material identifier.
export function partNumber(value) {
  return String(value ?? "").trim().replace(/\s+MISSING$/i, "").trim();
}
export function partNumberKey(value) {
  return partNumber(value).toUpperCase();
} 

export function lerQuantidade(input) {
  const raw = input.value.trim();
  if (!raw) return { ok: false, error: "Required field" };
  const number = Number(raw);
  if (
    !Number.isFinite(number) ||
    number <= 0 ||
    !/^\d+(?:\.\d{1,5})?$/.test(raw)
  ) {
    return {
      ok: false,
      error: "Enter a positive number with up to 5 decimal places",
    };
  }
  const units = Math.round(number * SCALE);
  if (!Number.isSafeInteger(units) || units <= 0)
    return { ok: false, error: "Value exceeds the supported range" };
  return { ok: true, units };
}

export const partKey = (value) => String(value).trim().toUpperCase();

export function stockKey(part, lot) {
  return JSON.stringify([partNumberKey(part), partKey(lot)]);
}

export function requirementStockUnits(value) {
  const raw = String(value ?? "").trim().replace(/,/g, "");
  const number = Number(raw);
  const units = Math.round(number * SCALE);
  return raw && Number.isFinite(number) && number >= 0 &&
    Number.isSafeInteger(units) ? units : null;
}
