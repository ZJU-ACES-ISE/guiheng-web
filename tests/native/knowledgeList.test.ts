import { beforeEach, describe, expect, it } from "vitest";
import { readDemo } from "../../src/features/platform/demoRepository";
import {
  currentKnowledge,
  defaultKnowledgeFilters,
  filterKnowledge,
  knowledgePage,
  publishedKnowledge,
} from "../../src/features/platform/knowledgeList";
import type { KnowledgeEntry } from "../../src/features/platform/types";
let entries: KnowledgeEntry[];
beforeEach(() => {
  localStorage.clear();
  entries = readDemo().knowledge.entries;
});
describe("发布用例列表", () => {
  it("每个用例优先最新已发布版本，保留仅有历史版本的停用用例，排除草稿", () => {
    const rows = currentKnowledge(entries);
    expect(rows).toHaveLength(10);
    expect(rows[0].version).toBe("v2");
    expect(rows[1].code).toBe("CASE-DEMO-002");
    expect(rows.at(-1)?.state).toBe("RETIRED");
    expect(publishedKnowledge(entries)).toHaveLength(12);
    expect(
      rows.every((entry) => ["PUBLISHED", "RETIRED"].includes(entry.state)),
    ).toBe(true);
  });
  it("未排序数据、较新草稿和停用版本不覆盖已发布版本", () => {
    const example = entries[0];
    const make = (version: string, state: string) => ({
      ...example,
      version,
      id: `${example.code}@${version}`,
      state,
    });
    const versions = [
      make("v2", "PUBLISHED"),
      make("v10", "PUBLISHED"),
      make("v11", "RETIRED"),
      make("v12", "REVIEW"),
      make("v13", "DRAFT"),
    ];
    expect(currentKnowledge(versions)[0].version).toBe("v10");
    expect(
      currentKnowledge(
        versions.filter((entry) => entry.state !== "PUBLISHED"),
      )[0].version,
    ).toBe("v11");
    expect(
      currentKnowledge(
        versions.filter((entry) => ["REVIEW", "DRAFT"].includes(entry.state)),
      ),
    ).toEqual([]);
  });
  it("组合筛选、大小写与空白查询、历史版本范围都生效", () => {
    const filters = { ...defaultKnowledgeFilters };
    expect(
      filterKnowledge(entries, { ...filters, search: " case-demo-001 " }),
    ).toHaveLength(1);
    expect(
      filterKnowledge(entries, { ...filters, search: " V2 " })[0].code,
    ).toBe("CASE-DEMO-001");
    expect(
      filterKnowledge(entries, { ...filters, state: "RETIRED" }),
    ).toHaveLength(1);
    expect(
      filterKnowledge(entries, {
        ...filters,
        versions: "all",
        state: "RETIRED",
      }),
    ).toHaveLength(2);
    const combined = filterKnowledge(entries, {
      ...filters,
      type: "robustness",
      task: "目标检测",
      method: "METHOD-DEMO-NOISE",
      basis: "REQ-DEMO-ROB",
      state: "PUBLISHED",
    });
    expect(combined).toHaveLength(4);
    expect(
      combined.every(
        (entry) =>
          entry.methods.includes("METHOD-DEMO-NOISE") &&
          entry.basis.includes("REQ-DEMO-ROB"),
      ),
    ).toBe(true);
    expect(filterKnowledge(entries, { ...filters, method: "invalid" })).toEqual(
      [],
    );
    expect(
      filterKnowledge(entries, { ...filters, search: "<script>" }),
    ).toEqual([]);
  });
  it("每页五项，筛选后页码收敛；空结果、异常页码可恢复", () => {
    const rows = currentKnowledge(entries);
    expect(knowledgePage(rows, 1).rows).toHaveLength(5);
    expect(knowledgePage(rows, 99)).toEqual({
      current: 2,
      total: 2,
      rows: rows.slice(5),
    });
    expect(knowledgePage(rows.slice(0, 1), 2).current).toBe(1);
    expect(knowledgePage([], 99)).toEqual({ current: 1, total: 1, rows: [] });
    expect(knowledgePage(rows, NaN).current).toBe(1);
    expect(knowledgePage(rows, -3).current).toBe(1);
  });
  it("查询与排序不写回知识库版本或任务数据", () => {
    const before = JSON.stringify(entries);
    currentKnowledge(entries);
    filterKnowledge(entries, { ...defaultKnowledgeFilters, versions: "all" });
    expect(JSON.stringify(entries)).toBe(before);
  });
});
