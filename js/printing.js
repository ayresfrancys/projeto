// Geração e impressão das etiquetas completas e de remainder.
import { $, cardsContainer, SCALE, partNumber, lerQuantidade } from "./core.js";
import { lotData, dadosCard } from "./cards.js";
import { activeWorksheet } from "./state.js";

// Print only partial pack quantities, keeping each batch traceable.
export function imprimirRemainderBatch(card) {
  const pack = lerQuantidade($(".pack-size-input", card));
  const lots = lotData(card);
  if (!pack.ok || !lots.matched) return;
  const grouped = new Map();
  for (const e of lots.entries)
    grouped.set(e.lot, (grouped.get(e.lot) || 0) + e.units);
  const partials = [...grouped]
    .map(([lot, units]) => ({ lot, remainder: units % pack.units }))
    .filter((e) => e.remainder > 0);
  if (!partials.length) return;
  const container = $("#printContainer");
  container.replaceChildren();
  for (const e of partials) {
    const label = document.createElement("div");
    label.className = "etiqueta";
    const heading = document.createElement("div");
    heading.className = "etiqueta-titulo";
    heading.textContent = "REMAINDER LABEL";
    label.append(heading);
    const fields = [
      ["Job number:", activeWorksheet?.name || "—"],
      ["Part:", partNumber($(".part-input", card).value)],
      ["Description:", $(".desc-input", card).value.trim()],
      ["Batch:", e.lot],
      ["Remainder:", `${(e.remainder / SCALE).toFixed(5)} KG/L`],
      ["Weigh-up room:", $("#weighUpRoom").value || "—"],
      ["Date:", $("#workDate").value || "—"],
      ["Weighed up by:", $("#weighedUpBy").value.trim() || "—"],
    ];
    for (const [title, value] of fields) {
      const row = document.createElement("div");
      row.className = "etiqueta-campo";
      const caption = document.createElement("span");
      caption.className = "etiqueta-label";
      caption.textContent = title;
      const content = document.createElement("span");
      content.className = "etiqueta-valor";
      content.textContent = value;
      row.append(caption, content);
      label.append(row);
    }
    container.append(label);
  }
  // One consolidated label for the partial quantities of this item.
  if (partials.length > 1) {
    const label = document.createElement("div");
    label.className = "etiqueta etiqueta-total";
    const heading = document.createElement("div");
    heading.className = "etiqueta-titulo";
    heading.textContent = "TOTAL REMAINDER LABEL";
    label.append(heading);
    const addField = (title, value) => {
      const row = document.createElement("div");
      row.className = "etiqueta-campo";
      const caption = document.createElement("span");
      caption.className = "etiqueta-label";
      caption.textContent = title;
      const content = document.createElement("span");
      content.className = "etiqueta-valor";
      content.textContent = value;
      row.append(caption, content);
      label.append(row);
    };
    const weight = (units) =>
      `${Number((units / SCALE).toFixed(5)).toString()} KG/L`;
    addField("Job number:", activeWorksheet?.name || "—");
    addField("Part:", partNumber($(".part-input", card).value));
    addField("Description:", $(".desc-input", card).value.trim());
    const table = document.createElement("table");
    table.className = "remainder-label-table";
    const addRow = (parent, left, right, tag = "td") => {
      const row = document.createElement("tr");
      for (const value of [left, right]) {
        const cell = document.createElement(tag);
        cell.textContent = value;
        row.append(cell);
      }
      parent.append(row);
    };
    addRow(table.createTHead(), "BATCH", "WEIGHT", "th");
    const body = table.createTBody();
    for (const e of partials) addRow(body, e.lot, weight(e.remainder));
    addRow(
      table.createTFoot(),
      "TOTAL",
      weight(partials.reduce((sum, e) => sum + e.remainder, 0)),
    );
    label.append(table);
    addField("Weigh-up room:", $("#weighUpRoom").value || "—");
    addField("Weighed up by:", $("#weighedUpBy").value.trim() || "—");
    addField("Date:", $("#workDate").value || "—");
    container.append(label);
  }
  window.print();
}

function imprimirEtiqueta() {
  const filled = [...cardsContainer.children].filter(
    (card) => dadosCard(card).hasAny,
  );
  if (!filled.length) {
    alert("Enter at least one item before printing.");
    return;
  }
  const invalid = filled.find(
    (card) =>
      !dadosCard(card).valid ||
      !partNumber($(".part-input", card).value) ||
      !lotData(card).matched,
  );
  if (invalid) {
    alert(
      "To print, complete PART NUMBER, QTY and BAG SIZE, and ensure lot quantities match QTY for every item.",
    );
    invalid.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  const weighedUpBy = $("#weighedUpBy").value.trim() || "________";
  const printContainer = $("#printContainer");
  printContainer.replaceChildren();
  for (const card of filled) {
    const data = dadosCard(card);
    const label = document.createElement("div");
    label.className = "etiqueta";
    const heading = document.createElement("div");
    heading.className = "etiqueta-titulo";
    heading.textContent = "LABEL";
    label.appendChild(heading);
    const campos = [
      ["Job number:", activeWorksheet?.name || "—"],
      ["Weigh-up room:", $("#weighUpRoom").value.trim() || "—"],
      ["Date:", $("#workDate").value || "—"],
      ["Action:", $("#actionPrior").value || "—"],
      ["Weighed up by:", weighedUpBy],
      ["Total time:", $("#totalTime").value || "—"],
      ["Break:", $("#breakTime").value.trim() || "—"],
      ["Part:", partNumber($(".part-input", card).value)],
      ...lotData(card).entries.map((e) => [
        "Batch:",
        `${e.lot} = ${e.units / SCALE} KG/L`,
      ]),
      ["Rack:", $(".rack-location-input", card).value.trim() || "—"],
      ["Bags:", String(data.bags)],
      ["Remainder:", `${(data.restUnits / SCALE).toFixed(5)}`],
    ];
    for (const [title, value] of campos) {
      const row = document.createElement("div");
      row.className = "etiqueta-campo";
      const caption = document.createElement("span");
      caption.className = "etiqueta-label";
      caption.textContent = title;
      const content = document.createElement("span");
      content.className = "etiqueta-valor";
      content.textContent = value;
      row.append(caption, content);
      label.appendChild(row);
    }
    printContainer.appendChild(label);
  }
  window.print();
}

export function initPrintingEvents() {
  $(".btn-print").addEventListener("click", imprimirEtiqueta);
}
