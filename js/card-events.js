// Eventos de edição e confirmação dos produtos.
import { $, cardsContainer, SCALE, lerQuantidade } from "./core.js";
import { mixCount, updateLots, updateCheckEligibility, calcularCard, assegurarCardVazio, ordenarCardsPorQuantidade, addLot, atualizarResumo, adicionarNovoCard, recalculateMixes } from "./cards.js";
import { processPickCheck } from "./rack.js";
import { autoFillBatchQuantity, canCheckSharedStock, refreshStock, showAutoNextStatus, advanceToNextJob } from "./stock.js";
import { handlePartMissingEdit, queueMaterialRequirements } from "./requirements.js";
import { imprimirRemainderBatch } from "./printing.js";

export function initCardEvents() {
  cardsContainer.addEventListener("input", (event) => {
    const card = event.target.closest(".item-card");
    if (!card) return;
    if (event.target.matches(".part-input")) handlePartMissingEdit(card);
    if (event.target.matches(".lot-input, .lot-qty")) {
      // Editing a previously verified batch requires confirming the item again.
      const check = $(".pick-checkbox", card);
      if (check.checked) {
        check.checked = false;
        processPickCheck(card, false);
      }
      const row = event.target.closest(".lot-row");
      if (event.target.matches(".lot-input")) {
        card.dataset.manualLot = "true";
        autoFillBatchQuantity(card, row, false);
      } else {
        delete row.dataset.autoQty;
        event.target.removeAttribute("title");
      }
    }
    if (event.isTrusted && event.target.matches(".pack-size-input"))
      card.dataset.manualPack = "true";
    if (
      event.target.matches(
        ".part-input, .lot-input, .lot-qty, .qty-input, .pack-size-input",
      )
    ) {
      updateLots(card);
      updateCheckEligibility(card);
    }
    if (event.target.matches(".qty-input")) {
      const q = lerQuantidade(event.target);
      card.dataset.baseQty = q.ok
        ? String(q.units / SCALE / mixCount())
        : event.target.value;
    }
    if (event.target.matches(".qty-input, .pack-size-input")) calcularCard(card);
    assegurarCardVazio();
  });
  cardsContainer.addEventListener("change", (event) => {
    const card = event.target.closest(".item-card");
    if (!card) return;
    if (event.target.matches(".pick-checkbox")) {
      if (event.target.checked && !canCheckSharedStock(card)) {
        event.target.checked = false;
        refreshStock();
        showAutoNextStatus("Insufficient batch stock across jobs. Review the lot quantities.");
        return;
      }
      processPickCheck(card, event.target.checked);
      if (event.isTrusted && event.target.checked) {
        // Print while the original Job is still active, so its label is correct.
        imprimirRemainderBatch(card);
        if ($("#autoNextJob").checked) advanceToNextJob(card);
      }
      return;
    }
    if (event.target.matches(".lot-input")) {
      // A manually typed, unlisted batch can receive a suggested demand quantity
      // only after the operator has finished typing; stock remains UNKNOWN.
      autoFillBatchQuantity(card, event.target.closest(".lot-row"), true);
      updateLots(card);
      updateCheckEligibility(card);
      refreshStock();
    }
    if (event.target.matches(".qty-input")) ordenarCardsPorQuantidade();
    assegurarCardVazio();
  });
  cardsContainer.addEventListener("focusout", (event) => {
    if (event.target.matches(".qty-input")) ordenarCardsPorQuantidade();
    if (event.target.matches(".part-input")) queueMaterialRequirements();
  });
  cardsContainer.addEventListener("click", (event) => {
    const card = event.target.closest(".item-card");
    if (card && event.target.matches(".lot-add, .lot-remove")) {
      if (event.target.matches(".lot-add")) {
        $(".lot-input", addLot(card)).focus();
      } else {
        event.target.closest(".lot-row").remove();
        if (!$(".lot-row", card)) addLot(card);
        $(".lot-input", card).id = card.dataset.id + "-lot";
      }
      updateLots(card);
      updateCheckEligibility(card);
      atualizarResumo();
      return;
    }
  });
  $(".add-card-button").addEventListener("click", () => adicionarNovoCard());
}

export function initMixEvents() {
  $("#totalMixes").addEventListener("change", recalculateMixes);
}
