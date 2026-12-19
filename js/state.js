// Estado compartilhado das planilhas; as alterações passam por setters.

export const worksheets = [];
export let activeWorksheet = null;
export let products = new Map();
export let bulkImport = false;

export function setActiveWorksheet(sheet) { activeWorksheet = sheet; }
export function setProducts(catalogue) { products = catalogue; }
export function setBulkImport(value) { bulkImport = value; }
