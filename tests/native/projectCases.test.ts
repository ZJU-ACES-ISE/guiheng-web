import { beforeEach, describe, expect, it } from "vitest";
import { readDemo } from "../../src/features/platform/demoRepository";
import {
  projectCaseRows,
  projectCaseSummary,
} from "../../src/features/platform/projectCases";
import type { Platform } from "../../src/features/platform/types";

let data: Platform;
beforeEach(() => {
  localStorage.clear();
  data = readDemo();
});
const rows = () =>
  projectCaseRows(
    data.tasks.filter((t) => t.draft.project === "PRJ-DEMO-001"),
    data.knowledge,
  );

describe("项目用例的配置与执行摘要", () => {
  it("逐条统计当前项目的引用，不把发布状态当成配置或执行状态", () => {
    expect(projectCaseSummary(rows())).toEqual({
      referenced: 4,
      configured: 2,
      pending: 2,
      running: 0,
    });
    expect(rows().map((r) => r.status)).toEqual([
      "SUCCEEDED",
      "SUCCEEDED",
      "待配置",
      "待配置",
    ]);
    const pending = rows().find((r) => r.task.id === "TASK-DEMO-013")!;
    expect(pending.annotation).toBe("尚未保存");
    expect(pending.method).toBe("待选择方法");
  });

  it("优先使用运行快照，后续草稿和知识库变化不覆盖历史执行信息", () => {
    const task = data.tasks.find((t) => t.id === "TASK-DEMO-001")!;
    task.draft.name = "已改名的草稿";
    task.draft.dataCount = 800;
    task.draft.annotation = "missing";
    task.draft.repeat = 9;
    data.knowledge.entries
      .filter((e) => e.caseId === "c2")
      .forEach((e) => {
        e.name = "新名称";
        e.version = "v999";
      });
    const row = rows().find((r) => r.task.id === task.id && r.caseId === "c2")!;
    expect(row.name).toBe("噪声与亮度鲁棒性验证");
    expect(row.taskName).toBe("目标检测准确性与鲁棒性验证");
    expect(row.scope).toBe("全部 100 张");
    expect(row.annotation).toBe("真值完整配对");
    expect(row.method).toBe("高斯噪声、亮度降低 · 重复 1 次");
    expect(row.rule).toBe("mAP ≥ 0.70 · 退化 ≤ 15%");
    expect(row.version).not.toBe("v999");
  });

  it("缺少知识库条目时保留已引用记录及其冻结名称", () => {
    data.knowledge.entries = [];
    expect(rows()).toHaveLength(4);
    expect(rows()[0].name).toBe("基础准确性验证");
    expect(rows()[2].name).toBe("c1");
  });

  it("正在执行随实际运行状态变化，按引用的用例计数", () => {
    const task = data.tasks.find((t) => t.id === "TASK-DEMO-001")!;
    task.runs[0].runtime.run = "RUNNING";
    expect(projectCaseSummary(rows()).running).toBe(2);
    task.runs[0].runtime.run = "FAILED";
    expect(projectCaseSummary(rows()).running).toBe(0);
    expect(rows()[0].status).toBe("FAILED");
  });

  it("已保存但未启动的用例使用自己的范围与规则", () => {
    const task = data.tasks.find((t) => t.id === "TASK-DEMO-013")!;
    task.draft.caseConfigs.c2 = {
      configured: true,
      range: "custom",
      start: 10,
      end: 20,
      annotation: "complete",
      m: 0.8,
      decay: 12,
      reason: "用例覆盖",
      repeat: 2,
      seed: 42,
      methods: structuredClone(task.draft.methods),
    };
    const row = rows().at(-1)!;
    expect(row.status).toBe("待启动");
    expect(row.scope).toBe("10–20 · 11 张");
    expect(row.rule).toBe("mAP ≥ 0.80 · 退化 ≤ 12%");
    expect(row.method).toContain("重复 2 次");
    expect(projectCaseSummary(rows()).configured).toBe(3);
    task.draft.caseConfigs.c2.end = 1;
    expect(rows().at(-1)!.scope).toBe("输入范围待确认");
  });

  it("运行快照按当前用例的重复轮次汇总，不把首条执行单元当成总次数", () => {
    const task = data.tasks.find((t) => t.id === "TASK-DEMO-001")!;
    const units = task.runs[0].snapshot.units;
    const unit = units.find((u) => u.caseId === "c2")!;
    units.push({ ...unit, id: 999, repeat: 3 });
    expect(
      rows().find((r) => r.task.id === task.id && r.caseId === "c2")!.method,
    ).toContain("重复 3 次");
  });

  it("空项目显示零统计，未保存的空输入不伪造样本数", () => {
    expect(projectCaseSummary([])).toEqual({
      referenced: 0,
      configured: 0,
      pending: 0,
      running: 0,
    });
    const task = data.tasks.find((t) => t.id === "TASK-DEMO-013")!;
    task.draft.dataCount = 0;
    expect(rows().at(-1)!.scope).toBe("尚未选择输入");
  });
});
