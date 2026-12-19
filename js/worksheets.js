// Criação, nomes, seleção, reinício e compartilhamento de planilhas.
import { $, cardsContainer, partNumberKey } from "./core.js";
import { worksheets, activeWorksheet, setActiveWorksheet, setProducts } from "./state.js";
import { recalculateMixes, assegurarCardVazio, atualizarResumo, adicionarNovoCard, dadosCard } from "./cards.js";
import { getDetails, setDetails, atualizarInfoUsuario } from "./production.js";
import { resetRackSelection, renderRack, refreshPickState } from "./rack.js";
import { packForExistingRow, updateLists } from "./catalogue.js";
import { showAutoNextStatus } from "./stock.js";
import { saveWork } from "./storage.js";
import { renderMaterialRequirements } from "./requirements.js";

function resetarCards() {
  if (
    [...cardsContainer.children].some((card) => dadosCard(card).hasAny) &&
    !confirm("Delete items and production details in the current list only?")
  )
    return;
  cardsContainer.replaceChildren();
  for (let i = 0; i < 3; i++) adicionarNovoCard({ scroll: false });
  for (const id of [
    "weighUpRoom",
    "workDate",
    "actionPrior",
    "weighedUpBy",
    "startTime",
    "finishTime",
    "totalTime",
    "totalMixes",
    "breakTime",
    "changeoverNotes",
  ])
    document.getElementById(id).value = "";
  document
    .querySelectorAll(
      'input[name="roomChoice"], input[name="actionPriorChoice"]',
    )
    .forEach((radio) => (radio.checked = false));
  $("#printContainer").replaceChildren();
  resetRackSelection();
  renderRack();
  atualizarResumo();
  atualizarInfoUsuario();
}

function applySharedFilter() {
  for (const row of cardsContainer.children)
    row.hidden = Boolean(
      $("#onlyShared")?.checked && !row.classList.contains("shared-product"),
    );
}
export function highlightSharedProducts() {
  const index = new Map();
  for (const sheet of worksheets) {
    const rows =
      sheet === activeWorksheet ? [...cardsContainer.children] : sheet.rows;
    for (const row of rows) {
      const key = partNumberKey($(".part-input", row).value);
      if (!key) continue;
      if (!index.has(key)) index.set(key, new Set());
      index.get(key).add(sheet);
    }
  }
  for (const sheet of worksheets) {
    const rows =
      sheet === activeWorksheet ? [...cardsContainer.children] : sheet.rows;
    for (const row of rows) {
      const others = [
        ...(index.get(partNumberKey($(".part-input", row).value)) || []),
      ].filter((x) => x !== sheet);
      row.classList.toggle("shared-product", others.length > 0);
      let badge = $(".shared-product-badge", row);
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "shared-product-badge";
        row.cells[0].append(badge);
      }
      badge.hidden = !others.length;
      badge.textContent = others.length
        ? "ALSO IN: " + others.map((x) => x.name).join(", ")
        : "";
    }
  }
  const legend = $("#sharedLegend");
  if (legend) legend.hidden = worksheets.length < 2;
  if ($("#sharedCount"))
    $("#sharedCount").textContent = String(
      [...cardsContainer.children].filter((r) =>
        r.classList.contains("shared-product"),
      ).length,
    );
  applySharedFilter();
}
function updateWorksheetVisibility() {
  for (const selector of [
    ".desk-metrics",
    ".desk-workspace",
    ".summary",
    "#fileTabs",
  ])
    $(selector).hidden = !activeWorksheet;
  $("#noWorksheet").hidden = !!activeWorksheet;
}

// Worksheet names stay strings, so job numbers keep their leading zeroes.
function worksheetNameTaken(name, except = null) {
  const key = name.trim().toUpperCase();
  return worksheets.some((sheet) =>
    sheet !== except && sheet.name.trim().toUpperCase() === key);
}

export function suggestWorksheetName(base) {
  const root = base.trim().replace(/[\n\r,;/]+/g, " - ").slice(0, 90) || "Worksheet";
  let name = root;
  let n = 2;
  while (worksheetNameTaken(name)) name = root + " (" + n++ + ")";
  return name;
}

// Keep job numbers as strings and preserve the width of leading zeroes.
export function generateSequentialJobNames(first, count) {
  const start = String(first ?? "").trim();
  const total = Number(count);
  if (!/^\d+$/.test(start) || start.length > 100)
    return { error: "Enter a numeric first job number, e.g. 051423." };
  if (!Number.isSafeInteger(total) || total < 1 || total > 100)
    return { error: "Enter a job count from 1 to 100." };
  const names = Array.from({ length: total }, (_, i) =>
    String(BigInt(start) + BigInt(i)).padStart(start.length, "0"));
  return { names };
}

function validateWorksheetNames(raw, sheet = null) {
  const names = sheet
    ? [raw.trim()]
    : raw.split(/[\n\r,;/]+/).map((name) => name.trim()).filter(Boolean);
  if (!names.length || !names[0]) return { error: "Enter at least one job number." };
  if (names.length > 100) return { error: "Enter no more than 100 jobs at once." };
  const seen = new Set();
  for (const name of names) {
    if (name.length > 100) return { error: "Each name must be 100 characters or fewer." };
    if (sheet && /[\n\r]/.test(name)) return { error: "Enter a single tab name." };
    const key = name.toUpperCase();
    if (seen.has(key) || worksheetNameTaken(name, sheet))
      return { error: "Duplicate tab name: " + name };
    seen.add(key);
  }
  return { names };
}

// Independent product data, including stock snapshot and batches, for every job.
export function cloneWorksheetProducts(imported) {
  return new Map([...imported].map(([key, p]) => [
    key, { ...p, lots: p.lots.map((lot) => ({ ...lot })) },
  ]));
}

export function requestWorksheetName({ initial, source = "", sheet = null }) {
  const dialog = $("#worksheetNameDialog");
  const form = $("#worksheetNameForm");
  const input = $("#worksheetNameInput");
  const error = $("#worksheetNameError");
  const cancel = $("#cancelWorksheetName");
  const sequenceFields = $("#worksheetSequenceFields");
  const first = $("#worksheetFirstJob");
  const count = $("#worksheetJobCount");
  const mixes = $("#worksheetMixesPerJob");
  sequenceFields.hidden = !!sheet;
  for (const field of [first, count, mixes]) field.disabled = !!sheet;
  first.value = /^\d+$/.test(initial) ? initial : "";
  count.value = "1";
  mixes.value = "1";
  $("#worksheetNameTitle").textContent = sheet ? "RENAME WORKSHEET" : "CREATE JOB TABS";
  $("#worksheetNameSource").textContent = sheet ? "Current tab: " + sheet.name : "File: " + source;
  $("#worksheetNameLabel").textContent = sheet ? "TAB NAME / JOB NUMBER" : "JOB NUMBERS";
  $("#worksheetNameHelp").textContent = sheet
    ? "Enter the new name for this tab."
    : "Enter the first Job Number and total to generate a sequence. You can also edit the generated job list manually.";
  $(".worksheet-name-confirm", form).textContent = sheet ? "SAVE NAME" : "CREATE TABS";
  input.rows = sheet ? 1 : 4;
  input.value = initial;
  error.textContent = "";
  input.removeAttribute("aria-invalid");

  return new Promise((resolve) => {
    let result = null;
    const onInput = () => {
      error.textContent = "";
      input.removeAttribute("aria-invalid");
      if (!sheet) {
        const names = input.value.split(/[\n\r,;/]+/).map((n) => n.trim()).filter(Boolean);
        if (names.length) {
          count.value = String(names.length);
          first.value = /^\d+$/.test(names[0]) ? names[0] : "";
        }
      }
    };
    const generate = () => {
      const generated = generateSequentialJobNames(first.value, count.value);
      if (generated.error) {
        error.textContent = generated.error;
        input.value = "";
        return;
      }
      input.value = generated.names.join("\n");
      error.textContent = "";
      input.removeAttribute("aria-invalid");
    };
    const onSubmit = (event) => {
      event.preventDefault();
      const validation = validateWorksheetNames(input.value, sheet);
      if (validation.error) {
        error.textContent = validation.error;
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
      }
      if (!sheet) {
        const totalMixes = Number(mixes.value);
        if (!Number.isSafeInteger(totalMixes) || totalMixes < 1) {
          error.textContent = "Enter a positive whole number of mixes per job.";
          mixes.focus();
          return;
        }
        if (Number(count.value) !== validation.names.length) {
          error.textContent = "The generated job list must match the number of job tabs.";
          return;
        }
        result = { names: validation.names, totalMixes: String(totalMixes) };
      } else result = validation.names[0];
      dialog.close();
    };
    const onCancel = () => dialog.close();
    const onClose = () => {
      form.removeEventListener("submit", onSubmit);
      input.removeEventListener("input", onInput);
      first.removeEventListener("input", generate);
      count.removeEventListener("input", generate);
      cancel.removeEventListener("click", onCancel);
      resolve(result);
    };
    form.addEventListener("submit", onSubmit);
    input.addEventListener("input", onInput);
    if (!sheet) {
      first.addEventListener("input", generate);
      count.addEventListener("input", generate);
    }
    cancel.addEventListener("click", onCancel);
    dialog.addEventListener("close", onClose, { once: true });
    dialog.showModal();
    const focus = sheet ? input : first;
    focus.focus();
    focus.select();
  });
}

function renderFileTabs() {
  $("#fileTabButtons").replaceChildren(
    ...worksheets.map((sheet) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = sheet.name;
      button.setAttribute("aria-pressed", String(sheet === activeWorksheet));
      button.addEventListener("click", () => activateWorksheet(sheet));
      return button;
    }),
  );
}
export function activateWorksheet(sheet) {
  if (sheet !== activeWorksheet) {
    if (activeWorksheet) {
      activeWorksheet.rows = [...cardsContainer.children];
      activeWorksheet.details = getDetails();
    }
    resetRackSelection();
    setActiveWorksheet(sheet);
    showAutoNextStatus("");
    setProducts(sheet.products);
    cardsContainer.replaceChildren(...sheet.rows);
    // Backfill older saved worksheets, without changing manually entered sizes.
    for (const card of cardsContainer.children) packForExistingRow(card, sheet.products);
    setDetails(sheet.details || {});
    recalculateMixes();
    renderRack();
    assegurarCardVazio();
    atualizarResumo();
    refreshPickState();
  }
  updateLists();
  renderFileTabs();
  updateWorksheetVisibility();
  highlightSharedProducts();
}

export function initWorksheetView() {
  renderFileTabs();
  updateWorksheetVisibility();
}

export function initSharedProducts() {
  cardsContainer.addEventListener("input", (e) => {
    if (e.target.matches(".part-input")) highlightSharedProducts();
  });
  cardsContainer.addEventListener("change", (e) => {
    if (e.target.matches(".part-input,.desc-input")) highlightSharedProducts();
  });
  // Observe direct row additions/removals only; badges do not trigger this observer.
  new MutationObserver(highlightSharedProducts).observe(cardsContainer, {
    childList: true,
  });
}

export function initWorksheetActions() {
  $("#onlyShared").addEventListener("change", applySharedFilter);
  $("#renameList").addEventListener("click", async () => {
    const sheet = activeWorksheet;
    if (!sheet) return;
    const name = await requestWorksheetName({ initial: sheet.name, sheet });
    if (name === null || name === sheet.name) return;
    sheet.name = name;
    renderFileTabs();
    highlightSharedProducts();
    renderMaterialRequirements();
    saveWork();
  });
  $("#closeList").addEventListener("click", () => {
    if (
      !activeWorksheet ||
      !confirm("Close and delete this list from this device?")
    )
      return;
    const i = worksheets.indexOf(activeWorksheet);
    worksheets.splice(i, 1);
    setActiveWorksheet(null);
    showAutoNextStatus("");
    cardsContainer.replaceChildren();
    setProducts(new Map());
    if (worksheets.length)
      activateWorksheet(worksheets[Math.min(i, worksheets.length - 1)]);
    else {
      setDetails({});
      updateLists();
      renderFileTabs();
      updateWorksheetVisibility();
      highlightSharedProducts();
    }
    saveWork();
  });
  $(".btn-reset").addEventListener("click", resetarCards);
}
