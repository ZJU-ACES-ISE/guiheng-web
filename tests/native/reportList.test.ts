import { beforeEach, describe, expect, it } from "vitest";
import { readDemo } from "../../src/features/platform/demoRepository";
import {
  reportList,
  reportReviewSummary,
  reportStateLabel,
} from "../../src/features/platform/reportList";
import type { Platform } from "../../src/features/platform/types";

let data: Platform;
const filters = {
  project: "PRJ-DEMO-001",
  task: "all",
  kind: "all",
  tab: "all",
  search: "",
};
beforeEach(() => {
  localStorage.clear();
  data = readDemo();
});

describe("报告列表的项目范围与冻结内容", () => {
  it("标签数量只包含当前项目，和未筛选列表范围一致", () => {
    const result = reportList(data.reports, filters);
    expect(result.counts).toEqual({
      all: 2,
      ready: 2,
      pending: 0,
      attention: 0,
    });
    expect(result.rows).toHaveLength(2);
    expect(
      result.rows.every((r) => r.source.config.projectId === filters.project),
    ).toBe(true);
    expect(
      reportList(data.reports, { ...filters, project: "all" }).rows.length,
    ).toBe(data.reports.length);
  });
  it("搜索支持测试配置名称和不区分大小写的运行编号", () => {
    const result = reportList(data.reports, {
      ...filters,
      search: "目标检测准确性与鲁棒性验证",
    });
    expect(result.rows).toHaveLength(2);
    const byRun = reportList(data.reports, {
      ...filters,
      search: "  run-demo-001  ",
    });
    expect(byRun.rows).toHaveLength(1);
    expect(byRun.rows[0].source.config.runId).toBe("RUN-DEMO-001");
    expect(byRun.counts.all).toBe(2);
  });
  it("类型和测试配置筛选不改变项目统计或原始报告顺序", () => {
    const before = data.reports.map((r) => r.id);
    const result = reportList(data.reports, {
      ...filters,
      kind: "diagnostic",
      task: "TASK-DEMO-001",
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].kind).toBe("diagnostic");
    expect(result.counts.ready).toBe(2);
    expect(data.reports.map((r) => r.id)).toEqual(before);
  });
  it("文件过期归入需处理，不再被统计为预览就绪", () => {
    const report = data.reports.find(
      (r) => r.source.config.projectId === filters.project,
    )!;
    report.fileState = "EXPIRED";
    const result = reportList(data.reports, { ...filters, tab: "attention" });
    expect(result.counts).toEqual({
      all: 2,
      ready: 1,
      pending: 0,
      attention: 1,
    });
    expect(result.rows.map((r) => r.id)).toEqual([report.id]);
    expect(reportStateLabel(report)).toBe("文件已过期");
    report.fileState = "PENDING";
    report.state = "UNKNOWN";
    expect(
      reportList(data.reports, { ...filters, tab: "pending" }).rows,
    ).toHaveLength(1);
    expect(reportStateLabel(report)).toBe("结果待确认");
  });
  it("复核摘要仅包含冻结报告范围，展示真实修订号而不是记录条数", () => {
    const report = data.reports.find((r) => r.kind === "diagnostic")!;
    report.range = ["c1"];
    report.source.reviews.c1 = [
      {
        revision: 7,
        verdict: "通过",
        note: "测试",
        mode: "manual",
        author: "lead",
        self: false,
        files: [],
        at: "2026-09-23T00:00:00Z",
      },
    ];
    expect(reportReviewSummary(report)).toBe("准确性 r7");
    report.range = ["c2"];
    expect(reportReviewSummary(report)).toBe("鲁棒性 待复核");
  });
  it("没有报告的项目返回零统计，无法匹配的搜索保留项目总数", () => {
    expect(
      reportList(data.reports, { ...filters, project: "MISSING" }),
    ).toEqual({
      counts: { all: 0, ready: 0, pending: 0, attention: 0 },
      rows: [],
    });
    const result = reportList(data.reports, {
      ...filters,
      search: "没有这个报告",
    });
    expect(result.rows).toEqual([]);
    expect(result.counts.all).toBe(2);
  });
});
