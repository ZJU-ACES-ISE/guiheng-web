import type { UnitResult } from "./types";

/** Metric availability is independent of the threshold verdict. */
export function metricReady(unit: UnitResult) {
  return (
    unit.done && typeof unit.value === "number" && Number.isFinite(unit.value)
  );
}

export function metricStatus(unit: UnitResult) {
  if (metricReady(unit)) return { label: "可查看", tone: "green" };
  return unit.done
    ? { label: "指标缺失", tone: "amber" }
    : { label: "等待单元结束", tone: "neutral" };
}

export function filterMetrics(units: UnitResult[], filter: string) {
  return units.filter((unit) =>
    filter === "ready"
      ? metricReady(unit)
      : filter === "pending"
        ? !metricReady(unit)
        : true,
  );
}
