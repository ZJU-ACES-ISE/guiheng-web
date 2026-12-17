import { describe, expect, it } from "vitest";
import { samples } from "../../src/features/platform/demoRepository";
import {
  metricReady,
  metricStatus,
  filterMetrics,
} from "../../src/features/platform/executionMetrics";
const base = samples["RUN-DEMO-001"][0];

describe("指标计算阶段的就绪状态", () => {
  it("完成且有限的指标可查看，不依赖阈值通过", () => {
    expect(
      metricReady({ ...base, done: true, value: 0, verdict: "未通过" }),
    ).toBe(true);
    expect(
      metricStatus({ ...base, done: true, value: 0.64, verdict: "未通过" }),
    ).toEqual({ label: "可查看", tone: "green" });
  });
  it.each([null, NaN, Infinity, -Infinity])(
    "完成但无有效指标时显示缺失：%s",
    (value) => {
      const unit = { ...base, done: true, value };
      expect(metricReady(unit)).toBe(false);
      expect(metricStatus(unit).label).toBe("指标缺失");
    },
  );
  it("未结束的单元即使有中间值也保持等待", () => {
    const unit = { ...base, done: false, value: 0.8 };
    expect(metricReady(unit)).toBe(false);
    expect(metricStatus(unit).label).toBe("等待单元结束");
  });
  it("筛选区分就绪与缺失，不修改输入快照", () => {
    const units = [
      { ...base, id: 1, done: true, value: 0.8 },
      { ...base, id: 2, done: true, value: null },
      { ...base, id: 3, done: false, value: 0.8 },
    ];
    const before = structuredClone(units);
    expect(filterMetrics(units, "ready").map((u) => u.id)).toEqual([1]);
    expect(filterMetrics(units, "pending").map((u) => u.id)).toEqual([2, 3]);
    expect(filterMetrics(units, "all")).toEqual(units);
    expect(filterMetrics([], "ready")).toEqual([]);
    expect(filterMetrics(units, "unknown")).toEqual(units);
    expect(units).toEqual(before);
  });
});
