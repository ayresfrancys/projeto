// Cálculos de necessidade, alerta MISSING, edição de materiais e reposição.
import { $, cardsContainer, SCALE, partNumber, partNumberKey, partKey, stockKey, requirementStockUnits, lerQuantidade } from "./core.js";
import { worksheets, activeWorksheet } from "./state.js";
import { lotData } from "./cards.js";
import { sharedJobInventory, refreshStock } from "./stock.js";
import { updateLists } from "./catalogue.js";
import { highlightSharedProducts } from "./worksheets.js";
import { saveWork } from "./storage.js";

// Material requirements: aggregate production demand, independently of bag size
// and picking progress. Inventory is an imported snapshot, not a live balance.
export function collectMaterialRequirements(sheets) {
  const materials = new Map();
  const stockByPart = new Map();
  const lotLabels = new Map();
  let unassigned = 0;
  for (const sheet of sheets) {
    for (const product of sheet.products.values()) {
      const key = partNumberKey(product.part);
      if (!key) continue;
      if (!stockByPart.has(key)) stockByPart.set(key, new Map());
      const lots = stockByPart.get(key);
      for (const lot of product.lots || []) {
        const batch = partKey(lot.lot);
        if (!batch) continue;
        const labelKey = stockKey(product.part, lot.lot);
        if (!lotLabels.has(labelKey)) lotLabels.set(labelKey, lot.lot);
        const units = requirementStockUnits(lot.stock);
        const previous = lots.get(batch);
        if (units === null) {
          if (!lots.has(batch)) lots.set(batch, null);
        } else {
          lots.set(batch, previous == null ? units : Math.min(previous, units));
        }
      }
    }

    const rows = sheet === activeWorksheet ? [...cardsContainer.children] : sheet.rows;
    for (const row of rows) {
      const part = partNumber($(".part-input", row).value);
      const description = $(".desc-input", row).value.trim();
      const qtyInput = $(".qty-input", row);
      if (!part) {
        if (description || qtyInput.value.trim()) unassigned++;
        continue;
      }
      const key = partNumberKey(part);
      const qty = lerQuantidade(qtyInput);
      if (!materials.has(key)) {
        materials.set(key, { part, description, required: 0, invalid: false });
      }
      const material = materials.get(key);
      if (!material.description) material.description = description;
      if (qty.ok && Number.isSafeInteger(material.required + qty.units)) {
        material.required += qty.units;
      } else {
        material.invalid = true;
      }
    }
  }

  const result = [...materials.entries()].map(([key, material]) => {
    const lots = stockByPart.get(key) || new Map();
    let onHand = 0;
    let stockUnknown = !lots.size;
    for (const units of lots.values()) {
      if (units === null || !Number.isSafeInteger(onHand + units)) {
        stockUnknown = true;
      } else {
        onHand += units;
      }
    }
    const shortage = material.required - onHand;
    const status = material.invalid ? "VERIFY QTY"
      : stockUnknown && shortage > 0 ? "VERIFY STOCK"
      : shortage > 0 ? "MISSING" : "AVAILABLE";
    return {
      ...material,
      onHand,
      lots: [...lots].map(([batch, units]) => ({
        lot: lotLabels.get(stockKey(material.part, batch)) || batch,
        units,
      })),
      stockUnknown,
      shortage: material.invalid || (stockUnknown && shortage > 0)
        ? null : Math.max(0, shortage),
      status,
    };
  });

  const priority = { MISSING: 0, "VERIFY STOCK": 1, "VERIFY QTY": 1, AVAILABLE: 2 };
  result.sort((a, b) => priority[a.status] - priority[b.status] ||
    a.part.localeCompare(b.part, undefined, { numeric: true }));
  return { materials: result, unassigned };
}

// Allow deletion of MISSING directly from the input. Deleting any part of
// the suffix removes the complete annotation, never the material number.
function isMissingSuffixDeletion(base, value) {
  if (!base) return false;
  const raw = String(value).trim();
  if (raw.toUpperCase() === base.toUpperCase()) return true;
  if (!raw.toUpperCase().startsWith(base.toUpperCase())) return false;
  const suffix = raw.slice(base.length).trim().toUpperCase();
  if (raw.toUpperCase() === base.toUpperCase() + "MISSING") return true;
  if (!raw.toUpperCase().startsWith(base.toUpperCase() + " ")) return false;
  // Also recognize deleting a middle letter from the displayed suffix.
  let index = 0;
  for (const letter of "MISSING") if (letter === suffix[index]) index++;
  return suffix.length < "MISSING".length && index === suffix.length;
}
function clearMissingInput(row) {
  const input = $(".part-input", row);
  input.classList.remove("part-input-missing");
  input.removeAttribute("title");
  delete row.dataset.missingShownPart;
}
export function handlePartMissingEdit(row) {
  const input = $(".part-input", row);
  const base = row.dataset.missingShownPart;
  if (base && isMissingSuffixDeletion(base, input.value)) {
    const key = partNumberKey(base);
    // Material replenishment acknowledgement applies to the matching rows
    // in the already imported jobs, without changing the imported stock.
    for (const sheet of worksheets) {
      const rows = sheet === activeWorksheet ? [...cardsContainer.children] : sheet.rows;
      for (const other of rows) {
        const field = $(".part-input", other);
        if (other !== row && partNumberKey(field.value) !== key) continue;
        other.dataset.missingDismissedPart = key;
        field.value = other === row ? base : partNumber(field.value);
        clearMissingInput(other);
      }
    }
    input.value = base;
    row.dataset.missingDismissedPart = key;
    clearMissingInput(row);
    return;
  }
  if (base && partNumberKey(input.value) !== partNumberKey(base)) {
    const clean = partNumber(input.value);
    if (clean !== input.value.trim()) input.value = clean;
    clearMissingInput(row);
  }
  if (row.dataset.missingDismissedPart &&
      row.dataset.missingDismissedPart !== partNumberKey(input.value))
    delete row.dataset.missingDismissedPart;
}

// The input displays the status but calculations, labels and exports
// continue to use only the underlying Part Number.
function updateWorksheetMissingInputs(materials, all) {
  const missing = new Map(materials
    .filter((material) => material.status === "MISSING")
    .map((material) => [partNumberKey(material.part), material]));
  const scope = all ? "All imported worksheets" : "Current worksheet";
  for (const row of cardsContainer.children) {
    const input = $(".part-input", row);
    const part = partNumber(input.value);
    const key = partNumberKey(part);
    const material = missing.get(key);
    if (!material) {
      if (row.dataset.missingShownPart) input.value = part;
      clearMissingInput(row);
      // Clear acknowledgements only when the all-jobs view verifies resolution.
      if (all) delete row.dataset.missingDismissedPart;
      continue;
    }
    if (row.dataset.missingDismissedPart === key) continue;
    // Do not insert text mid-typing in a plain, focused Part input.
    if (document.activeElement === input && !row.dataset.missingShownPart) continue;
    const display = part + " MISSING";
    if (input.value !== display) input.value = display;
    row.dataset.missingShownPart = part;
    input.classList.add("part-input-missing");
    input.title = String(material.shortage / SCALE) + " KG/L missing — " + scope +
      ". Delete MISSING after replenishing.";
  }
}

// Material edits are shared by all jobs. Allocated batch identifiers are locked
// to preserve traceability; stock quantities can still be corrected or replenished.
function worksheetRows(sheet) {
  return sheet === activeWorksheet ? [...cardsContainer.children] : sheet.rows;
}

function materialEditDetails(part) {
  const key = partNumberKey(part);
  const lots = new Map();
  const { stock, used } = sharedJobInventory();
  for (const sheet of worksheets) {
    for (const product of sheet.products.values()) {
      if (partNumberKey(product.part) !== key) continue;
      for (const batch of product.lots || []) {
        const k = stockKey(part, batch.lot);
        if (!partKey(batch.lot) || lots.has(k)) continue;
        lots.set(k, { lot: batch.lot, units: stock.has(k) ? stock.get(k) : null,
          allocated: used.get(k) || 0 });
      }
    }
    for (const row of worksheetRows(sheet)) {
      if (partNumberKey($(".part-input", row).value) !== key) continue;
      for (const entry of lotData(row).entries) {
        const k = stockKey(part, entry.lot);
        if (!lots.has(k)) lots.set(k, { lot: entry.lot,
          units: stock.has(k) ? stock.get(k) : null, allocated: used.get(k) || 0 });
      }
    }
  }
  return [...lots.values()];
}

function validateMaterialEdit(oldPart, newPart, lots, previousLots) {
  const oldKey = partNumberKey(oldPart), newKey = partNumberKey(newPart);
  if (!newKey) return "Enter a Part Number.";
  if (newPart !== partNumber(newPart)) return "Enter the Part Number without MISSING.";
  if (newKey !== oldKey) {
    for (const sheet of worksheets) {
      if ([...sheet.products.values()].some((p) => partNumberKey(p.part) === newKey) ||
          worksheetRows(sheet).some((r) => partNumberKey($(".part-input", r).value) === newKey))
        return "That Part Number already exists.";
      if (worksheetRows(sheet).some((r) => partNumberKey($(".part-input", r).value) === oldKey &&
        $(".pick-checkbox", r).checked))
        return "The Part Number cannot be changed while a matching item is checked.";
    }
  }
  const seen = new Set();
  for (const entry of lots) {
    const key = partKey(entry.lot);
    if (!key) return "Enter a batch number for each stock quantity.";
    if (seen.has(key)) return "Duplicate batch number: " + entry.lot;
    seen.add(key);
    if (entry.stock !== "" && !/^\d+(?:\.\d{1,5})?$/.test(entry.stock))
      return "Enter a non-negative stock quantity with up to 5 decimal places.";
    if (entry.stock !== "" && requirementStockUnits(entry.stock) === null)
      return "Invalid stock quantity for batch " + entry.lot + ".";
  }
  for (const original of previousLots) {
    if (original.allocated > 0 && !seen.has(partKey(original.lot)))
      return "Batch " + original.lot + " already has allocations and cannot be removed or renamed.";
  }
  return "";
}

function applyMaterialEdit(oldPart, newPart, description, lots) {
  const oldKey = partNumberKey(oldPart);
  for (const sheet of worksheets) {
    const matches = worksheetRows(sheet).filter((row) =>
      partNumberKey($(".part-input", row).value) === oldKey);
    const productsForPart = [...sheet.products.values()].filter((p) =>
      partNumberKey(p.part) === oldKey);
    if (!matches.length && !productsForPart.length) continue;
    // A manually added material also needs a catalogue stock record.
    if (!productsForPart.length) {
      let key = "manual-" + newPart, n = 2;
      while (sheet.products.has(key)) key = "manual-" + newPart + "-" + n++;
      const p = { part: newPart, desc: description,
        qty: matches[0]?.dataset.baseQty || "", pack: "", comments: "", lots: [] };
      sheet.products.set(key, p);
      productsForPart.push(p);
    }
    for (const product of productsForPart) {
      product.part = newPart;
      product.desc = description;
      product.lots = lots.map((l) => ({ lot: l.lot, stock: l.stock }));
    }
    for (const row of matches) {
      $(".part-input", row).value = newPart;
      $(".desc-input", row).value = description;
      clearMissingInput(row);
      delete row.dataset.missingDismissedPart;
      $("datalist", row).replaceChildren(...lots.map((l) =>
        new Option("On hand: " + (l.stock === "" ? "Unknown" : l.stock), l.lot)));
      const stock = $(".catalog-stock", row);
      stock.replaceChildren(...lots.map((l) => {
        const node = document.createElement("div");
        node.textContent = (l.stock === "" ? "Unknown" : l.stock) + " (" + l.lot + ")";
        return node;
      }));
      stock.hidden = !lots.length;
    }
  }
}

let materialEditState = null;
function addMaterialEditBatch(entry = { lot: "", units: null, allocated: 0 }) {
  const row = document.createElement("div");
  row.className = "material-edit-lot";
  const lot = document.createElement("input");
  lot.type = "text";
  lot.placeholder = "Batch number";
  lot.value = entry.lot;
  lot.className = "material-edit-batch";
  lot.setAttribute("aria-label", "Lot / Batch");
  lot.readOnly = entry.allocated > 0;
  const stock = document.createElement("input");
  stock.type = "number";
  stock.min = "0";
  stock.step = "0.00001";
  stock.placeholder = "Unknown";
  stock.value = entry.units === null ? "" : String(entry.units / SCALE);
  stock.className = "material-edit-stock";
  stock.setAttribute("aria-label", "On Hand KG/L");
  const allocated = document.createElement("span");
  allocated.textContent = String(entry.allocated / SCALE);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "×";
  remove.setAttribute("aria-label", "Remove batch");
  remove.disabled = entry.allocated > 0;
  remove.addEventListener("click", () => row.remove());
  row.append(lot, stock, allocated, remove);
  $("#materialEditLots").append(row);
  return lot;
}

function openMaterialEdit(material) {
  const previousLots = materialEditDetails(material.part);
  materialEditState = { oldPart: material.part, previousLots };
  $("#materialEditPart").value = material.part;
  $("#materialEditDescription").value = material.description;
  $("#materialEditError").textContent = "";
  $("#materialEditLots").replaceChildren();
  for (const entry of previousLots) addMaterialEditBatch(entry);
  if (!previousLots.length) addMaterialEditBatch();
  $("#materialEditDialog").showModal();
}

export function renderMaterialRequirements() {
  const all = $("#requirementsScope").value === "all";
  const sheets = all ? worksheets : activeWorksheet ? [activeWorksheet] : [];
  const { materials, unassigned } = collectMaterialRequirements(sheets);
  updateWorksheetMissingInputs(materials, all);
  const count = (status) => materials.filter((m) => m.status === status).length;
  $("#requirementsCount").textContent = materials.length;
  $("#requirementsAvailable").textContent = count("AVAILABLE");
  $("#requirementsShortages").textContent = count("MISSING");
  $("#requirementsUnknown").textContent = materials.length - count("AVAILABLE") - count("MISSING");
  const scopeText = all
    ? sheets.length + " worksheet(s)"
    : activeWorksheet?.name || "No worksheet selected";
  $("#requirementsContext").textContent = scopeText +
    (unassigned ? " · " + unassigned + " line(s) missing a Part Number; not included." : "");

  const filter = $("#requirementsFilter").value;
  const visible = materials.filter((m) => filter === "all" ||
    (filter === "shortage" ? m.status === "MISSING" : m.status !== "AVAILABLE"));
  const body = $("#requirementsBody");
  const fmt = (units) => (units / SCALE).toFixed(5).replace(/\.?0+$/, "") || "0";
  const rows = visible.map((m) => {
    const row = document.createElement("tr");
    row.dataset.status = m.status;
    const availableText = m.stockUnknown
      ? (m.onHand ? "≥ " + fmt(m.onHand) : "Unknown")
      : fmt(m.onHand);
    for (const value of [
      m.part,
      m.description || "—",
      m.invalid ? (m.required ? "≥ " + fmt(m.required) + " (verify)" : "Unknown") : fmt(m.required),
      availableText,
      m.lots.length ? m.lots.map((l) => l.lot + " (" +
        (l.units === null ? "Unknown" : fmt(l.units)) + ")").join("\n") : "—",
      m.shortage === null ? "—" : fmt(m.shortage),
      m.status,
    ]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    const actions = document.createElement("td");
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "material-edit-button";
    edit.textContent = "EDIT";
    edit.setAttribute("aria-label", "Edit material " + m.part);
    edit.addEventListener("click", () => openMaterialEdit(m));
    actions.append(edit);
    row.append(actions);
    return row;
  });
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 8;
    cell.className = "requirements-empty";
    cell.textContent = !sheets.length
      ? "Import a worksheet to view material requirements."
      : !materials.length ? "No material lines in this selection."
      : "No materials match this filter.";
    row.append(cell);
    rows.push(row);
  }
  body.replaceChildren(...rows);
}

let requirementsQueued = false;
export function queueMaterialRequirements() {
  if (requirementsQueued) return;
  requirementsQueued = true;
  queueMicrotask(() => {
    requirementsQueued = false;
    renderMaterialRequirements();
  });
}

export function initRequirements() {
  $("#materialEditAddLot").addEventListener("click", () => addMaterialEditBatch().focus());
  $("#materialEditCancel").addEventListener("click", () => $("#materialEditDialog").close());
  $("#materialEditDialog").addEventListener("close", () => { materialEditState = null; });
  $("#materialEditForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!materialEditState) return;
    const { oldPart, previousLots } = materialEditState;
    const newPart = $("#materialEditPart").value.trim();
    const description = $("#materialEditDescription").value.trim();
    const lots = [...$("#materialEditLots").children].map((row) => ({
      lot: $(".material-edit-batch", row).value.trim(),
      stock: $(".material-edit-stock", row).value.trim(),
    })).filter((entry) => entry.lot || entry.stock !== "");
    const error = validateMaterialEdit(oldPart, newPart, lots, previousLots);
    if (error) { $("#materialEditError").textContent = error; return; }
    applyMaterialEdit(oldPart, newPart, description, lots);
    updateLists();
    highlightSharedProducts();
    refreshStock();
    renderMaterialRequirements();
    saveWork();
    $("#materialEditDialog").close();
  });
  // Update after existing worksheet, mix, import, reset and editing handlers.
  document.addEventListener("input", queueMaterialRequirements);
  document.addEventListener("change", queueMaterialRequirements);
  document.addEventListener("click", queueMaterialRequirements);
  new MutationObserver(queueMaterialRequirements).observe(cardsContainer, { childList: true });
  renderMaterialRequirements();
}
