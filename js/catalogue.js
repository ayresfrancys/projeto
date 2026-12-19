// Leitura CSV/Excel, catálogo de materiais, preenchimento e importação de produtos.
import { $, cardsContainer, SCALE, partNumber, partNumberKey, lerQuantidade, requirementStockUnits } from "./core.js";
import { products, worksheets, bulkImport, setBulkImport } from "./state.js";
import { setBaseQuantity, addLot, updateLots, updateCheckEligibility, calcularCard, dadosCard, criarNovoCard, assegurarCardVazio, ordenarCardsPorQuantidade, atualizarResumo } from "./cards.js";
import { refreshPickState } from "./rack.js";
import { requestWorksheetName, suggestWorksheetName, cloneWorksheetProducts, activateWorksheet, highlightSharedProducts } from "./worksheets.js";
import { saveWork } from "./storage.js";

// Product catalogue: preserve batch identifiers as text and continuation rows.
export function parseDelimited(text) {
  text = text.replace(/^\uFEFF/, "");
  const delimiter = text.split(/\r?\n/, 1)[0].includes(";")
    ? ";"
    : text.split(/\r?\n/, 1)[0].includes("\t")
      ? "\t"
      : ",";
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (!quoted && (c === "\n" || c === "\r")) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (quoted) throw Error("Unclosed CSV quotation");
  row.push(cell);
  rows.push(row);
  return rows;
}
// Normalize numeric pack sizes without changing the product or batch identifiers.
export function normalizeImportedPack(raw) {
  let value = String(raw ?? "").trim();
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(value))
    value = value.replace(/,/g, "");
  else if (/^\d+,\d+$/.test(value))
    value = value.replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(value)) return "";
  if (value.includes(".")) value = value.replace(/0+$/, "").replace(/\.$/, "");
  const qty = lerQuantidade({ value });
  return qty.ok ? String(qty.units / SCALE) : "";
}

function fillImportedPack(card, raw) {
  const value = normalizeImportedPack(raw);
  if (!value) return false;
  $(".pack-size-input", card).value = value;
  // This flag means a valid pack is present, whether imported or typed manually.
  card.dataset.manualPack = "true";
  return true;
}

export function packForExistingRow(card, catalogue) {
  const part = partNumberKey($(".part-input", card).value);
  if (!part || $(".pack-size-input", card).value.trim() ||
      card.dataset.manualPack === "true") return false;
  let candidates = [...catalogue.values()].filter((p) => partNumberKey(p.part) === part);
  const desc = $(".desc-input", card).value.trim().toUpperCase();
  const byDescription = candidates.filter((p) => String(p.desc).trim().toUpperCase() === desc);
  if (desc && byDescription.length) candidates = byDescription;
  const base = Number(card.dataset.baseQty);
  const byBase = candidates.filter((p) => Number(p.qty) === base);
  if (base > 0 && byBase.length) candidates = byBase;
  const packs = new Set(candidates.map((p) => normalizeImportedPack(p.pack)).filter(Boolean));
  return packs.size === 1 && fillImportedPack(card, [...packs][0]);
}

export function importRows(rows) {
  const norm = (v) => String(v ?? "").trim();
  const header = rows.findIndex(
    (r) =>
      r.some((v) => norm(v).toLowerCase() === "part") &&
      r.some((v) => norm(v).toLowerCase() === "description"),
  );
  if (header < 0) throw Error("Part and Description columns are required");
  const keys = rows[header].map((v) => norm(v).toLowerCase());
  const result = new Map();
  let current;
  let sequence = 0;
  for (const row of rows.slice(header + 1)) {
    const get = (k) => norm(row[keys.indexOf(k)]);
    const part = get("part");
    if (part) {
      current = {
        part,
        desc: get("description"),
        qty: get("qty (kg/l)").replace(/,/g, ""),
        pack: normalizeImportedPack(get("pack size") ||
          get("pack size (kg/l)") || get("pack size (kg)") || get("pack size (l)")),
        comments: get("comments"),
        lots: [],
      };
      result.set(String(++sequence), current);
    }
    const lot = get("lot/batch");
    if (current && lot) {
      const existing = current.lots.find((x) =>
        x.lot.trim().toUpperCase() === lot.toUpperCase());
      const stock = get("on hand");
      if (!existing) current.lots.push({ lot, stock });
      else {
        const previous = requirementStockUnits(existing.stock);
        const incoming = requirementStockUnits(stock);
        if (incoming !== null && (previous === null || incoming < previous))
          existing.stock = stock;
      }
    }
  }
  if (!result.size) throw Error("No products found");
  return result;
}
export function updateLists() {
  $("#catalogParts").replaceChildren(
    ...Array.from(products.values(), (p) => new Option(p.desc, p.part)),
  );
  $("#catalogDescriptions").replaceChildren(
    ...Array.from(products.values(), (p) => new Option(p.part, p.desc)),
  );
  $("#catalogStatus").textContent = `${products.size} products available.`;
}
function applyProduct(card, p) {
  $(".part-input", card).value = p.part;
  $(".desc-input", card).value = p.desc;
  setBaseQuantity(card, p.qty);
  $(".pack-size-input", card).value = "";
  delete card.dataset.manualLot;
  delete card.dataset.manualPack;
  fillImportedPack(card, p.pack);
  $(".lot-rows", card).replaceChildren();
  addLot(card);
  $("datalist", card).replaceChildren(
    ...p.lots.map((x) => new Option(`On hand: ${x.stock}`, x.lot)),
  );
  $(".catalog-stock", card).hidden = !p.lots.length;
  $(".catalog-stock", card).replaceChildren(
    ...p.lots.map((x) => {
      const line = document.createElement("div");
      line.textContent = `${x.stock} (${x.lot})`;
      return line;
    }),
  );
  $(".comments-input", card).value = p.comments || "";
  $(".rack-location-input", card).value = "";
  $(".pick-checkbox", card).checked = false;
  updateLots(card);
  updateCheckEligibility(card);
  calcularCard(card);
  if (!bulkImport) refreshPickState();
}

export function initCatalogueEvents() {
  $("#catalogFile").addEventListener("change", async (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    e.target.disabled = true;
    const errors = [];
    try {
      for (const file of files) {
        try {
          let rows;
          if (/\.xlsx?$/i.test(file.name)) {
            if (!window.XLSX)
              throw Error(
                "Excel reader unavailable. Connect to internet or export as CSV.",
              );
            const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
            rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], {
              header: 1,
              raw: false,
              defval: "",
            });
          } else rows = parseDelimited(await file.text());
          const imported = importRows(rows);
          const base = file.name.replace(/\.[^.]+$/, "");
          const setup = await requestWorksheetName({
            initial: suggestWorksheetName(base),
            source: file.name,
          });
          if (setup === null) continue; // Cancel skips this file, not the remaining files.
          const { names, totalMixes } = setup;
          for (const name of names) {
            const sheet = {
              name,
              products: cloneWorksheetProducts(imported),
              rows: [],
              details: { totalMixes },
            };
            worksheets.push(sheet);
            activateWorksheet(sheet);
            $("#importAll").click();
          }
          saveWork();
        } catch (err) {
          errors.push(file.name + ": " + err.message);
        }
      }
      if (errors.length) $("#catalogStatus").textContent = errors.join(" | ");
    } finally {
      e.target.value = "";
      e.target.disabled = false;
    }
  });
  cardsContainer.addEventListener("change", (e) => {
    if (!e.target.matches(".part-input,.desc-input")) return;
    const card = e.target.closest(".item-card");
    const value = (e.target.matches(".part-input")
      ? partNumber(e.target.value) : e.target.value.trim()).toLowerCase();
    const matches = Array.from(products.values()).filter(
      (p) =>
        (e.target.matches(".part-input") ? p.part : p.desc).toLowerCase() ===
        value,
    );
    if (matches.length === 1) {
      const p = matches[0];
      const other = e.target.matches(".part-input")
        ? $(".desc-input", card)
        : $(".part-input", card);
      if (!other.value.trim())
        other.value = e.target.matches(".part-input") ? p.desc : p.part;
      if (!$(".qty-input", card).value) setBaseQuantity(card, p.qty);
      packForExistingRow(card, products);
      calcularCard(card);
      updateCheckEligibility(card);
    }
  });
  $("#importAll").addEventListener("click", () => {
    if (!products.size) return;
    if ([...cardsContainer.children].some((c) => dadosCard(c).hasAny)) {
      alert(
        "This list already contains items. Reset it before reloading the source.",
      );
      return;
    }
    setBulkImport(true);
    try {
      const fragment = document.createDocumentFragment();
      for (const p of products.values()) {
        const card = criarNovoCard();
        applyProduct(card, p);
        fragment.append(card);
      }
      cardsContainer.replaceChildren(fragment);
    } finally {
      setBulkImport(false);
    }
    assegurarCardVazio();
    ordenarCardsPorQuantidade();
    atualizarResumo();
    refreshPickState();
    highlightSharedProducts();
  });
}
