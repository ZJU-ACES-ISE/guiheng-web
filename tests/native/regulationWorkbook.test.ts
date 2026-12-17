import { beforeEach, describe, expect, it } from "vitest";
import { readDemo } from "../../src/features/platform/demoRepository";
import {
  filterRegulationRows,
  regulationCell,
  regulationPage,
  type RegulationSheet,
} from "../../src/features/platform/regulationWorkbook";
let sheet: RegulationSheet;
beforeEach(() => {
  localStorage.clear();
  sheet = readDemo().regulations.sheets[1];
});
describe("知识库原表查询", () => {
  it("不改变原表顺序或单元格内容", () => {
    const before = JSON.stringify(sheet);
    expect(filterRegulationRows(sheet, "", "all")).toEqual(sheet.rows);
    expect(sheet.rows).toHaveLength(27);
    filterRegulationRows(sheet, "mpr", "已覆盖");
    expect(JSON.stringify(sheet)).toBe(before);
  });
  it("结论精确筛选，不混入基本覆盖或已覆盖总体数量", () => {
    const rows = filterRegulationRows(sheet, "", "已覆盖");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.cells[2] === "已覆盖")).toBe(true);
    expect(
      filterRegulationRows(sheet, "  mPr  ", "已覆盖").map(
        (row) => row.sourceRow,
      ),
    ).toEqual([4]);
    expect(
      filterRegulationRows(sheet, "高斯模糊", "部分覆盖").map(
        (row) => row.sourceRow,
      ),
    ).toEqual([7]);
    expect(filterRegulationRows(sheet, "<script>", "all")).toEqual([]);
  });
  it("按 10 条分页，末页和筛选后页码正确钳制", () => {
    const first = regulationPage(sheet.rows, 1),
      second = regulationPage(sheet.rows, 2),
      last = regulationPage(sheet.rows, 99);
    expect(first.rows).toHaveLength(10);
    expect(second.rows).toHaveLength(10);
    expect(last.rows).toHaveLength(7);
    expect(last.current).toBe(3);
    expect([...first.rows, ...second.rows, ...last.rows]).toEqual(sheet.rows);
    expect(regulationPage(sheet.rows.slice(0, 2), 3).current).toBe(1);
    expect(regulationPage([], 4)).toEqual({ current: 1, total: 1, rows: [] });
    expect(regulationPage(sheet.rows, NaN).current).toBe(1);
  });
  it("空白不补造内容，换行和长文字保留，查询不改变原表", () => {
    expect(regulationCell(null)).toBeNull();
    expect(regulationCell(undefined)).toBeNull();
    expect(regulationCell("")).toBeNull();
    expect(regulationCell("0")).toBe("0");
    const fullText = "第一行\n第二行\n" + "完整文字".repeat(100);
    expect(regulationCell(fullText)).toBe(fullText);
    sheet.rows = [{ sourceRow: 8, cells: ["要求", "", "", fullText] }];
    expect(filterRegulationRows(sheet, "第二行", "all")).toEqual(sheet.rows);
    expect(sheet.rows[0].cells[1]).toBe("");
  });
});
