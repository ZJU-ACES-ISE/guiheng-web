import { useState } from "react";
import { App, Button, Input, Tag } from "antd";
import {
  ArrowClockwise,
  CaretDown,
  CaretLeft,
  CaretRight,
} from "@phosphor-icons/react";
import type { KnowledgeEntry, Platform } from "@/features/platform/types";
import { errorMessage, usePlatform } from "@/features/platform/usePlatform";
import {
  caseTypeLabel,
  defaultKnowledgeFilters,
  filterKnowledge,
  knowledgePage,
  publishedKnowledge,
  type KnowledgeFilters,
} from "@/features/platform/knowledgeList";
import { DataTable } from "./primitives";

function CaseBadge({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: string;
}) {
  return (
    <Tag bordered={false} className={"native-case-badge " + tone}>
      <span aria-hidden="true" />
      {children}
    </Tag>
  );
}
export function KnowledgeCaseList({
  data,
  onDetail,
}: {
  data: Platform;
  onDetail: (entry: KnowledgeEntry) => void;
}) {
  const [filters, setFilters] = useState<KnowledgeFilters>(
    defaultKnowledgeFilters,
  );
  const [page, setPage] = useState(1),
    [more, setMore] = useState(false),
    [refreshing, setRefreshing] = useState(false);
  const { refetch } = usePlatform(),
    { message } = App.useApp();
  const entries = publishedKnowledge(data.knowledge.entries);
  const rows = filterKnowledge(data.knowledge.entries, filters),
    pagination = knowledgePage(rows, page);
  const counts = new Map<string, number>();
  entries.forEach((entry) =>
    counts.set(entry.code, (counts.get(entry.code) || 0) + 1),
  );
  const methodNames = new Map(
    data.knowledge.methods.map((method) => [method.id, method.name]),
  );
  function update(values: Partial<KnowledgeFilters>) {
    setFilters((current) => ({ ...current, ...values }));
    setPage(1);
  }
  async function refresh() {
    setRefreshing(true);
    try {
      await refetch().unwrap();
      message.success("测试用例列表已刷新");
    } catch (error) {
      message.error(errorMessage(error));
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <section className="panel native-case-library" aria-label="测试用例列表">
      <div className="native-case-filters">
        <label className="native-case-search" htmlFor="knowledge-case-search">
          搜索用例
          <Input
            id="knowledge-case-search"
            aria-label="搜索测试用例"
            placeholder="搜索名称、编号或版本"
            allowClear
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
          />
        </label>
        <label>
          测试类型
          <select
            aria-label="测试类型"
            value={filters.type}
            onChange={(e) => update({ type: e.target.value })}
          >
            <option value="all">全部类型</option>
            {[...new Set(entries.map((entry) => entry.type))].map((type) => (
              <option key={type} value={type}>
                {caseTypeLabel(type)}
              </option>
            ))}
          </select>
        </label>
        <label>
          适用任务
          <select
            aria-label="适用任务"
            value={filters.task}
            onChange={(e) => update({ task: e.target.value })}
          >
            <option value="all">全部任务</option>
            {[...new Set(entries.map((entry) => entry.task))].map((task) => (
              <option key={task}>{task}</option>
            ))}
          </select>
        </label>
        <label>
          测试方法
          <select
            aria-label="测试方法"
            value={filters.method}
            onChange={(e) => update({ method: e.target.value })}
          >
            <option value="all">全部方法</option>
            {data.knowledge.methods.map((method) => (
              <option key={method.id} value={method.id}>
                {method.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          发布状态
          <select
            aria-label="发布状态"
            value={filters.state}
            onChange={(e) => update({ state: e.target.value })}
          >
            <option value="all">已发布与历史</option>
            <option value="PUBLISHED">已发布</option>
            <option value="RETIRED">已停用</option>
          </select>
        </label>
        <Button
          aria-expanded={more}
          aria-controls="case-more-filters"
          onClick={() => setMore(!more)}
        >
          更多筛选 <CaretDown size={12} aria-hidden="true" />
        </Button>
        <Button
          type="link"
          onClick={() => {
            setFilters(defaultKnowledgeFilters);
            setPage(1);
          }}
        >
          重置
        </Button>
        <Button
          icon={<ArrowClockwise size={14} aria-hidden="true" />}
          loading={refreshing}
          onClick={refresh}
        >
          刷新
        </Button>
      </div>
      <div id="case-more-filters" className="native-case-more" hidden={!more}>
        <label>
          法规 / 测试要求
          <select
            aria-label="法规 / 测试要求"
            value={filters.basis}
            onChange={(e) => update({ basis: e.target.value })}
          >
            <option value="all">全部要求</option>
            {data.knowledge.bases.map((basis) => (
              <option key={basis.id} value={basis.id}>
                {basis.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          版本范围
          <select
            aria-label="版本范围"
            value={filters.versions}
            onChange={(e) =>
              update({
                versions: e.target.value as KnowledgeFilters["versions"],
              })
            }
          >
            <option value="current">每个用例最新发布版</option>
            <option value="all">所有已发布及历史版本</option>
          </select>
        </label>
      </div>
      <div className="native-case-summary">
        <span role="status">
          {rows.length} 个{filters.versions === "all" ? "版本" : "用例"} ·
          查看详情不自动选用
        </span>
        <span>无在用版本的用例显示停用状态</span>
      </div>
      <DataTable<KnowledgeEntry>
        dataSource={pagination.rows}
        pagination={false}
        rowClassName="native-case-row"
        tableLayout="fixed"
        scroll={{ x: 1080 }}
        columns={[
          {
            key: "name",
            title: "用例 / 版本",
            width: "29.3%",
            render: (_, entry) => (
              <>
                <Button
                  type="link"
                  className="native-case-name"
                  onClick={() => onDetail(entry)}
                >
                  {entry.name}
                </Button>
                <small>
                  {entry.code} / {entry.version}
                </small>
                <small>
                  {caseTypeLabel(entry.type)} · {entry.description}
                </small>
              </>
            ),
          },
          {
            key: "task",
            title: "适用任务与输入",
            width: "15%",
            render: (_, entry) => (
              <>
                {entry.task}
                <small>
                  {entry.execution} · {entry.input}
                </small>
              </>
            ),
          },
          {
            key: "method",
            title: "方法与规则",
            width: "18.4%",
            render: (_, entry) => (
              <>
                {entry.methods
                  .map((id) => methodNames.get(id) || id)
                  .join("、") || "方法待完善"}
                <small>{entry.rule || "规则待完善"}</small>
              </>
            ),
          },
          {
            key: "state",
            title: "发布状态",
            width: "8.3%",
            render: (_, entry) => (
              <>
                <CaseBadge
                  tone={entry.state === "PUBLISHED" ? "green" : "neutral"}
                >
                  {entry.state === "PUBLISHED" ? "已发布" : "已停用"}
                </CaseBadge>
                <small>{entry.publishedAt || "发布日期未提供"}</small>
              </>
            ),
          },
          {
            key: "execution",
            title: "执行能力",
            width: "21%",
            render: (_, entry) => {
              const available = entry.state === "PUBLISHED" && entry.executable;
              return (
                <>
                  <CaseBadge tone={available ? "cyan" : "neutral"}>
                    {entry.state === "RETIRED"
                      ? "不可新增引用"
                      : available
                        ? "容器离线可配置"
                        : "当前路径不支持"}
                  </CaseBadge>
                  <small>
                    {available
                      ? "选入任务时再次核验适配与类型"
                      : entry.reason || "当前执行路径尚未支持此用例"}
                  </small>
                </>
              );
            },
          },
          {
            key: "action",
            title: "操作",
            width: "8%",
            render: (_, entry) => (
              <>
                <Button
                  type="link"
                  className="native-case-detail"
                  onClick={() => onDetail(entry)}
                >
                  查看详情 ↗
                </Button>
                <small>{counts.get(entry.code)} 个可查版本</small>
              </>
            ),
          },
        ]}
      />
      <div className="native-case-pagination">
        <span>每页 5 项 · 共 {rows.length} 项</span>
        <nav aria-label="测试用例分页">
          <Button
            aria-label="上一页"
            disabled={pagination.current === 1}
            onClick={() => setPage(pagination.current - 1)}
            icon={<CaretLeft size={12} aria-hidden="true" />}
          />
          <span aria-live="polite">
            {pagination.current} / {pagination.total}
          </span>
          <Button
            aria-label="下一页"
            disabled={pagination.current === pagination.total}
            onClick={() => setPage(pagination.current + 1)}
            icon={<CaretRight size={12} aria-hidden="true" />}
          />
        </nav>
      </div>
    </section>
  );
}
