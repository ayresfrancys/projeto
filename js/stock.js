// Estoque compartilhado, alocação por lote e passagem para o próximo job.
import { $, cardsContainer, SCALE, partNumber, partNumberKey, partKey, stockKey, requirementStockUnits, lerQuantidade } from "./core.js";
import { worksheets, activeWorksheet } from "./state.js";
import { lotData, addLot, updateLots, updateCheckEligibility, calcularCard } from "./cards.js";
import { refreshPickState, cardRackLocation } from "./rack.js";
import { activateWorksheet } from "./worksheets.js";
import { saveWork } from "./storage.js";

// Stock is derived from the imported snapshot, never decremented in storage.
// Allocations are previews until the operator checks the item.
export function sharedJobInventory(exclude = null) {
  const stock = new Map(), used = new Map();
  for (const sheet of worksheets) {
    for (const product of sheet.products.values()) {
      for (const lot of product.lots || []) {
        const units = requirementStockUnits(lot.stock);
        if (!partKey(lot.lot) || units === null) continue;
        const k = stockKey(product.part, lot.lot);
        stock.set(k, stock.has(k) ? Math.min(stock.get(k), units) : units);
      }
    }
    const rows = sheet === activeWorksheet ? [...cardsContainer.children] : sheet.rows;
    for (const row of rows) {
      if (row === exclude) continue;
      for (const entry of lotData(row).entries) {
        const k = stockKey($(".part-input", row).value, entry.lot);
        used.set(k, (used.get(k) || 0) + entry.units);
      }
    }
  }
  return { stock, used };
}
export function suggestBatchQuantity(required, otherTotal, available) {
  const remaining = Math.max(0, required - otherTotal);
  return available === null ? remaining : Math.min(remaining, Math.max(0, available));
}

export function autoFillBatchQuantity(card, row, allowUnknown = false) {
  if (!row) return;
  const field = $(".lot-qty", row);
  // Never overwrite a quantity the operator has manually entered.
  if (field.value.trim() && row.dataset.autoQty !== "true") return;
  const part = partNumber($(".part-input", card).value);
  const batch = $(".lot-input", row).value.trim();
  const required = lerQuantidade($(".qty-input", card));
  const clear = () => {
    field.value = "";
    field.removeAttribute("title");
    delete row.dataset.autoQty;
  };
  if (!part || !batch || !required.ok) { clear(); return; }

  const { stock, used } = sharedJobInventory(card);
  const k = stockKey(part, batch);
  const known = stock.has(k);
  if (!known && !allowUnknown) { clear(); return; }

  let otherTotal = 0, sameBatchTotal = 0;
  for (const other of card.querySelectorAll(".lot-row")) {
    if (other === row) continue;
    const otherBatch = $(".lot-input", other).value.trim();
    const q = lerQuantidade($(".lot-qty", other));
    if (!otherBatch || !q.ok) continue;
    otherTotal += q.units;
    if (stockKey(part, otherBatch) === k) sameBatchTotal += q.units;
  }
  const available = known
    ? stock.get(k) - (used.get(k) || 0) - sameBatchTotal
    : null;
  const units = suggestBatchQuantity(required.units, otherTotal, available);
  if (units <= 0) { clear(); return; }
  field.value = String(units / SCALE);
  row.dataset.autoQty = "true";
  field.title = known
    ? "Suggested quantity based on the remaining demand and batch stock. Verify before checking."
    : "Suggested remaining demand only — stock unknown. Verify actual batch stock before checking.";
}

export function canCheckSharedStock(card) {
  const part = $(".part-input", card).value;
  const { stock, used } = sharedJobInventory();
  return lotData(card).entries.every((entry) => {
    const k = stockKey(part, entry.lot);
    return !stock.has(k) || (used.get(k) || 0) <= stock.get(k);
  });
}

// Pre-fill only batches used in the previous job, within known remaining stock.
// Unknown or insufficient stock is left for the operator to resolve manually.
export function planNextJobLots(part, sourceLots, required, stock, used) {
  let remaining = required;
  const entries = [], unknownLots = [], seen = new Set();
  for (const source of sourceLots) {
    const k = stockKey(part, source.lot);
    if (seen.has(k)) continue;
    seen.add(k);
    if (!stock.has(k)) {
      unknownLots.push(source.lot);
      continue;
    }
    const available = Math.max(0, stock.get(k) - (used.get(k) || 0));
    const units = Math.min(remaining, available);
    if (units > 0) entries.push({ lot: source.lot, units });
    remaining -= units;
    if (!remaining) break;
  }
  if (remaining > 0)
    entries.push({ lot: unknownLots[0] || "", units: null });
  return { entries, remaining };
}
export function showAutoNextStatus(message) {
  const status = $("#autoNextStatus");
  status.textContent = message;
  status.hidden = !message;
}
function findNextJobItem(currentSheet, part) {
  const from = worksheets.indexOf(currentSheet);
  if (from < 0) return null;
  for (let offset = 1; offset < worksheets.length; offset++) {
    const sheet = worksheets[(from + offset) % worksheets.length];
    const card = sheet.rows.find((row) =>
      partNumberKey($(".part-input", row).value) === part &&
      !$(".pick-checkbox", row).checked);
    if (card) return { sheet, card };
  }
  return null;
}
export function advanceToNextJob(source) {
  const part = partNumberKey($(".part-input", source).value);
  if (!part || !$(".pick-checkbox", source).checked) return;
  const next = findNextJobItem(activeWorksheet, part);
  if (!next) {
    showAutoNextStatus("");
    return;
  }
  const previous = activeWorksheet.name;
  const sourceLots = lotData(source).entries;
  const sourcePack = $(".pack-size-input", source).value;
  const sourceRack = cardRackLocation(source);
  const target = next.card;

  activateWorksheet(next.sheet);
  const pack = $(".pack-size-input", target);
  if (!pack.value.trim() && sourcePack) {
    pack.value = sourcePack;
    // Auto-filled pack is eligible, but the operator still confirms the item manually.
    target.dataset.manualPack = "true";
  }
  const rack = $(".rack-location-input", target);
  if (!rack.value.trim() && sourceRack) rack.value = sourceRack;
  const alreadyEntered = [...target.querySelectorAll(".lot-row")].some((row) =>
    $(".lot-input", row).value.trim() || $(".lot-qty", row).value.trim());
  const qty = lerQuantidade($(".qty-input", target));
  if (!alreadyEntered && qty.ok) {
    const { stock, used } = sharedJobInventory(target);
    const plan = planNextJobLots(part, sourceLots, qty.units, stock, used);
    $(".lot-rows", target).replaceChildren();
    for (const entry of plan.entries) {
      const row = addLot(target);
      $(".lot-input", row).value = entry.lot;
      $(".lot-qty", row).value = entry.units === null ? "" : String(entry.units / SCALE);
      if (entry.units !== null) row.dataset.autoQty = "true";
    }
    if (!$(".lot-row", target)) addLot(target);
  }
  $(".pick-checkbox", target).checked = false;
  updateLots(target);
  updateCheckEligibility(target);
  calcularCard(target);
  refreshPickState();
  refreshStock();
  for (const row of cardsContainer.children)
    row.classList.toggle("pick-current", row === target);
  const ready = !$(".pick-checkbox", target).disabled;
  showAutoNextStatus(next.sheet.name + " · " + part + " — " +
    (ready ? "Details ready from " + previous + ". Verify and check manually."
      : "Details copied from " + previous + ". Complete or review lot quantities before checking."));
  const focus = ready ? $(".pick-checkbox", target) :
    [...target.querySelectorAll(".lot-row")].map((row) => $(".lot-qty", row)).find((el) => !el.value) ||
    $(".pack-size-input", target);
  focus.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  saveWork();
}

export function refreshStock() {
  if (!activeWorksheet) return;
  const key = stockKey;
  const { stock, used } = sharedJobInventory();
  const rows = [...cardsContainer.children];
  const fmt = (n) => String(n / SCALE);
  for (const r of rows) {
    const part = $(".part-input", r).value,
      d = lotData(r);
    const lots = new Map();
    for (const p of activeWorksheet.products.values())
      if (partNumberKey(p.part) === partNumberKey(part))
        for (const l of p.lots) lots.set(partKey(l.lot), l.lot);
    for (const e of d.entries) lots.set(partKey(e.lot), e.lot);
    const box = $(".catalog-stock", r);
    // Keep original stock text intact for legacy serialization.
    box.hidden = true;
    let view = $(".stock-live", r);
    if (!view) {
      view = document.createElement("div");
      view.className = "stock-live";
      box.after(view);
    }
    const lines = [];
    let available = 0,
      unknown = false,
      shortage = 0;
    for (const lot of lots.values()) {
      const k = key(part, lot),
        initial = stock.get(k),
        consumed = used.get(k) || 0;
      const line = document.createElement("div");
      if (initial === undefined) {
        unknown = true;
        line.textContent = lot + ": STOCK UNKNOWN";
        line.className = "stock-warning";
      } else {
        const remaining = Math.max(0, initial - consumed);
        available += remaining;
        shortage += Math.max(0, consumed - initial);
        // Hide depleted batches; keep genuine over-allocation warnings visible.
        if (consumed > initial) {
          line.className = "stock-warning";
          line.textContent = lot + " · REPLENISH " + fmt(consumed - initial) + " KG/L";
        } else if (!remaining) {
          continue;
        } else {
          line.textContent = fmt(remaining) + " (" + lot + ")";
        }
      }
      lines.push(line);
    }
    const missing = d.qty.ok ? Math.max(0, d.qty.units - d.total) : 0;
    if (lots.size && !unknown && missing > available) {
      const line = document.createElement("div");
      line.className = "stock-warning";
      line.textContent =
        "REPLENISH REQUIRED — " + fmt(missing - available) + " KG/L";
      lines.push(line);
    }
    view.replaceChildren(...lines);
    view.hidden = !lines.length;
    const check = $(".pick-checkbox", r);
    if (
      d.entries.some((e) => {
        const k = key(part, e.lot);
        return stock.has(k) && (used.get(k) || 0) > stock.get(k);
      }) &&
      !check.checked
    ) {
      check.disabled = true;
      check.title = "Insufficient batch stock — replenish or change allocation";
    } else if (!check.checked) updateCheckEligibility(r);
  }
}
// Run after the existing handlers, including worksheet switching and restoration.
let stockQueued = false;
function queueStock() {
  if (stockQueued) return;
  stockQueued = true;
  queueMicrotask(() => {
    stockQueued = false;
    refreshStock();
  });
}

export function initStock() {
  document.addEventListener("input", queueStock);
  document.addEventListener("change", queueStock);
  document.addEventListener("click", queueStock);
  new MutationObserver(queueStock).observe(cardsContainer, { childList: true });
  queueStock();
}
