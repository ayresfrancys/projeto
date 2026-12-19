// Exportação Excel da planilha ativa e dados de produção.
import { $, cardsContainer } from "./core.js";
import { activeWorksheet } from "./state.js";
import { dadosCard } from "./cards.js";
import { serializeRow } from "./storage.js";
import { getDetails } from "./production.js";

export function initExcelExport() {
  $("#exportList").addEventListener("click", () => {
    if (!activeWorksheet) return;
    if (!window.XLSX) {
      alert("Excel library unavailable. Connect to the internet.");
      return;
    }
    const rows = [
      [
        "Part",
        "Description",
        "Qty (KG/L)",
        "Total Bags",
        "Remainder",
        "Pack Size",
        "Lot/Batch",
        "Lot Qty",
        "Comments",
        "Rack Location",
        "Checked",
      ],
    ];
    for (const r of cardsContainer.children) {
      if (!dadosCard(r).hasAny) continue;
      const d = serializeRow(r);
      for (const [lot, qty] of d.lots.length ? d.lots : [["", ""]])
        rows.push([
          d.fields[0],
          d.fields[1],
          d.fields[2],
          $(".total-bags-input", r).value,
          $(".resto-input", r).value,
          d.fields[3],
          lot,
          qty,
          d.fields[4],
          d.fields[5],
          d.checked ? "YES" : "NO",
        ]);
    }
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Products");
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet(Object.entries(getDetails())),
      "Production",
    );
    XLSX.writeFile(book, activeWorksheet.name + "-completed.xlsx");
  });
}
