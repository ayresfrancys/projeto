// Indicadores do workspace e navegação acessível entre abas.

export function initNavigation() {
  // Workspace indicators: derived from existing product rows, without changing calculations.
  (function () {
    const body = document.getElementById("cardsContainer");
    function update() {
      const rows = [...body.querySelectorAll(".item-card")].filter(
        (r) => dadosCard(r).hasAny,
      );
      const checked = rows.filter((r) =>
        r.querySelector(".pick-checkbox:checked"),
      ).length;
      const percent = rows.length ? Math.round((checked / rows.length) * 100) : 0;
      document.getElementById("deskCount").textContent = rows.length;
      document.getElementById("deskPending").textContent = rows.length - checked;
      document.getElementById("deskChecked").textContent =
        checked + " / " + rows.length;
      document.getElementById("deskPercent").textContent = percent + "%";
      document.getElementById("deskProgress").value = percent;
    }
    new MutationObserver(update).observe(body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    body.addEventListener("change", update);
    body.addEventListener("input", update);
    update();
  })();

  // Accessible workspace tabs; panels stay mounted to retain form state.
  (function () {
    const tabs = [...document.querySelectorAll(".desk-nav [role=tab]")];
    function activate(tab) {
      tabs.forEach((t) => {
        const active = t === tab;
        t.setAttribute("aria-selected", String(active));
        t.tabIndex = active ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !active;
      });
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => activate(tab));
      tab.addEventListener("keydown", (e) => {
        let n;
        if (e.key === "ArrowRight") n = (i + 1) % tabs.length;
        else if (e.key === "ArrowLeft") n = (i + tabs.length - 1) % tabs.length;
        else if (e.key === "Home") n = 0;
        else if (e.key === "End") n = tabs.length - 1;
        else return;
        e.preventDefault();
        activate(tabs[n]);
        tabs[n].focus();
      });
    });
  })();
}
