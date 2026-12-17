import { useState } from "react";
import { Button, Input, Select, Space, Tabs, Tag } from "antd";
import { ArrowClockwise } from "@phosphor-icons/react";
import type { Platform } from "@/features/platform/types";
import type { SystemDetailSelection } from "@/features/platform/systemDetails";
import { formatTime } from "@/features/platform/time";
import { DataTable } from "./primitives";

type Storage = Platform["system"]["storages"][number];
type Adapter = Platform["system"]["adapters"][number];
type View = "storage" | "adapters";
type Tone = "green" | "red" | "amber" | "neutral";
const storageStates: Record<string, [string, Tone]> = {
  online: ["连接正常", "green"],
  error: ["连接异常", "red"],
  offline: ["连接离线", "red"],
  maintenance: ["维护中", "amber"],
};
const adapterStates: Record<string, [string, Tone]> = {
  enabled: ["已启用", "green"],
  pending: ["待接入", "amber"],
  disabled: ["已停用", "neutral"],
};
function IntegrationStatus({
  state,
  storage,
}: {
  state: string;
  storage: boolean;
}) {
  const [label, tone] = (storage ? storageStates : adapterStates)[state] || [
    "状态未确认",
    "neutral",
  ];
  return (
    <Tag bordered={false} className={"native-integrations-status " + tone}>
      <span aria-hidden="true" />
      {label}
    </Tag>
  );
}
function checkedTime(value: string) {
  if (/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    const time = formatTime(value, "HH:mm");
    return time === "Invalid Date" ? "未提供" : time;
  }
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(value)
    ? value.slice(11, 16)
    : "未提供";
}
const validCapacity = (value: number | null) =>
  value !== null && Number.isFinite(value) && value >= 0;

export function SystemIntegrationsPanel({
  data,
  initialView = "storage",
  onRefresh,
  onDetail,
  onManage,
}: {
  data: Platform;
  initialView?: View;
  onRefresh: () => Promise<unknown>;
  onDetail: (selection: SystemDetailSelection) => void;
  onManage?: (
    collection: "storages" | "adapters",
    record: Storage | Adapter,
  ) => void;
}) {
  const [view, setView] = useState<View>(initialView);
  const [filters, setFilters] = useState({
    storage: { search: "", state: "all" },
    adapters: { search: "", state: "all" },
  });
  const [refreshing, setRefreshing] = useState(false);
  function updateFilter(values: Partial<{ search: string; state: string }>) {
    setFilters((current) => ({
      ...current,
      [view]: { ...current[view], ...values },
    }));
  }
  function matches(values: string[], state: string, scope: View) {
    const filter = filters[scope];
    return (
      (filter.state === "all" || filter.state === state) &&
      values
        .join(" ")
        .toLocaleLowerCase()
        .includes(filter.search.trim().toLocaleLowerCase())
    );
  }
  const storages = data.system.storages.filter((s) =>
    matches([s.name, s.id, s.alias], s.state, "storage"),
  );
  const adapters = data.system.adapters.filter((a) =>
    matches([a.name, a.id, a.type, a.version], a.state, "adapters"),
  );
  const storage = view === "storage";
  const toolbar = (
    <div className="native-integrations-toolbar">
      <Input
        aria-label={storage ? "搜索存储" : "搜索适配器"}
        placeholder={
          storage ? "搜索存储名称、别名或编号" : "搜索适配器名称、类别或版本"
        }
        value={filters[view].search}
        onChange={(e) => updateFilter({ search: e.target.value })}
        allowClear
      />
      <Select
        aria-label={storage ? "连接状态" : "适配器状态"}
        value={filters[view].state}
        onChange={(state) => updateFilter({ state })}
        options={[
          { value: "all", label: storage ? "全部连接状态" : "全部状态" },
          ...Object.entries(storage ? storageStates : adapterStates).map(
            ([value, [label]]) => ({ value, label }),
          ),
        ]}
      />
      <Button
        type="link"
        onClick={() => updateFilter({ search: "", state: "all" })}
      >
        重置
      </Button>
      <span className="native-integrations-count" role="status">
        {storage ? storages.length : adapters.length} 项匹配记录
      </span>
      <Button
        icon={<ArrowClockwise size={14} aria-hidden="true" />}
        loading={refreshing}
        onClick={async () => {
          setRefreshing(true);
          try {
            await onRefresh();
          } finally {
            setRefreshing(false);
          }
        }}
      >
        刷新
      </Button>
    </div>
  );
  return (
    <section
      className="panel native-integrations-panel"
      aria-label="存储与适配器"
    >
      <Tabs
        className="native-integrations-tabs"
        activeKey={view}
        onChange={(key) => setView(key as View)}
        tabBarGutter={26}
        animated={false}
        items={[
          {
            key: "storage",
            label: (
              <span>
                受控存储
                <span className="native-integrations-inline-count">
                  {data.system.storages.length}
                </span>
              </span>
            ),
            children: (
              <>
                {storage && toolbar}
                <DataTable
                  className="native-integrations-table native-storage-table"
                  dataSource={storages}
                  pagination={false}
                  tableLayout="fixed"
                  scroll={{ x: 1050 }}
                  columns={[
                    {
                      title: "存储源",
                      width: "17.5%",
                      render: (_, s) => (
                        <>
                          <strong>{s.name}</strong>
                          <small className="cell-sub native-integrations-mono">
                            {s.alias || "未提供"}
                          </small>
                        </>
                      ),
                    },
                    {
                      title: "类型 / 用途",
                      width: "22.5%",
                      render: (_, s) => (
                        <>
                          {s.kind}
                          <small className="cell-sub">
                            {s.purpose || "未提供"}
                          </small>
                        </>
                      ),
                    },
                    {
                      title: "可用性",
                      width: "13%",
                      render: (_, s) => (
                        <>
                          <IntegrationStatus state={s.state} storage />
                          <small className="cell-sub">
                            检查于 {checkedTime(s.checked)}
                          </small>
                        </>
                      ),
                    },
                    {
                      title: "容量使用 · 示例",
                      width: "15%",
                      render: (_, s) => {
                        const known =
                          s.state === "online" && validCapacity(s.used);
                        const total = validCapacity(s.total)
                          ? s.total + " TB"
                          : "未知";
                        return (
                          <>
                            <span>
                              {known ? s.used + " / " + total : "未知"}
                            </span>
                            <small className="cell-sub">
                              {s.state !== "online"
                                ? "当前连接不可用"
                                : known
                                  ? "登记容量 " + total
                                  : "容量使用情况未提供"}
                            </small>
                          </>
                        );
                      },
                    },
                    {
                      title: "项目范围",
                      width: "16.5%",
                      render: (_, s) =>
                        s.projects
                          .map((id) =>
                            id === "all"
                              ? "全部项目"
                              : data.projects.find((p) => p.id === id)?.name ||
                                id,
                          )
                          .join("、") || "未授权项目",
                    },
                    {
                      title: "操作",
                      width: "15.5%",
                      render: (_, s) => (
                        <Space wrap>
                          <Button
                            type="link"
                            onClick={() =>
                              onDetail({ kind: "storage", id: s.id })
                            }
                          >
                            查看详情 ↗
                          </Button>
                          {onManage && (
                            <Button onClick={() => onManage("storages", s)}>
                              维护
                            </Button>
                          )}
                        </Space>
                      ),
                    },
                  ]}
                />
                <p className="native-integrations-note">
                  存储仅显示已登记别名与授权范围，不展示连接密钥或主机路径。
                </p>
              </>
            ),
          },
          {
            key: "adapters",
            label: (
              <span>
                平台适配器
                <span className="native-integrations-inline-count">
                  {data.system.adapters.length}
                </span>
              </span>
            ),
            children: (
              <>
                {!storage && toolbar}
                <DataTable
                  className="native-integrations-table native-adapters-table"
                  dataSource={adapters}
                  pagination={false}
                  tableLayout="fixed"
                  scroll={{ x: 1050 }}
                  columns={[
                    {
                      title: "平台适配器",
                      width: "31%",
                      render: (_, a) => (
                        <>
                          <strong>{a.name}</strong>
                          <small className="cell-sub">{a.capability}</small>
                        </>
                      ),
                    },
                    { title: "类型", width: "12%", dataIndex: "type" },
                    {
                      title: "版本",
                      width: "10%",
                      render: (_, a) => (
                        <span className="native-integrations-mono">
                          {a.version || "未提供"}
                        </span>
                      ),
                    },
                    {
                      title: "状态",
                      width: "12%",
                      render: (_, a) => (
                        <IntegrationStatus state={a.state} storage={false} />
                      ),
                    },
                    { title: "适用范围", width: "19.5%", dataIndex: "scope" },
                    {
                      title: "操作",
                      width: "15.5%",
                      render: (_, a) => (
                        <Space wrap>
                          <Button
                            type="link"
                            onClick={() =>
                              onDetail({ kind: "adapter", id: a.id })
                            }
                          >
                            查看版本 ↗
                          </Button>
                          {onManage && (
                            <Button onClick={() => onManage("adapters", a)}>
                              维护
                            </Button>
                          )}
                        </Space>
                      ),
                    },
                  ]}
                />
                <p className="native-integrations-note">
                  平台适配器是执行插件；模型契约修订是某个模型版本的输入输出等配置，两者分别管理。
                </p>
              </>
            ),
          },
        ]}
      />
    </section>
  );
}
