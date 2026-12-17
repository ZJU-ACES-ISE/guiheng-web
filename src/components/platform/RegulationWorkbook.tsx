import { useRef, useState, type ComponentRef } from "react";
import { Button, Checkbox, Drawer, Empty, Input, Select, Tabs } from "antd";
import { CaretLeft, CaretRight, X } from "@phosphor-icons/react";
import type { Platform } from "@/features/platform/types";
import {
  filterRegulationRows,
  regulationCell,
  regulationPage,
  type RegulationRow,
  type RegulationSheet,
} from "@/features/platform/regulationWorkbook";
import { DataTable } from "./primitives";

export function RegulationWorkbook({
  regulations,
  sheetIndex,
  onSheetChange,
  onBack,
}: {
  regulations: Platform["regulations"];
  sheetIndex: number;
  onSheetChange: (index: number) => void;
  onBack: () => void;
}) {
  const sheet = regulations.sheets[sheetIndex];
  return (
    <>
      <h1 className="sr-only">EU AI Act 测试资料</h1>
      <section className="panel native-regulation-panel">
        <div className="native-regulation-heading">
          <Tabs
            className="native-regulation-tabs"
            activeKey={String(sheetIndex)}
            animated={false}
            tabBarGutter={30}
            onChange={(key) => onSheetChange(Number(key))}
            items={regulations.sheets.map((s, i) => ({
              key: String(i),
              label: (
                <span>
                  {s.name}
                  <span className="native-regulation-tab-count">
                    {s.rows.length}
                  </span>
                </span>
              ),
            }))}
          />
          <Button className="native-regulation-return" onClick={onBack}>
            返回分类
          </Button>
        </div>
        {sheet ? (
          <SheetView
            key={sheetIndex}
            sheet={sheet}
            summary={sheetIndex === 1}
          />
        ) : (
          <Empty description="工作表内容不可用，请返回分类后重试。" />
        )}
      </section>
      <p className="native-regulation-source">
        来源：{regulations.sourceName} · {sheet?.name} ·
        原表空白字段保留为空，不自动补齐。
      </p>
    </>
  );
}
function Cell({ value }: { value: string | null | undefined }) {
  const text = regulationCell(value);
  return text === null ? (
    <span className="native-regulation-blank">原表未填写</span>
  ) : (
    <>{text}</>
  );
}
function SheetView({
  sheet,
  summary,
}: {
  sheet: RegulationSheet;
  summary: boolean;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<RegulationRow | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const table = useRef<HTMLDivElement>(null);
  const searchInput = useRef<ComponentRef<typeof Input>>(null);
  const rows = filterRegulationRows(sheet, search, filter);
  const paged = regulationPage(rows, page);
  function scrollTableToStart() {
    table.current
      ?.querySelector(".ant-table-body")
      ?.scrollTo({ top: 0, left: 0 });
  }
  function reset() {
    setSearch("");
    setFilter("all");
    setPage(1);
    scrollTableToStart();
    searchInput.current?.focus();
  }
  function closeDetail() {
    setDetail(null);
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }
  const widths = summary
    ? ["25%", "32%", 120, undefined]
    : [118, 145, 168, undefined, 235, 215];
  return (
    <>
      <div className="native-regulation-toolbar">
        <Input
          ref={searchInput}
          aria-label="搜索当前工作表"
          allowClear
          value={search}
          placeholder={
            summary
              ? "搜索任务书要求、覆盖情况或待补充内容"
              : "搜索用例编号、名称或表格内容"
          }
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
            scrollTableToStart();
          }}
        />
        <Select
          aria-label={summary ? "原表结论" : "测试领域"}
          value={filter}
          onChange={(value) => {
            setFilter(value);
            setPage(1);
            scrollTableToStart();
          }}
          options={[
            {
              value: "all",
              label: summary ? "全部结论（原表）" : "全部测试领域",
            },
            ...[
              ...new Set(sheet.rows.map((row) => row.cells[2]).filter(Boolean)),
            ].map((value) => ({ value, label: value })),
          ]}
        />
        <Button type="link" onClick={reset}>
          重置
        </Button>
        <Checkbox
          checked={expanded}
          onChange={(e) => setExpanded(e.target.checked)}
        >
          展开全部内容
        </Checkbox>
      </div>
      <div className="native-regulation-meta">
        <span role="status">
          {rows.length === sheet.rows.length
            ? "共 " + rows.length + " 条"
            : "匹配 " + rows.length + " / " + sheet.rows.length + " 条"}{" "}
          · {sheet.headers.length} 个原表字段
        </span>
        <span>表格可左右滚动 · 查看全文可阅读完整记录</span>
      </div>
      {rows.length ? (
        <div ref={table}>
          <DataTable<RegulationRow>
            className={
              "native-regulation-table " +
              (summary ? "native-regulation-summary " : "") +
              (expanded ? "native-regulation-expanded" : "")
            }
            rowKey={(row) => String(row.sourceRow)}
            dataSource={paged.rows}
            pagination={false}
            tableLayout="fixed"
            scroll={{
              x: summary ? 1000 : 1450,
              y: 542,
              scrollToFirstRowOnChange: true,
            }}
            columns={[
              ...sheet.headers.map((title, index) => ({
                key: String(index),
                title,
                width: widths[index],
                render: (_: unknown, row: RegulationRow) => (
                  <div
                    className={
                      "native-regulation-cell " +
                      (index === (summary ? 0 : 1)
                        ? "native-regulation-cell-title"
                        : "") +
                      (!summary && index === 0 ? " native-regulation-code" : "")
                    }
                  >
                    <Cell value={row.cells[index]} />
                  </div>
                ),
              })),
              {
                key: "action",
                title: "操作",
                width: 90,
                fixed: "right",
                render: (_, row) => (
                  <Button
                    type="link"
                    aria-label={
                      "查看全文：" +
                      (row.cells[summary ? 0 : 1] ||
                        "原表第 " + row.sourceRow + " 行")
                    }
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      setDetail(row);
                    }}
                  >
                    查看全文
                  </Button>
                ),
              },
            ]}
          />
        </div>
      ) : (
        <div className="native-regulation-empty">
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <>
                <strong>没有匹配的记录</strong>
                <p>请调整关键词或筛选条件。</p>
              </>
            }
          />
          <Button onClick={reset}>清除筛选</Button>
        </div>
      )}
      <footer className="native-regulation-pagination">
        <span>每页 10 条 · 按原表顺序展示</span>
        <div>
          <Button
            aria-label="上一页"
            icon={<CaretLeft size={13} aria-hidden />}
            disabled={paged.current === 1}
            onClick={() => {
              setPage(paged.current - 1);
              scrollTableToStart();
            }}
          />
          <span aria-live="polite">
            {paged.current} / {paged.total}
          </span>
          <Button
            aria-label="下一页"
            icon={<CaretRight size={13} aria-hidden />}
            disabled={paged.current === paged.total}
            onClick={() => {
              setPage(paged.current + 1);
              scrollTableToStart();
            }}
          />
        </div>
      </footer>
      <Drawer
        rootClassName="native-regulation-drawer"
        width={760}
        open={!!detail}
        destroyOnHidden
        onClose={closeDetail}
        closeIcon={<X size={18} aria-hidden />}
        afterOpenChange={(visible) => {
          if (visible) {
            // Drawer owns the scroll container; make the read-only content keyboard-scrollable.
            const body = document.querySelector<HTMLElement>(
              ".native-regulation-drawer .ant-drawer-body",
            );
            body?.setAttribute("tabindex", "0");
            body?.setAttribute("role", "region");
            body?.setAttribute("aria-label", "原表全文");
          } else {
            const element = trigger.current;
            trigger.current = null;
            queueMicrotask(() => element?.focus({ preventScroll: true }));
          }
        }}
        title={
          <div className="native-regulation-detail-title">
            <small>
              {sheet.name} · 原表第 {detail?.sourceRow} 行
            </small>
            <h2>{detail?.cells[summary ? 0 : 1] || "原表记录"}</h2>
          </div>
        }
        footer={
          <div className="native-regulation-detail-footer">
            <span>待完善 · 原表内容只读</span>
            <Button autoInsertSpace={false} onClick={closeDetail}>
              关闭
            </Button>
          </div>
        }
      >
        {detail && (
          <>
            <div className="native-regulation-detail-note">
              <span>待完善</span>以下内容与原表一致
            </div>
            <dl className="native-regulation-fields">
              {sheet.headers.map((header, index) => (
                <div key={header}>
                  <dt>
                    {header}
                    <small>
                      {String.fromCharCode(65 + index)}
                      {detail.sourceRow}
                    </small>
                  </dt>
                  <dd>
                    <Cell value={detail.cells[index]} />
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </Drawer>
    </>
  );
}
