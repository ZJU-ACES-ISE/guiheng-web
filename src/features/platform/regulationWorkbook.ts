import type { Platform } from "./types";
export type RegulationSheet = Platform["regulations"]["sheets"][number];
export type RegulationRow = RegulationSheet["rows"][number];
export function filterRegulationRows(
  sheet: RegulationSheet,
  search: string,
  conclusion: string,
) {
  const query = search.trim().toLocaleLowerCase();
  return sheet.rows.filter(
    (row) =>
      row.cells.some((cell) =>
        String(cell ?? "")
          .toLocaleLowerCase()
          .includes(query),
      ) &&
      (conclusion === "all" || row.cells[2] === conclusion),
  );
}
export function regulationPage(rows: RegulationRow[], page: number) {
  const total = Math.max(1, Math.ceil(rows.length / 10));
  const current = Math.min(
    total,
    Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1),
  );
  return { current, total, rows: rows.slice((current - 1) * 10, current * 10) };
}
export function regulationCell(value: string | null | undefined) {
  return value === null || value === undefined || value === ""
    ? null
    : String(value);
}
