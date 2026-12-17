import { automatic } from "./rules";
import type { Report } from "./types";

/** Resolve the preview exclusively from the report's frozen scope and snapshot. */
export function reportPreviewScope(report: Report) {
  const selected = new Set(report.range);
  const cases = report.source.config.cases.filter((c) => selected.has(c.id));
  const units = report.source.units.filter((u) =>
    cases.some((c) => c.id === u.caseId),
  );
  const missing =
    !cases.length ||
    cases.length !== selected.size ||
    cases.some((c) => !units.some((u) => u.caseId === c.id));
  return {
    cases,
    units,
    decision: missing ? "待完整判定" : automatic(units),
    description:
      report.kind === "formal"
        ? "完整运行"
        : cases.map((c) => c.name).join("；") || "未提供范围",
  };
}

/** The supplied legacy demo prototype binds cases without a version field to v1. */
export function reportCaseReference(
  entry: Report["source"]["config"]["cases"][number],
  demo: boolean,
) {
  const frozen = entry as typeof entry & {
    version?: string;
    knowledgeRef?: string;
  };
  const version =
    frozen.version ||
    frozen.knowledgeRef?.split("@").at(1) ||
    (demo ? "v1" : "");
  return {
    version,
    href: version
      ? "/knowledge?view=cases&case=" +
        encodeURIComponent(frozen.knowledgeRef || entry.code + "@" + version)
      : null,
  };
}

export function reportExecutionSummary(report: Report) {
  const { cases, units } = reportPreviewScope(report);
  const source = report.source;
  const states: Record<string, string> = {
    QUEUED: "计划排队",
    RUNNING: "执行中",
    PAUSED: "已暂停",
    SUCCEEDED: "执行完成",
    FAILED: "执行异常",
    TERMINATED: "已终止",
    UNKNOWN: "状态未确认",
  };
  return {
    state: states[source.runState] || source.runState,
    completed: units.filter((unit) => unit.done).length,
    total: units.length,
    reviewed: cases.filter((c) => source.reviews[c.id]?.length).length,
    caseCount: cases.length,
    evidence:
      source.sealed && source.evidenceComplete
        ? (source.config.demo ? "演示" : "") + "结果封存、证据索引完整"
        : "存在封存或证据缺口",
    failedUnits: units
      .filter((unit) => unit.verdict === "未通过")
      .map((unit) => unit.label)
      .join("、"),
    manualConclusion: cases
      .map(
        (c) =>
          c.name + " " + (source.reviews[c.id]?.at(-1)?.verdict || "待复核"),
      )
      .join("；"),
  };
}

export function reportEvidenceIndex(report: Report) {
  const scope = reportPreviewScope(report);
  return {
    demo: report.source.config.demo,
    reportId: report.id,
    version: report.version,
    run: report.source.config.runId,
    range: [...report.range],
    config: report.source.config,
    units: scope.units,
    reviews: Object.fromEntries(
      scope.cases.map((c) => [c.id, report.source.reviews[c.id] || []]),
    ),
    rawFilesAvailable: false,
    checksum: null,
  };
}
