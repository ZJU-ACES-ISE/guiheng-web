import type { KnowledgeEntry } from "./types";

export type KnowledgeFilters = {
  search: string;
  type: string;
  task: string;
  method: string;
  state: string;
  basis: string;
  versions: "current" | "all";
};
export const defaultKnowledgeFilters: KnowledgeFilters = {
  search: "",
  type: "all",
  task: "all",
  method: "all",
  state: "all",
  basis: "all",
  versions: "current",
};
export const caseTypeLabel = (type: string) =>
  ({ accuracy: "准确性", robustness: "鲁棒性" })[type] || type;
export const publishedKnowledge = (entries: KnowledgeEntry[]) =>
  entries.filter((entry) => ["PUBLISHED", "RETIRED"].includes(entry.state));

// Keep catalogue order, select the latest published version, then retired history.
export function currentKnowledge(entries: KnowledgeEntry[]) {
  const groups = new Map<string, KnowledgeEntry[]>();
  for (const entry of publishedKnowledge(entries)) {
    groups.set(entry.code, [...(groups.get(entry.code) || []), entry]);
  }
  return [...groups.values()].map(
    (group) =>
      group.sort(
        (a, b) =>
          Number(b.state === "PUBLISHED") - Number(a.state === "PUBLISHED") ||
          b.version.localeCompare(a.version, undefined, { numeric: true }),
      )[0],
  );
}
export function filterKnowledge(
  entries: KnowledgeEntry[],
  filters: KnowledgeFilters,
) {
  const query = filters.search.trim().toLocaleLowerCase();
  const rows =
    filters.versions === "all"
      ? publishedKnowledge(entries)
      : currentKnowledge(entries);
  return rows.filter(
    (entry) =>
      [entry.name, entry.code, entry.version, entry.description].some((value) =>
        value.toLocaleLowerCase().includes(query),
      ) &&
      (filters.type === "all" || entry.type === filters.type) &&
      (filters.task === "all" || entry.task === filters.task) &&
      (filters.method === "all" || entry.methods.includes(filters.method)) &&
      (filters.state === "all" || entry.state === filters.state) &&
      (filters.basis === "all" || entry.basis.includes(filters.basis)),
  );
}
export function knowledgePage(entries: KnowledgeEntry[], page: number) {
  const total = Math.max(1, Math.ceil(entries.length / 5));
  const current = Math.max(
    1,
    Math.min(Number.isFinite(page) ? Math.trunc(page) : 1, total),
  );
  return {
    current,
    total,
    rows: entries.slice((current - 1) * 5, current * 5),
  };
}
