import type { Report } from "./types";

export const reportTabs = [
  ["all", "全部报告"],
  ["ready", "预览就绪"],
  ["pending", "生成与待确认"],
  ["attention", "需处理"],
] as const;

export function reportState(report: Report) {
  return report.fileState === "EXPIRED" ? "EXPIRED" : report.state;
}

export function reportStateLabel(report: Report) {
  const labels: Record<string, string> = {
    READY: "预览就绪",
    QUEUED: "排队中",
    GENERATING: "生成中",
    UNKNOWN: "结果待确认",
    FAILED: "生成失败",
    EXPIRED: "文件已过期",
  };
  const state = reportState(report);
  return labels[state] || state;
}

function matchesTab(report: Report, tab: string) {
  const state = reportState(report);
  return (
    tab === "all" ||
    (tab === "ready" && state === "READY") ||
    (tab === "pending" &&
      ["QUEUED", "GENERATING", "UNKNOWN"].includes(state)) ||
    (tab === "attention" && ["FAILED", "EXPIRED"].includes(state))
  );
}

export function reportList(
  reports: Report[],
  filters: {
    project: string;
    task: string;
    kind: string;
    tab: string;
    search: string;
  },
) {
  const scoped = reports.filter(
      (r) =>
        filters.project === "all" ||
        r.source.config.projectId === filters.project,
    ),
    search = filters.search.trim().toLowerCase();
  return {
    // Tab totals describe the current project, independently of the list search.
    counts: Object.fromEntries(
      reportTabs.map(([tab]) => [
        tab,
        scoped.filter((r) => matchesTab(r, tab)).length,
      ]),
    ),
    rows: scoped
      .filter(
        (r) =>
          (filters.task === "all" || r.source.config.taskId === filters.task) &&
          (filters.kind === "all" || r.kind === filters.kind) &&
          matchesTab(r, filters.tab) &&
          [r.title, r.id, r.source.config.taskName, r.source.config.runId].some(
            (s) => s.toLowerCase().includes(search),
          ),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export function reportReviewSummary(report: Report) {
  return report.source.config.cases
    .filter((c) => report.range.includes(c.id))
    .map((c) => {
      const label = c.name.includes("准确性")
          ? "准确性"
          : c.name.includes("鲁棒性")
            ? "鲁棒性"
            : c.name,
        revision = report.source.reviews[c.id]?.at(-1)?.revision;
      return label + " " + (revision == null ? "待复核" : "r" + revision);
    })
    .join(" / ");
}
