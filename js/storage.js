// Persistência e restauração de planilhas no localStorage.
import { $, cardsContainer, partNumber } from "./core.js";
import { worksheets, activeWorksheet, setBulkImport } from "./state.js";
import { criarNovoCard, addLot, updateLots, updateCheckEligibility, calcularCard, dadosCard } from "./cards.js";
import { getDetails } from "./production.js";
import { activateWorksheet } from "./worksheets.js";

const SAVE_KEY = "bag-calculator-worksheets-v3";
const rowFields = [
  "part-input",
  "desc-input",
  "qty-input",
  "pack-size-input",
  "comments-input",
  "rack-location-input",
];
export function serializeRow(r) {
  return {
    baseQty: r.dataset.baseQty ?? $(".qty-input", r).value,
    fields: rowFields.map((k) => k === "part-input"
      ? partNumber($("." + k, r).value) : $("." + k, r).value),
    missingDismissedPart: r.dataset.missingDismissedPart || "",
    lots: [...r.querySelectorAll(".lot-row")].map((l) => [
      $(".lot-input", l).value,
      $(".lot-qty", l).value,
      l.dataset.autoQty === "true",
    ]),
    stock: [...$(".catalog-stock", r).children].map((x) => x.textContent),
    options: [...$("datalist", r).options].map((o) => [o.text, o.value]),
    manualPack: r.dataset.manualPack,
    checked: $(".pick-checkbox", r).checked,
  };
}
function restoreRow(d) {
  const r = criarNovoCard();
  rowFields.forEach((k, i) => ($("." + k, r).value = d.fields[i] || ""));
  r.dataset.baseQty = d.baseQty ?? d.fields[2] ?? "";
  if (d.missingDismissedPart) r.dataset.missingDismissedPart = d.missingDismissedPart;
  $(".lot-rows", r).replaceChildren();
  for (const [lot, qty, autoQty] of d.lots) {
    const l = addLot(r);
    $(".lot-input", l).value = lot;
    $(".lot-qty", l).value = qty;
    if (autoQty) l.dataset.autoQty = "true";
  }
  if (!$(".lot-row", r)) addLot(r);
  for (const t of d.stock || []) {
    const el = document.createElement("div");
    el.textContent = t;
    $(".catalog-stock", r).append(el);
  }
  $(".catalog-stock", r).hidden = !d.stock?.length;
  for (const [t, v] of d.options || [])
    $("datalist", r).append(new Option(t, v));
  if (d.manualPack) r.dataset.manualPack = d.manualPack;
  updateLots(r);
  updateCheckEligibility(r);
  $(".pick-checkbox", r).checked =
    !!d.checked && !$(".pick-checkbox", r).disabled;
  calcularCard(r);
  return r;
}
export function saveWork() {
  try {
    if (activeWorksheet) {
      activeWorksheet.rows = [...cardsContainer.children];
      activeWorksheet.details = getDetails();
    }
    localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({
        active: worksheets.indexOf(activeWorksheet),
        sheets: worksheets.map((s) => ({
          name: s.name,
          details: s.details,
          products: [...s.products],
          rows: s.rows.filter((r) => dadosCard(r).hasAny).map(serializeRow),
        })),
      }),
    );
    $("#saveStatus").textContent = "Saved on this device";
  } catch (e) {
    $("#saveStatus").textContent =
      "Save failed — export your lists before closing.";
  }
}
let saveTimer;
function queueSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveWork, 250);
}

export function initStorage() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (saved?.sheets?.length) {
      setBulkImport(true);
      for (const s of saved.sheets)
        worksheets.push({
          ...s,
          products: new Map(s.products),
          rows: s.rows.map(restoreRow),
        });
      setBulkImport(false);
      activateWorksheet(worksheets[saved.active] || worksheets[0]);
    }
  } catch (e) {
    setBulkImport(false);
    $("#saveStatus").textContent = "Could not restore saved lists.";
  }
  document.addEventListener("input", queueSave);
  document.addEventListener("change", queueSave);
  document.addEventListener("click", queueSave);
  new MutationObserver(queueSave).observe(cardsContainer, { childList: true });
  window.addEventListener("pagehide", saveWork);
}
