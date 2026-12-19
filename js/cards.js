// Linhas de produtos, quantidade por mix, lotes e cálculos de sacos.
import { $, cardsContainer, SCALE, partNumber, lerQuantidade } from "./core.js";
import { bulkImport, setBulkImport } from "./state.js";
import { processPickCheck, refreshPickState } from "./rack.js";

let cardCounter = 0;

export function mixCount() {
  const n = Number($("#totalMixes").value);
  return Number.isSafeInteger(n) && n > 0 ? n : 1;
}
export function setBaseQuantity(card, raw) {
  card.dataset.baseQty = String(raw ?? "");
  const input = $(".qty-input", card);
  const q = Number(card.dataset.baseQty);
  const baseUnits = Math.round(q * mixCount() * SCALE);
  const units = baseUnits;
  input.value =
    q > 0 && Number.isSafeInteger(units) && units > 0
      ? String(units / SCALE)
      : "";
  input.title =
    "Quantity per mix: " + card.dataset.baseQty + " × " + mixCount();
}
export function recalculateMixes() {
  const rows = [...cardsContainer.children];
  setBulkImport(true);
  try {
    for (const card of rows) {
      const input = $(".qty-input", card);
      const old = input.value;
      setBaseQuantity(card, card.dataset.baseQty ?? old);
      if (old !== input.value && $(".pick-checkbox", card).checked) {
        $(".pick-checkbox", card).checked = false;
      }
      updateLots(card);
      updateCheckEligibility(card);
      calcularCard(card);
    }
  } finally {
    setBulkImport(false);
  }
  ordenarCardsPorQuantidade();
  atualizarResumo();
  refreshPickState();
}

export function criarNovoCard() {
  const id = `card-${++cardCounter}`;
  const card = document.createElement("tr");
  card.className = "item-card";
  card.dataset.id = id;
 
  card.innerHTML = `
        <td><label for="${id}-part">PART NUMBER</label>
                <div class="part-check-row"><label class="pick-check-label" for="${id}-picked"><input id="${id}-picked" class="pick-checkbox" type="checkbox" disabled aria-label="Item checked" title="Complete LOT / BATCH and PACK SIZE"></label><input id="${id}-part" type="text" class="part-input" list="catalogParts" autocomplete="off" placeholder="E.g. A123"></div></td>
        <td><label for="${id}-desc">DESCRIPTION</label>
                <input id="${id}-desc" type="text" class="desc-input" list="catalogDescriptions" autocomplete="off" placeholder="Description"></td>
        <td><label for="${id}-qty">QTY</label>
                <input id="${id}-qty" type="number" class="qty-input" inputmode="decimal" placeholder="0" min="0.00001" step="0.00001"></td>
        <td><label for="${id}-bags">BAGS</label>
                <input id="${id}-bags" type="number" class="total-bags-input" readonly placeholder="0"></td>
        <td><label for="${id}-rest">REMAINDER</label>
                <input id="${id}-rest" type="text" class="resto-input" readonly placeholder="0.00"></td>
        <td data-mobile-label="ON HAND"><div class="catalog-stock" hidden></div></td>
        <td><label for="${id}-lot">LOT / BATCH</label>
                <div class="lot-inline"><div class="lot-rows"></div><datalist id="${id}-lots"></datalist><button type="button" class="lot-add">+ LOT</button><div class="lot-status" role="status"></div></div></td>
        <td data-mobile-label="COMMENTS"><input class="comments-input" type="text" aria-label="Comments" placeholder="Comments"></td>
        <td><label for="${id}-pack">BAG SIZE <span class="pack-size-badge">REQUIRED</span></label>
                <input id="${id}-pack" type="number" class="pack-size-input required-field" inputmode="decimal" placeholder="E.g. 25" min="0.00001" step="0.00001"><p class="card-error" role="status" aria-live="polite"></p></td>
        <td><label for="${id}-rack">RACK LOCATION</label>
            <input id="${id}-rack" type="text" class="rack-location-input" placeholder="E.g. A-2-3" maxlength="12" autocomplete="off"></td>
        
`;
  addLot(card);
  updateLots(card);
  return card;
}

export function addLot(card) {
  const row = document.createElement("div");
  row.className = "lot-row";
  row.innerHTML = `<input type="text" class="lot-input" autocomplete="off" placeholder="Lot number" aria-label="Lot number"><input type="number" class="lot-qty" min="0.00001" step="0.00001" placeholder="KG/L" aria-label="Lot quantity"><button type="button" class="lot-remove" aria-label="Remove lot">×</button>`;
  $(".lot-input", row).setAttribute("list", card.dataset.id + "-lots");
  if (!$(".lot-row", card)) $(".lot-input", row).id = card.dataset.id + "-lot";
  $(".lot-rows", card).append(row);
  return row;
}
export function lotData(card) {
  const qty = lerQuantidade($(".qty-input", card));
  let total = 0;
  const entries = [];
  let valid = true;
  for (const row of card.querySelectorAll(".lot-row")) {
    const lot = $(".lot-input", row).value.trim(),
      input = $(".lot-qty", row);
    if (!lot && !input.value.trim()) continue;
    const q = lerQuantidade(input);
    if (!lot || !q.ok) {
      valid = false;
      continue;
    }
    total += q.units;
    entries.push({ lot, units: q.units });
  }
  return {
    entries,
    total,
    qty,
    valid,
    matched:
      valid &&
      qty.ok &&
      entries.length > 0 &&
      Number.isSafeInteger(total) &&
      total === qty.units,
  };
}
export function updateLots(card) {
  const d = lotData(card),
    el = $(".lot-status", card);
  const fmt = (n) => String(n / SCALE);
  let msg = "Enter lot quantities",
    state = "pending";
  if (!d.valid) {
    msg = "Complete lot and quantity";
    state = "error";
  } else if (d.qty.ok) {
    const diff = d.qty.units - d.total;
    state = d.matched ? "matched" : diff < 0 ? "error" : "pending";
    msg =
      fmt(d.total) +
      " / " +
      fmt(d.qty.units) +
      " KG/L · " +
      (d.matched
        ? "MATCHED"
        : diff < 0
          ? "EXCEEDED " + fmt(-diff)
          : "MISSING " + fmt(diff));
  }
  el.textContent = msg;
  el.dataset.state = state;
  return d.matched;
}

export function updateCheckEligibility(card) {
  const checkbox = $(".pick-checkbox", card);
  const eligible = Boolean(
    partNumber($(".part-input", card).value) &&
    lotData(card).matched &&
    card.dataset.manualPack === "true" &&
    lerQuantidade($(".pack-size-input", card)).ok,
  );
  if (!eligible && checkbox.checked) {
    checkbox.checked = false;
    processPickCheck(card, false);
  }
  checkbox.disabled = !eligible;
  checkbox.title = eligible
    ? "Item checked"
    : "Complete LOT / BATCH and PACK SIZE";
  return eligible;
}

export function dadosCard(card) {
  const qty = lerQuantidade($(".qty-input", card));
  const pack = lerQuantidade($(".pack-size-input", card));
  const hasQuantity = $(".qty-input", card).value.trim() !== "";
  const hasPack = $(".pack-size-input", card).value.trim() !== "";
  const hasAny = [...card.querySelectorAll("input:not([readonly])")].some(
    (el) => (el.type === "checkbox" ? el.checked : el.value.trim()),
  );
  if (!hasQuantity && !hasPack) return { valid: false, hasAny, message: "" };
  if (!qty.ok) return { valid: false, hasAny, message: `QTY: ${qty.error}` };
  if (!pack.ok)
    return { valid: false, hasAny, message: `Bag size: ${pack.error}` };
  const bags = Math.floor(qty.units / pack.units);
  const restUnits = qty.units % pack.units;
  return { valid: true, hasAny, bags, restUnits };
}

export function calcularCard(card) {
  const data = dadosCard(card);
  $(".total-bags-input", card).value = data.valid ? String(data.bags) : "";
  $(".resto-input", card).value = data.valid
    ? (data.restUnits / SCALE).toFixed(5)
    : "";
  $(".card-error", card).textContent = data.message || "";
  if (!bulkImport) atualizarResumo();
}

export function atualizarResumo() {
  let bags = 0;
  let restos = 0;
  for (const card of cardsContainer.children) {
    const data = dadosCard(card);
    if (!data.valid) continue;
    bags += data.bags;
    restos += data.restUnits;
  }
  $("#totalSacos").textContent = String(bags);
  $("#totalResto").textContent = (restos / SCALE).toFixed(5);
}


export function ordenarCardsPorQuantidade() {
  const cards = [...cardsContainer.children];
  const quantidade = (card) => {
    const result = lerQuantidade($(".qty-input", card));
    return result.ok ? result.units : -1;
  };
  cards.sort((a, b) => {
    const aDone = $(".pick-checkbox", a).checked;
    const bDone = $(".pick-checkbox", b).checked;
    return (
      Number(aDone) - Number(bDone) ||
      (aDone ? 0 : quantidade(b) - quantidade(a))
    );
  });
  for (const card of cards) cardsContainer.appendChild(card);
}

export function adicionarNovoCard({ scroll = true } = {}) {
  const card = criarNovoCard();
  const firstChecked = cardsContainer
    .querySelector(".pick-checkbox:checked")
    ?.closest(".item-card");
  cardsContainer.insertBefore(card, firstChecked || null);
  if (scroll) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
  return card;
}

export function assegurarCardVazio() {
  const cards = [...cardsContainer.children];
  if (!cards.length || cards.every((card) => dadosCard(card).hasAny)) {
    adicionarNovoCard({ scroll: false });
  }
}
