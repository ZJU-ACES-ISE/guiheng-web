import { useState } from "react";
import { Button, Empty, Input, Select, Tag } from "antd";
import { ArrowClockwise, CaretLeft, CaretRight } from "@phosphor-icons/react";
import type { Platform } from "@/features/platform/types";
import { formatTime } from "@/features/platform/time";
import {
  auditCSVRows,
  auditDateError,
  auditPerson,
  auditProject,
  auditResult,
  defaultAuditFilters,
  filterAuditLogs,
  type AuditFilters,
} from "@/features/platform/systemAudit";
import { DataTable } from "./primitives";
import { downloadCSV, ExportDialog } from "./exports";

type ExportValues = { purpose: string; format: string; redacted: boolean };
export function SystemAuditPanel({
  data,
  onRefresh,
  onDetail,
  canExport,
  busy,
  onAuthorizeExport,
}: {
  data: Platform;
  onRefresh: () => unknown;
  onDetail: (id: string) => void;
  canExport: boolean;
  busy: boolean;
  onAuthorizeExport: (values: ExportValues, ids: string[]) => Promise<boolean>;
}) {
  const [filters, setFilters] = useState(defaultAuditFilters);
  const [page, setPage] = useState(1);
  const [exportSnapshot, setExportSnapshot] = useState<{
    rows: string[][];
    ids: string[];
  } | null>(null);
  const rows = filterAuditLogs(data, filters);
  const error = auditDateError(filters);
  const pages = Math.max(1, Math.ceil(rows.length / 6));
  const current = Math.min(page, pages);
  function update(patch: Partial<AuditFilters>) {
    setFilters((value) => ({ ...value, ...patch }));
    setPage(1);
  }
  function reset() {
    setFilters(defaultAuditFilters);
    setPage(1);
  }
  return (
    <>
      <div className="native-audit-summary">
        <p>
          <strong>操作日志已向所有角色开放</strong>
          <span>支持筛选、查看记录与导出当前结果</span>
        </p>
        <p>演示记录只读留存</p>
      </div>
      <section className="panel native-audit-panel" aria-label="操作日志列表">
        <div className="native-audit-toolbar">
          <Input
            allowClear
            aria-label="搜索操作日志"
            placeholder="搜索对象、日志或请求编号"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
          />
          <Select
            className="native-audit-actor"
            aria-label="操作人"
            value={filters.actor}
            onChange={(actor) => update({ actor })}
            options={[
              { value: "all", label: "全部操作人" },
              ...data.system.roles.map((r) => ({ value: r.id, label: r.user })),
            ]}
          />
          <Select
            className="native-audit-action"
            aria-label="操作类型"
            value={filters.action}
            onChange={(action) => update({ action })}
            options={[
              { value: "all", label: "全部操作类型" },
              ...[...new Set(data.system.logs.map((l) => l.action))].map(
                (value) => ({ value, label: value }),
              ),
            ]}
          />
          <Select
            className="native-audit-outcome"
            aria-label="操作结果"
            value={filters.outcome}
            onChange={(outcome) => update({ outcome })}
            options={[
              { value: "all", label: "全部结果" },
              ...["success", "failure", "unknown", "denied"].map((value) => ({
                value,
                label: auditResult(value).label,
              })),
            ]}
          />
          <Button type="link" onClick={reset}>
            重置
          </Button>
          <Button
            disabled={!canExport || !!error || !rows.length}
            onClick={() =>
              setExportSnapshot({
                rows: auditCSVRows(data, rows),
                ids: rows.map((r) => r.id),
              })
            }
          >
            导出筛选结果
          </Button>
          <Button
            icon={<ArrowClockwise size={14} aria-hidden />}
            onClick={() => onRefresh()}
          >
            刷新
          </Button>
        </div>
        <div className="native-audit-toolbar native-audit-secondary">
          <div className="native-audit-dates">
            <span>日期</span>
            <input
              type="date"
              aria-label="开始日期"
              aria-invalid={!!error}
              aria-describedby={error ? "audit-date-error" : undefined}
              value={filters.dateFrom}
              onChange={(e) => update({ dateFrom: e.target.value })}
            />
            <span aria-hidden>—</span>
            <input
              type="date"
              aria-label="结束日期"
              aria-invalid={!!error}
              aria-describedby={error ? "audit-date-error" : undefined}
              value={filters.dateTo}
              onChange={(e) => update({ dateTo: e.target.value })}
            />
          </div>
          <Select
            className="native-audit-project"
            aria-label="日志项目范围"
            value={filters.project}
            onChange={(project) => update({ project })}
            options={[
              { value: "all", label: "全部项目" },
              ...[...new Set(data.system.logs.map((l) => l.project))]
                .filter(Boolean)
                .map((value) => ({ value, label: auditProject(data, value) })),
            ]}
          />
          <Select
            className="native-audit-sort"
            aria-label="时间排序"
            value={filters.sort}
            onChange={(sort) => update({ sort })}
            options={[
              { value: "desc", label: "时间从新到旧" },
              { value: "asc", label: "时间从旧到新" },
            ]}
          />
          <span className="native-audit-count" role="status">
            {rows.length} 条匹配 · 示例审计记录
          </span>
        </div>
        {error && (
          <p id="audit-date-error" className="native-audit-error" role="alert">
            {error}
          </p>
        )}
        {rows.length ? (
          <DataTable
            className="native-audit-table"
            dataSource={rows.slice((current - 1) * 6, current * 6)}
            pagination={false}
            tableLayout="fixed"
            scroll={{ x: 1080 }}
            columns={[
              {
                title: "操作时间",
                width: "20.5%",
                render: (_, log) => (
                  <>
                    <time className="native-audit-mono" dateTime={log.at}>
                      {formatTime(log.at, "YYYY-MM-DD HH:mm:ss")}
                    </time>
                    <small className="cell-sub native-audit-mono">
                      {log.id}
                    </small>
                  </>
                ),
              },
              {
                title: "操作人",
                width: "15%",
                render: (_, log) => {
                  const person = auditPerson(data, log.actor);
                  return (
                    <>
                      <span>{person.name}</span>
                      <small className="cell-sub">{person.role}</small>
                    </>
                  );
                },
              },
              { title: "操作类型", width: "13.5%", dataIndex: "action" },
              {
                title: "操作对象",
                width: "26%",
                render: (_, log) => (
                  <>
                    <strong>{log.object || "未提供"}</strong>
                    <small className="cell-sub native-audit-mono">
                      {log.objectId || "未提供"}
                    </small>
                  </>
                ),
              },
              {
                title: "结果",
                width: "10%",
                render: (_, log) => {
                  const result = auditResult(log.result);
                  return (
                    <Tag
                      bordered={false}
                      className={"native-audit-status " + result.tone}
                    >
                      <span aria-hidden />
                      {result.label}
                    </Tag>
                  );
                },
              },
              {
                title: "操作",
                width: "15%",
                render: (_, log) => (
                  <Button type="link" onClick={() => onDetail(log.id)}>
                    查看记录 ↗
                  </Button>
                ),
              },
            ]}
          />
        ) : (
          <div className="native-audit-empty">
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <>
                  <strong>{error ? "请调整查询日期" : "没有匹配的日志"}</strong>
                  <p>{error || "试试扩大日期范围，或清除操作人和结果筛选。"}</p>
                </>
              }
            />
          </div>
        )}
        <footer className="native-audit-pagination">
          <span>每页 6 条 · 日志只读留存</span>
          <div>
            <Button
              aria-label="上一页"
              icon={<CaretLeft size={14} aria-hidden />}
              disabled={current <= 1}
              onClick={() => setPage(current - 1)}
            />
            <span aria-live="polite">
              {current} / {pages}
            </span>
            <Button
              aria-label="下一页"
              icon={<CaretRight size={14} aria-hidden />}
              disabled={current >= pages}
              onClick={() => setPage(current + 1)}
            />
          </div>
        </footer>
      </section>
      <ExportDialog
        open={!!exportSnapshot}
        onClose={() => setExportSnapshot(null)}
        title="导出筛选结果"
        formats={["CSV"]}
        scope={
          "当前筛选 · " + (exportSnapshot?.ids.length || 0) + " 条示例审计记录"
        }
        busy={busy}
        onExport={async (values) => {
          if (
            canExport &&
            exportSnapshot &&
            (await onAuthorizeExport(values, exportSnapshot.ids))
          ) {
            downloadCSV("操作日志.csv", exportSnapshot.rows);
            setExportSnapshot(null);
          }
        }}
      />
    </>
  );
}
