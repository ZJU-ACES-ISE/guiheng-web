import dayjs from "dayjs";
import type { Platform } from "./types";
import { userTimezone } from "./time";

export type AuditLog = Platform["system"]["logs"][number];
export type AuditFilters = {
  search: string;
  actor: string;
  action: string;
  outcome: string;
  project: string;
  dateFrom: string;
  dateTo: string;
  sort: "desc" | "asc";
};
export const defaultAuditFilters: AuditFilters = {
  search: "",
  actor: "all",
  action: "all",
  outcome: "all",
  project: "all",
  dateFrom: "",
  dateTo: "",
  sort: "desc",
};
export const auditResults: Record<string, { label: string; tone: string }> = {
  success: { label: "成功", tone: "green" },
  failure: { label: "失败", tone: "red" },
  failed: { label: "失败", tone: "red" },
  unknown: { label: "待确认", tone: "amber" },
  denied: { label: "已拒绝", tone: "neutral" },
};
export const auditResult = (value: string) =>
  auditResults[value] || auditResults.unknown;
export function auditDateError(filters: AuditFilters) {
  for (const value of [filters.dateFrom, filters.dateTo]) {
    if (
      value &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !dayjs(value).isValid() ||
        dayjs(value).format("YYYY-MM-DD") !== value)
    ) {
      return "请输入有效日期。";
    }
  }
  return filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
    ? "开始日期不能晚于结束日期。"
    : "";
}
export function auditPerson(data: Platform, actor: string) {
  const role = data.system.roles.find((r) => r.id === actor);
  return {
    name: role?.user || actor || "未提供",
    role: role?.name || "角色未提供",
  };
}
export function auditProject(data: Platform, project: string) {
  return project === "all"
    ? "全部项目"
    : data.projects.find((p) => p.id === project)?.name || project || "未提供";
}
export function filterAuditLogs(
  data: Platform,
  filters: AuditFilters,
  timeZone = userTimezone,
) {
  if (auditDateError(filters)) return [];
  const query = filters.search.trim().toLocaleLowerCase();
  // The system prototype contains independent examples. Command audit history stays intact in data.audit.
  return data.system.logs
    .filter((log) => {
      const person = auditPerson(data, log.actor);
      const validTime = dayjs(log.at).isValid();
      const date = validTime
        ? dayjs.utc(log.at).tz(timeZone).format("YYYY-MM-DD")
        : "";
      return (
        (filters.actor === "all" || log.actor === filters.actor) &&
        (filters.action === "all" || log.action === filters.action) &&
        (filters.outcome === "all" ||
          (log.result === "failed" ? "failure" : log.result) ===
            filters.outcome) &&
        (filters.project === "all" || log.project === filters.project) &&
        (!(filters.dateFrom || filters.dateTo) ||
          (validTime &&
            (!filters.dateFrom || date >= filters.dateFrom) &&
            (!filters.dateTo || date <= filters.dateTo))) &&
        [
          log.id,
          log.action,
          log.object,
          log.objectId,
          log.request,
          log.reason,
          person.name,
          person.role,
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query)
      );
    })
    .sort((a, b) => {
      const left = Date.parse(a.at),
        right = Date.parse(b.at);
      if (!Number.isFinite(left)) return Number.isFinite(right) ? 1 : 0;
      if (!Number.isFinite(right)) return -1;
      return filters.sort === "asc" ? left - right : right - left;
    });
}
export function auditCSVRows(
  data: Platform,
  logs: AuditLog[],
  timeZone = userTimezone,
) {
  return [
    [
      "日志编号",
      "操作时间（" + timeZone + "）",
      "操作人",
      "角色",
      "操作类型",
      "操作对象",
      "对象编号",
      "结果",
      "项目",
      "请求编号",
      "说明",
      "数据来源",
    ],
    ...logs.map((log) => {
      const person = auditPerson(data, log.actor);
      return [
        log.id,
        dayjs(log.at).isValid()
          ? dayjs.utc(log.at).tz(timeZone).format("YYYY-MM-DD HH:mm:ss")
          : "未提供",
        person.name,
        person.role,
        log.action,
        log.object,
        log.objectId,
        auditResult(log.result).label,
        auditProject(data, log.project),
        log.request,
        log.reason,
        "独立演示样例",
      ];
    }),
  ];
}
