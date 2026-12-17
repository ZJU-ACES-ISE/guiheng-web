import { beforeEach, describe, expect, it } from "vitest";
import { readDemo } from "../../src/features/platform/demoRepository";
import {
  auditCSVRows,
  auditDateError,
  auditPerson,
  auditResult,
  defaultAuditFilters,
  filterAuditLogs,
} from "../../src/features/platform/systemAudit";
import type { Platform } from "../../src/features/platform/types";
let data: Platform;
beforeEach(() => {
  localStorage.clear();
  data = readDemo();
});
const query = (overrides = {}) => ({ ...defaultAuditFilters, ...overrides });
describe("操作日志查询与导出", () => {
  it("独立审计样例排序不改变源数据或本机命令记录", () => {
    const before = JSON.stringify(data);
    const desc = filterAuditLogs(data, query());
    const asc = filterAuditLogs(data, query({ sort: "asc" }));
    expect(desc).toHaveLength(18);
    expect(desc[0].id).toBe("AUDIT-DEMO-0001");
    expect(asc.map((l) => l.id)).toEqual(desc.map((l) => l.id).reverse());
    expect(JSON.stringify(data)).toBe(before);
  });
  it("操作人、类型、项目、结果和搜索交集正确，支持请求和日志编号", () => {
    const log = data.system.logs[0];
    const filters = query({
      actor: log.actor,
      action: log.action,
      project: log.project,
      outcome: log.result,
      search: "  audit-demo-0001  ",
    });
    expect(filterAuditLogs(data, filters)).toEqual([log]);
    expect(filterAuditLogs(data, { ...filters, outcome: "failure" })).toEqual(
      [],
    );
    expect(
      filterAuditLogs(data, query({ search: log.request })),
    ).toContainEqual(log);
    expect(
      filterAuditLogs(data, query({ search: "测试负责人 A" })),
    ).toContainEqual(log);
    expect(filterAuditLogs(data, query({ search: "<script>" }))).toEqual([]);
  });
  it("按显示时区筛选，同日包含零点到最后一秒，不误取相邻日", () => {
    const base = data.system.logs[0];
    data.system.logs = [
      { ...base, id: "before", at: "2026-09-11T15:59:59Z" },
      { ...base, id: "start", at: "2026-09-11T16:00:00Z" },
      { ...base, id: "end", at: "2026-09-12T15:59:59Z" },
      { ...base, id: "after", at: "2026-09-12T16:00:00Z" },
    ];
    expect(
      filterAuditLogs(
        data,
        query({ dateFrom: "2026-09-12", dateTo: "2026-09-12", sort: "asc" }),
        "Asia/Shanghai",
      ).map((l) => l.id),
    ).toEqual(["start", "end"]);
    expect(
      filterAuditLogs(
        data,
        query({ dateTo: "2026-09-11" }),
        "Asia/Shanghai",
      ).map((l) => l.id),
    ).toEqual(["before"]);
    expect(
      filterAuditLogs(
        data,
        query({ dateFrom: "2026-09-13" }),
        "Asia/Shanghai",
      ).map((l) => l.id),
    ).toEqual(["after"]);
  });
  it("拒绝颠倒、非法和不存在的日期", () => {
    const reversed = query({ dateFrom: "2026-09-13", dateTo: "2026-09-12" });
    expect(auditDateError(reversed)).toBe("开始日期不能晚于结束日期。");
    expect(filterAuditLogs(data, reversed)).toEqual([]);
    for (const dateFrom of ["invalid", "2026-02-30", "2026-13-01"]) {
      expect(auditDateError(query({ dateFrom }))).toBe("请输入有效日期。");
      expect(filterAuditLogs(data, query({ dateFrom }))).toEqual([]);
    }
  });
  it("失败别名可筛选，未知结果不显示成功，缺失信息保留未知", () => {
    const log = data.system.logs[0];
    data.system.logs = [
      { ...log, actor: "missing", at: "invalid", result: "failed" },
    ];
    expect(filterAuditLogs(data, query({ outcome: "failure" }))).toHaveLength(
      1,
    );
    expect(filterAuditLogs(data, query({ dateFrom: "2026-09-12" }))).toEqual(
      [],
    );
    expect(auditResult("unexpected")).toEqual({
      label: "待确认",
      tone: "amber",
    });
    expect(auditPerson(data, "missing")).toEqual({
      name: "missing",
      role: "角色未提供",
    });
    expect(auditCSVRows(data, data.system.logs)[1][1]).toBe("未提供");
  });
  it("导出包含全部匹配行和中文字段，查询后分页不限制导出", () => {
    const rows = filterAuditLogs(data, query({ outcome: "success" }));
    expect(rows.length).toBeGreaterThan(6);
    const csv = auditCSVRows(data, rows, "Asia/Shanghai");
    expect(csv).toHaveLength(rows.length + 1);
    expect(csv[1].slice(0, 5)).toEqual([
      "AUDIT-DEMO-0001",
      "2026-09-12 11:26:18",
      "测试负责人 A",
      "测试负责人",
      "项目配置保存",
    ]);
    expect(
      csv.slice(1).every((r) => r[7] === "成功" && r[11] === "独立演示样例"),
    ).toBe(true);
    expect(csv.at(-1)?.[0]).toBe(rows.at(-1)?.id);
    rows[0].object = "后来修改";
    expect(csv[1][5]).toBe("道路感知模型验证");
  });
});
