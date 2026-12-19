import { test } from "node:test";
import assert from "node:assert/strict";

// DOM mínimo para testar a inicialização e a lógica sem um navegador.
class Element {
  constructor(value = "") {
    this.value = value;
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.hidden = false;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  replaceChildren(...children) { this.children = children; }
  append(...children) { this.children.push(...children); }
  setAttribute() {}
}
const elements = new Map();
const element = (selector) => {
  if (!elements.has(selector)) elements.set(selector, new Element());
  return elements.get(selector);
};
globalThis.document = {
  querySelector: element,
  querySelectorAll: () => [],
  getElementById: (id) => element("#" + id),
  createElement: () => new Element(),
  addEventListener() {},
};
globalThis.window = { addEventListener() {} };
globalThis.MutationObserver = class { observe() {} };
const entries = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  },
});
element("#requirementsScope").value = "all";
element("#requirementsFilter").value = "all";

await import("../script.js");
const core = await import("../js/core.js");
const cards = await import("../js/cards.js");
const catalogue = await import("../js/catalogue.js");
const stock = await import("../js/stock.js");
const state = await import("../js/state.js");
const worksheets = await import("../js/worksheets.js");
const requirements = await import("../js/requirements.js");
const storage = await import("../js/storage.js");

function row(part, description, quantity, pack, allocations = []) {
  const values = {
    ".part-input": part,
    ".desc-input": description,
    ".qty-input": quantity,
    ".pack-size-input": pack,
  };
  const fields = Object.fromEntries(Object.entries(values)
    .map(([key, value]) => [key, new Element(value)]));
  const lots = allocations.map(([lot, qty]) => ({
    querySelector: (selector) => new Element(selector === ".lot-input" ? lot : qty),
  }));
  return {
    querySelector: (selector) => fields[selector],
    querySelectorAll: (selector) =>
      selector === ".lot-row" ? lots : Object.values(fields),
  };
}

test("O ponto de entrada inicializa a aplicação sem planilha", () => {
  assert.equal(element(".desk-workspace").hidden, true);
  assert.equal(element("#noWorksheet").hidden, false);
  assert.equal(element("#totalSacos").textContent, "0");
  assert.equal(element("#requirementsCount").textContent, 0);
  assert.equal(element("#catalogFile").listeners.change.length, 1);
});

test("Quantidade com cinco casas decimais e identificação de material", () => {
  assert.deepEqual(core.lerQuantidade({ value: "12.34567" }),
    { ok: true, units: 1234567 });
  assert.equal(core.lerQuantidade({ value: "12.345678" }).ok, false);
  assert.equal(core.lerQuantidade({ value: "0" }).ok, false);
  assert.equal(core.partNumberKey(" ab001 MISSING "), "AB001");
  assert.equal(core.requirementStockUnits("1,000.5"), 100050000);
  assert.equal(core.requirementStockUnits(""), null);
});

test("Cálculo de sacos, sobra e lotes", () => {
  const r = row("A001", "Sugar", "12.5", "5", [["B001", "10"], ["B002", "2.5"]]);
  assert.deepEqual(cards.dadosCard(r), { valid: true, hasAny: true, bags: 2, restUnits: 250000 });
  assert.equal(cards.lotData(r).matched, true);
  assert.equal(cards.lotData(r).total, 1250000);
});

test("Importação CSV preserva zeros e lotes de continuação", () => {
  const data = catalogue.importRows(catalogue.parseDelimited(
    'Part,Description,Qty (KG/L),Pack Size,Lot/Batch,On Hand\n001,"Sugar, fine",12.5,5,00001,50\n,,,,00002,20'
  ));
  const product = data.get("1");
  assert.equal(product.part, "001");
  assert.equal(product.desc, "Sugar, fine");
  assert.equal(product.pack, "5");
  assert.deepEqual(product.lots, [{ lot: "00001", stock: "50" }, { lot: "00002", stock: "20" }]);
  assert.equal(catalogue.normalizeImportedPack("25,5"), "25.5");
});

test("Geração de jobs mantém zeros à esquerda e cópias independentes", () => {
  assert.deepEqual(worksheets.generateSequentialJobNames("00099", 3).names,
    ["00099", "00100", "00101"]);
  const original = new Map([["1", { part: "A", lots: [{ lot: "B", stock: "4" }] }]]);
  const cloned = worksheets.cloneWorksheetProducts(original);
  cloned.get("1").lots[0].stock = "9";
  assert.equal(original.get("1").lots[0].stock, "4");
});

test("Agregação de requerimentos e estoque compartilhado entre jobs", () => {
  const data = new Map([["1", { part: "A001", lots: [{ lot: "B001", stock: "20" }] }]]);
  const a = { name: "001", products: data, rows: [row("A001", "Sugar", "12.5", "5", [["B001", "5"]])] };
  const b = { name: "002", products: data, rows: [row("A001", "Sugar", "12.5", "5", [["B001", "5"]])] };
  state.worksheets.push(a, b);
  try {
    const m = requirements.collectMaterialRequirements(state.worksheets).materials[0];
    assert.equal(m.required, 2500000);
    assert.equal(m.onHand, 2000000);
    assert.equal(m.shortage, 500000);
    assert.equal(m.status, "MISSING");
    const { stock: available, used } = stock.sharedJobInventory();
    const key = core.stockKey("A001", "B001");
    assert.equal(available.get(key), 2000000);
    assert.equal(used.get(key), 1000000);
    assert.equal(stock.suggestBatchQuantity(1250000, 0, 1000000), 1000000);
    assert.deepEqual(stock.planNextJobLots("A001", [{ lot: "B001" }], 1250000, available, used),
      { entries: [{ lot: "B001", units: 1000000 }, { lot: "", units: null }], remaining: 250000 });
  } finally { state.worksheets.length = 0; }
});

test("Horário de produção desconta as pausas previstas", () => {
  element("#startTime").value = "09:00";
  element("#finishTime").value = "15:00";
  element("#startTime").listeners.input[0]();
  assert.equal(element("#totalTime").value, "5h 15m");
  assert.match(element("#breakTime").value, /15 min.*30 min/);
});

test("Persistência usa a mesma chave e estrutura do projeto original", () => {
  storage.saveWork();
  assert.deepEqual(JSON.parse(entries.get("bag-calculator-worksheets-v3")),
    { active: -1, sheets: [] });
});
