import { beforeEach, describe, expect, it } from "vitest";
import { readDemo } from "../../src/features/platform/demoRepository";
import {
  reportPreviewScope,
  reportEvidenceIndex,
  reportCaseReference,
  reportExecutionSummary,
} from "../../src/features/platform/reportPreview";
import type { Report } from "../../src/features/platform/types";

let report: Report;
beforeEach(() => {
  localStorage.clear();
  report = readDemo().reports.find((r) => r.kind === "diagnostic")!;
});

describe("报告预览的固定范围", () => {
  it("展示真实用例名称，不修改报告快照", () => {
    const before = structuredClone(report);
    const scope = reportPreviewScope(report);
    expect(scope.description).toBe("基础准确性验证；噪声与亮度鲁棒性验证");
    expect(scope.decision).toBe("未通过");
    expect(report).toEqual(before);
  });
  it("只汇总选中用例，范围外失败不会污染诊断结论", () => {
    report.range = ["c1"];
    const scope = reportPreviewScope(report);
    expect(scope.cases.map((c) => c.id)).toEqual(["c1"]);
    expect(scope.units.every((u) => u.caseId === "c1")).toBe(true);
    expect(scope.description).toBe("基础准确性验证");
    expect(scope.decision).toBe("通过");
  });
  it("空范围、未知用例或缺少执行单元时不宣称通过", () => {
    report.range = [];
    expect(reportPreviewScope(report).decision).toBe("待完整判定");
    expect(reportPreviewScope(report).description).toBe("未提供范围");
    report.range = ["c1", "missing"];
    expect(reportPreviewScope(report).decision).toBe("待完整判定");
    report.range = ["c1", "c2"];
    report.source.units = report.source.units.filter((u) => u.caseId === "c1");
    expect(reportPreviewScope(report).decision).toBe("待完整判定");
  });
  it("未完成、缺失指标和未知判定沿用现有判定规则", () => {
    report.range = ["c1"];
    const unit = report.source.units.find((u) => u.caseId === "c1")!;
    unit.done = false;
    expect(reportPreviewScope(report).decision).toBe("待完整判定");
    unit.done = true;
    unit.value = null;
    expect(reportPreviewScope(report).decision).toBe("无法判定");
    unit.value = 0.9;
    unit.verdict = "无法判定";
    expect(reportPreviewScope(report).decision).toBe("无法判定");
  });
  it("正式报告保留完整运行范围文案", () => {
    report.kind = "formal";
    expect(reportPreviewScope(report).description).toBe("完整运行");
  });
});

describe("报告正文摘要与版本追溯", () => {
  it("执行统计与证据状态来自固定快照及选中范围", () => {
    expect(reportExecutionSummary(report)).toMatchObject({
      state: "执行完成",
      completed: 8,
      total: 8,
      reviewed: 0,
      caseCount: 2,
      evidence: "存在封存或证据缺口",
      failedUnits: "高斯噪声 · L3、亮度降低 · L3",
      manualConclusion: "基础准确性验证 待复核；噪声与亮度鲁棒性验证 待复核",
    });
    report.range = ["c1"];
    expect(reportExecutionSummary(report)).toMatchObject({
      completed: 1,
      total: 1,
      caseCount: 1,
      failedUnits: "",
    });
  });
  it("复核显示最后修订的结论，封存和证据必须同时满足", () => {
    report.source.reviews.c1 = [
      {
        revision: 1,
        verdict: "通过",
        author: "复核人员",
        note: "原意见",
        mode: "manual",
        self: false,
        files: [],
        at: "2026-09-23T00:00:00Z",
      },
      {
        revision: 3,
        verdict: "未通过",
        author: "复核人员",
        note: "补充证据",
        mode: "manual",
        self: false,
        files: [],
        at: "2026-09-23T01:00:00Z",
      },
    ];
    const before = structuredClone(report);
    expect(reportExecutionSummary(report)).toMatchObject({
      reviewed: 1,
      manualConclusion: "基础准确性验证 未通过；噪声与亮度鲁棒性验证 待复核",
    });
    expect(report).toEqual(before);
    report.source.sealed = true;
    expect(reportExecutionSummary(report).evidence).toBe(
      "演示结果封存、证据索引完整",
    );
    report.source.evidenceComplete = false;
    expect(reportExecutionSummary(report).evidence).toBe("存在封存或证据缺口");
    report.source.runState = "FAILED";
    expect(reportExecutionSummary(report).state).toBe("执行异常");
  });
  it("版本追溯尊重快照字段，未知生产版本不跳到最新版本", () => {
    const legacy = report.source.config.cases[0];
    expect(reportCaseReference(legacy, true)).toEqual({
      version: "v1",
      href: "/knowledge?view=cases&case=CASE-DEMO-001%40v1",
    });
    expect(reportCaseReference(legacy, false)).toEqual({
      version: "",
      href: null,
    });
    const fixed = { ...legacy, version: "v2" };
    expect(reportCaseReference(fixed, true)).toEqual({
      version: "v2",
      href: "/knowledge?view=cases&case=CASE-DEMO-001%40v2",
    });
    const referenced = { ...legacy, knowledgeRef: "CASE-DEMO-001@v3" };
    expect(reportCaseReference(referenced, false).version).toBe("v3");
  });
});

it("证据索引只带固定范围的指标和复核，明确原件与摘要不可用", () => {
  const before = structuredClone(report);
  const index = reportEvidenceIndex(report);
  expect(index).toMatchObject({
    reportId: report.id,
    version: report.version,
    demo: true,
    rawFilesAvailable: false,
    checksum: null,
  });
  expect(index.config).toEqual(report.source.config);
  expect(report).toEqual(before);
  report.range = ["c1"];
  const selected = reportEvidenceIndex(report);
  expect(selected.units).toHaveLength(1);
  expect(selected.units[0].caseId).toBe("c1");
  expect(Object.keys(selected.reviews)).toEqual(["c1"]);
  expect(selected.range).toEqual(["c1"]);
});
