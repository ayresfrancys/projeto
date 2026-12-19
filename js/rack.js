// Registro local de localizações, busca e fluxo de picking.
import { $, cardsContainer, partNumberKey } from "./core.js";
import { dadosCard, updateCheckEligibility, adicionarNovoCard, ordenarCardsPorQuantidade } from "./cards.js";

// Rack location registry is stored locally in this browser only.
const RACK_STORAGE_KEY = "bag-calculator-rack-locations-v1";
let selectedRackPosition = "";
let highlightedRackPosition = "";
let activeRackCard = null;
function readRackRegistry() {
  try {
    const value = JSON.parse(localStorage.getItem(RACK_STORAGE_KEY) || "{}");
    return value && typeof value === "object" && !Array.isArray(value)
      ? value
      : {};
  } catch {
    return {};
  }
}
function writeRackRegistry(registry) {
  try {
    localStorage.setItem(RACK_STORAGE_KEY, JSON.stringify(registry));
    return true;
  } catch {
    $("#rackStatus").textContent =
      "Unable to save. Browser storage may be disabled or full.";
    return false;
  }
}
function rackPartKey(part) {
  return partNumberKey(part);
}
const BASE_RACK_CELLS = 12;
function validRackLocation(location) {
  return /^[A-F]-[1-9]\d*-[1-4]$/.test(location.trim().toUpperCase());
}
function rackCode(rack, index) {
  return `${rack}-${Math.floor(index / 4) + 1}-${(index % 4) + 1}`;
}
function rackIndex(location) {
  const match = /^([A-F])-([1-9]\d*)-([1-4])$/.exec(location);
  return match ? (Number(match[2]) - 1) * 4 + Number(match[3]) - 1 : -1;
}
function usedRackLocations(registry) {
  return new Set(
    Object.values(registry)
      .filter((value) => typeof value === "string")
      .map((value) => value.toUpperCase()),
  );
}
function nextFreeLocation(rack, registry, currentPart) {
  const used = new Set(
    Object.entries(registry)
      .filter(([part]) => part !== currentPart)
      .map(([, location]) => String(location).toUpperCase()),
  );
  for (let i = 0; i < 10000; i++) {
    const code = rackCode(rack, i);
    if (!used.has(code)) return code;
  }
  return null;
}
function findItemCard() {
  if (activeRackCard && activeRackCard.isConnected) return activeRackCard;
  const searched = rackPartKey($("#rackSearch").value);
  return (
    [...cardsContainer.children].find(
      (card) =>
        rackPartKey($(".part-input", card).value) === searched && searched,
    ) ||
    [...cardsContainer.children].find((card) => dadosCard(card).hasAny) ||
    cardsContainer.firstElementChild
  );
}
export function renderRack() {}

export function resetRackSelection() {
  activeRackCard = null;
  selectedRackPosition = "";
  highlightedRackPosition = "";
}

// Checking a card completes that item, highlights its rack cell, and moves to the next item.
// The rack registry remains unchanged; checking is a workflow marker, not inventory removal.
export function cardRackLocation(card) {
  const part = rackPartKey($(".part-input", card).value);
  const entered = $(".rack-location-input", card).value.trim().toUpperCase();
  const saved = part ? readRackRegistry()[part] : "";
  const location = entered || saved || "";
  return validRackLocation(location) ? location : "";
}
export function refreshPickState() {
  const cards = [...cardsContainer.children];
  const ordered = cards
    .filter((c) => !$(".pick-checkbox", c).checked)
    .concat(cards.filter((c) => $(".pick-checkbox", c).checked));
  if (ordered.some((c, i) => c !== cards[i])) {
    for (const c of ordered) cardsContainer.appendChild(c);
  }
  const next =
    cards.find((c) => dadosCard(c).hasAny && !$(".pick-checkbox", c).checked) ||
    cards.find((c) => !dadosCard(c).hasAny && !$(".pick-checkbox", c).checked);
  for (const card of cards) {
    const done = $(".pick-checkbox", card).checked;
    card.classList.toggle("pick-done", done);
    card.classList.toggle("pick-current", card === next);
  }
}
export function processPickCheck(card, checked) {
  const part = rackPartKey($(".part-input", card).value);
  if (checked && !updateCheckEligibility(card)) return;
  if (checked && !part) {
    $(".pick-checkbox", card).checked = false;
    $("#rackStatus").textContent =
      "Enter a PART NUMBER before checking the item.";
    $(".part-input", card).focus();
    return;
  }
  if (checked) {
    const location = cardRackLocation(card);
    if (location) {
      $("#rackSelect").value = location.split("-")[0];
      selectedRackPosition = location;
      highlightedRackPosition = location;
      renderRack();
      $("#rackStatus").textContent =
        `CHECKED: ${part} — located at ${location}.`;
    } else {
      highlightedRackPosition = "";
      renderRack();
      $("#rackStatus").textContent =
        `CHECKED: ${part}. No rack location saved; assign a location to the item.`;
    }
    cardsContainer.appendChild(card);
    const cards = [...cardsContainer.children];
    const remaining = cards.filter(
      (c) => c !== card && !$(".pick-checkbox", c).checked,
    );
    const next =
      remaining.find((c) => dadosCard(c).hasAny) ||
      remaining[0] ||
      adicionarNovoCard({ scroll: false });
    refreshPickState();
    $(".part-input", next).focus({ preventScroll: true });
    next.scrollIntoView({ behavior: "smooth", block: "center" });
  } else {
    ordenarCardsPorQuantidade();
    refreshPickState();
    $("#rackStatus").textContent = `Item ${part || ""} marked as pending.`;
  }
}

export function initRackEvents() {
  const rackToggle = document.getElementById("rackToggle");
  rackToggle.addEventListener("click", () => {
    const panel = document.getElementById("rackPanel");
    const content = document.getElementById("rackContent");
    const collapsed = !content.hidden;
    content.hidden = collapsed;
    panel.classList.toggle("is-collapsed", collapsed);
    rackToggle.setAttribute("aria-expanded", String(!collapsed));
    rackToggle.textContent = collapsed ? "EXPAND +" : "MINIMIZE −";
  });

  $("#rackSelect").addEventListener("change", () => {
    selectedRackPosition = "";
    renderRack();
    $("#rackStatus").textContent =
      "Enter a location in the worksheet or save for automatic assignment.";
  });
  cardsContainer.addEventListener("focusin", (event) => {
    const card = event.target.closest(".item-card");
    if (card) activeRackCard = card;
  });
  $("#rackAssign").addEventListener("click", () => {
    if (!selectedRackPosition) {
      $("#rackStatus").textContent =
        "Find a product first or enter its location in the worksheet.";
      return;
    }
    const card = findItemCard();
    if (!card) return;
    $(".rack-location-input", card).value = selectedRackPosition;
    refreshPickState();
    activeRackCard = card;
    $("#rackStatus").textContent =
      `${selectedRackPosition} assigned to the selected item. Use SAVE ITEM LOCATION to remember it for future searches.`;
    card.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("#rackSave").addEventListener("click", () => {
    const card = findItemCard();
    if (!card) return;
    const part = rackPartKey($(".part-input", card).value);
    if (!part) {
      $("#rackStatus").textContent =
        "Enter a PART NUMBER before saving the product.";
      return;
    }
    const registry = readRackRegistry();
    let location = $(".rack-location-input", card).value.trim().toUpperCase();
    // Keep existing registration on repeated saves, otherwise allocate a new free cell.
    if (!location)
      location = validRackLocation(registry[part] || "")
        ? registry[part]
        : nextFreeLocation($("#rackSelect").value, registry, part);
    if (!location || !validRackLocation(location)) {
      $("#rackStatus").textContent = "No valid rack location available.";
      return;
    }
    const conflict = Object.entries(registry).find(
      ([otherPart, otherLocation]) =>
        otherPart !== part && String(otherLocation).toUpperCase() === location,
    );
    if (conflict) {
      $("#rackStatus").textContent =
        `${location} is already occupied by ${conflict[0]}. Enter another location or clear the RACK LOCATION field for automatic assignment.`;
      return;
    }
    registry[part] = location;
    if (writeRackRegistry(registry)) {
      $(".rack-location-input", card).value = location;
      refreshPickState();
      $("#rackSelect").value = location.split("-")[0];
      selectedRackPosition = location;
      highlightedRackPosition = location;
      renderRack();
      $("#rackStatus").textContent = `Product ${part} saved in ${location}.`;
    }
  });
  $("#rackFind").addEventListener("click", () => {
    const part = rackPartKey($("#rackSearch").value);
    if (!part) {
      $("#rackStatus").textContent = "Enter a part number to search.";
      return;
    }
    const card = [...cardsContainer.children].find(
      (c) => rackPartKey($(".part-input", c).value) === part,
    );
    const saved = readRackRegistry()[part];
    const location =
      (card && $(".rack-location-input", card).value.trim().toUpperCase()) ||
      saved;
    if (!location || !validRackLocation(location)) {
      $("#rackStatus").textContent = `No saved rack location for ${part}.`;
      return;
    }
    $("#rackSelect").value = location[0];
    selectedRackPosition = location;
    highlightedRackPosition = location;
    renderRack();
    $("#rackStatus").textContent =
      `${part} is located at ${location}${saved ? " (saved on this device)" : " (current item)"}.`;
    if (card) activeRackCard = card;
  });
  $("#rackSearch").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      $("#rackFind").click();
    }
  });
  $("#rackClear").addEventListener("click", () => {
    const part =
      rackPartKey($("#rackSearch").value) ||
      rackPartKey($(".part-input", findItemCard())?.value || "");
    if (!part) {
      $("#rackStatus").textContent = "Enter a part number first.";
      return;
    }
    const registry = readRackRegistry();
    if (!Object.hasOwn(registry, part)) {
      $("#rackStatus").textContent = `No saved location for ${part}.`;
      return;
    }
    if (!confirm(`Delete the saved rack location for ${part}?`)) return;
    delete registry[part];
    if (writeRackRegistry(registry)) {
      renderRack();
      refreshPickState();
      $("#rackStatus").textContent = `Saved location deleted for ${part}.`;
    }
  });
  cardsContainer.addEventListener("input", (event) => {
    if (event.target.matches(".part-input, .rack-location-input"))
      refreshPickState();
  });
  renderRack();
}
