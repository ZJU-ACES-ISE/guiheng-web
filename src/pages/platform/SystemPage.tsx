import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
  Alert,
  App,
  Button,
  Empty,
  Form,
  Input,
  Modal,
  Progress,
  Select,
  Tabs,
  Tag,
} from "antd";
import {
  HardDrives,
  Users,
  Stack,
  FileText,
  Cpu,
  Warning,
  ArrowClockwise,
} from "@phosphor-icons/react";
import { usePlatform } from "@/features/platform/usePlatform";
import { formatTime } from "@/features/platform/time";
import { can } from "@/features/platform/rules";
import type { Platform } from "@/features/platform/types";
import { PageState } from "@/components/platform/feedback";
import {
  DataTable,
  MetricCard,
  StatusTag,
} from "@/components/platform/primitives";
import { SystemIntegrationsPanel } from "@/components/platform/SystemIntegrationsPanel";
import { SystemAuditPanel } from "@/components/platform/SystemAuditPanel";
import { SystemUsersPanel } from "@/components/platform/SystemUsersPanel";
import { SystemDetailDrawer } from "@/components/platform/SystemDetailDrawer";
import {
  systemDetail,
  type SystemDetailSelection,
} from "@/features/platform/systemDetails";
import { ExportDialog, downloadCSV } from "@/components/platform/exports";

function ResourceBadge({
  label,
  tone,
}: {
  label: string;
  tone: "green" | "amber" | "red";
}) {
  return (
    <Tag
      bordered={false}
      className={"status-label native-resource-badge " + tone}
    >
      <span aria-hidden="true" className="native-resource-dot" />
      {label}
    </Tag>
  );
}

function ResourceMeter({
  label,
  capacity,
  value,
  online,
}: {
  label: string;
  capacity: string;
  value: number | null;
  online: boolean;
}) {
  const known = online && value !== null && Number.isFinite(value);
  return (
    <div className="native-resource-meter">
      <div>
        <span>
          {label} <small>／ {capacity}</small>
        </span>
        <strong>{known ? value + "%" : "未知"}</strong>
      </div>
      {known ? (
        <Progress
          aria-label={label + " 使用率"}
          percent={value}
          showInfo={false}
          strokeColor={label === "CPU" ? "#065bff" : "#6e84b3"}
          trailColor="#d8dbe3"
          size="small"
        />
      ) : (
        <div
          className="native-resource-unknown"
          role="img"
          aria-label={label + " 当前负载未知"}
        />
      )}
    </div>
  );
}
export function SystemPage() {
  const query = usePlatform();
  return (
    <main id="main" className="workspace native-system-workspace" tabIndex={-1}>
      <PageState
        loading={query.isLoading}
        error={query.error}
        retry={query.refetch}
      >
        {query.data && <SystemContent data={query.data} />}
      </PageState>
    </main>
  );
}
function SystemContent({ data }: { data: Platform }) {
  const [params, setParams] = useSearchParams(),
    tab = ["storages", "adapters", "integrations"].includes(
      params.get("tab") || "",
    )
      ? "storage"
      : params.get("tab") || "resources",
    { role, execute, busy, refetch } = usePlatform(),
    { message } = App.useApp(),
    [search, setSearch] = useState(""),
    [state, setState] = useState("all"),
    [kind, setKind] = useState("all"),
    [userSearch, setUserSearch] = useState(""),
    [userRole, setUserRole] = useState("all"),
    [detail, setDetail] = useState<SystemDetailSelection | null>(null),
    [edit, setEdit] = useState<{
      collection: string;
      id: string;
      name: string;
      state: string;
    } | null>(null),
    [exportOpen, setExportOpen] = useState(false),
    [form] = Form.useForm();
  const listDetailTrigger = useRef<HTMLElement | null>(null);
  const nodes = data.system.nodes.filter(
    (n) =>
      [n.name, n.id, ...n.capabilities].join(" ").includes(search) &&
      (state === "all" || n.state === state) &&
      (kind === "all" || n.kind === kind),
  );
  const online = data.system.nodes.filter((n) => n.state === "online"),
    gpuTotal = online.reduce((n, r) => n + (r.gpuTotal || 0), 0),
    gpuFree = online.reduce(
      (n, r) => n + (r.gpuTotal || 0) - (r.gpuUsed || 0),
      0,
    ),
    slots = online.reduce(
      (n, r) => n + (r.slotsTotal || 0) - (r.slotsUsed || 0),
      0,
    );
  const attentionCount =
    data.system.nodes.filter((n) => n.state !== "online").length +
    data.system.storages.filter((s) => s.state !== "online").length;
  const users = data.system.users.filter(
    (u) =>
      [
        u.name,
        u.id,
        u.organization,
        data.system.roles.find((r) => r.id === u.role)?.name,
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(userSearch.trim().toLocaleLowerCase()) &&
      (userRole === "all" || u.role === userRole),
  );
  function manage(
    collection: string,
    record: { id: string; name: string; state: string },
  ) {
    setEdit({ collection, ...record });
    form.resetFields();
    form.setFieldsValue({ state: record.state });
  }
  return (
    <>
      <h1 className="sr-only">系统管理</h1>
      <div className="sys-topline">
        <Tabs
          className="sys-module-tabs native-section-tabs"
          tabBarGutter={0}
          animated={false}
          activeKey={tab}
          onChange={(key) => {
            setParams({ tab: key });
            setSearch("");
            setState("all");
          }}
          items={[
            {
              key: "resources",
              label: "运行资源",
              icon: <HardDrives size={18} aria-hidden="true" />,
            },
            {
              key: "users",
              label: "用户与角色",
              icon: <Users size={18} aria-hidden="true" />,
            },
            {
              key: "storage",
              label: "存储与适配器",
              icon: <Stack size={18} aria-hidden="true" />,
            },
            {
              key: "audit",
              label: "操作日志",
              icon: <FileText size={18} aria-hidden="true" />,
            },
          ]}
        />
        <span className="native-system-mode">
          示例环境 · {can(role, "system.write") ? "管理员可维护" : "全员可查"}
        </span>
      </div>
      {tab === "resources" && (
        <>
          <section className="sys-overview" aria-label="运行资源摘要">
            <div className="native-resource-stat">
              <MetricCard
                title="在线节点"
                value={online.length}
                unit={" / " + data.system.nodes.length}
                note="节点状态样例"
              />
              <span className="native-resource-icon">
                <HardDrives size={25} aria-hidden="true" />
              </span>
            </div>
            <div className="native-resource-stat">
              <MetricCard
                title="可用 GPU"
                value={gpuFree}
                unit={" / " + gpuTotal + " 张"}
                note="仅统计在线节点"
              />
              <span className="native-resource-icon">
                <Cpu size={25} aria-hidden="true" />
              </span>
            </div>
            <div className="native-resource-stat">
              <MetricCard
                title="空闲执行槽位"
                value={slots}
                unit="个"
                note="实际调度还需核验任务需求"
              />
              <span className="native-resource-icon">
                <Stack size={25} aria-hidden="true" />
              </span>
            </div>
            <div className="native-resource-stat attention">
              <MetricCard
                title="需要关注"
                value={attentionCount}
                unit="项"
                note="节点离线 / 存储连接异常"
              />
              <span className="native-resource-icon">
                <Warning size={25} aria-hidden="true" />
              </span>
            </div>
          </section>
          <div className="native-filter-bar native-resource-filters">
            <Input
              className="native-search"
              aria-label="搜索节点"
              placeholder="搜索节点名称、编号或能力"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
            />
            <Select
              aria-label="节点状态"
              value={state}
              onChange={setState}
              options={[
                { value: "all", label: "全部状态" },
                { value: "online", label: "在线" },
                { value: "offline", label: "离线" },
                { value: "maintenance", label: "维护中" },
              ]}
            />
            <Select
              aria-label="节点类型"
              value={kind}
              onChange={setKind}
              options={[
                { value: "all", label: "全部节点类型" },
                { value: "GPU", label: "GPU 节点" },
                { value: "CPU", label: "CPU 节点" },
              ]}
            />
            <Button
              type="link"
              onClick={() => {
                setSearch("");
                setState("all");
                setKind("all");
              }}
            >
              重置
            </Button>
            <span className="native-grow" />
            <span className="native-resource-count" role="status">
              {nodes.length} 个匹配节点
            </span>
            <Button
              icon={<ArrowClockwise size={15} aria-hidden="true" />}
              onClick={() => refetch()}
            >
              刷新
            </Button>
          </div>
          {nodes.length ? (
            <div className="native-node-grid">
              {nodes.map((n) => (
                <article
                  className="panel sys-node"
                  key={n.id}
                  aria-label={n.name}
                >
                  <div className="native-node-heading">
                    <span className="native-resource-icon">
                      {n.kind === "GPU" ? (
                        <Cpu size={20} aria-hidden="true" />
                      ) : (
                        <HardDrives size={20} aria-hidden="true" />
                      )}
                    </span>
                    <div>
                      <h2>{n.name}</h2>
                      <small>{n.host}</small>
                    </div>
                    <ResourceBadge
                      label={
                        n.state === "online"
                          ? "在线"
                          : n.state === "maintenance"
                            ? "维护中"
                            : "离线"
                      }
                      tone={n.state === "online" ? "green" : "amber"}
                    />
                  </div>
                  <div className="native-resource-meters">
                    <ResourceMeter
                      label="CPU"
                      capacity={n.cpuCores + " 核"}
                      value={n.cpu}
                      online={n.state === "online"}
                    />
                    <ResourceMeter
                      label="内存"
                      capacity={n.memoryTotal + " GB"}
                      value={n.memory}
                      online={n.state === "online"}
                    />
                  </div>
                  <dl className="native-resource-facts">
                    <div>
                      <dt>GPU 占用</dt>
                      <dd>
                        {n.state !== "online" || n.gpuUsed === null ? (
                          "未知"
                        ) : n.gpuTotal ? (
                          <>
                            {n.gpuUsed}
                            <small> / {n.gpuTotal} 张</small>
                          </>
                        ) : (
                          "无 GPU"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>执行槽位</dt>
                      <dd>
                        {n.state === "online" && n.slotsUsed !== null ? (
                          <>
                            {n.slotsUsed}
                            <small> / {n.slotsTotal} 个</small>
                          </>
                        ) : (
                          "未知"
                        )}
                      </dd>
                    </div>
                  </dl>
                  <div className="native-resource-tags">
                    {n.capabilities.map((c) => (
                      <Tag key={c}>{c}</Tag>
                    ))}
                  </div>
                  {n.state !== "online" && (
                    <p className="native-resource-offline">
                      {n.state === "maintenance"
                        ? "节点维护中 · 当前负载未知"
                        : "心跳中断 · 当前负载未知"}
                    </p>
                  )}
                  <div className="native-node-footer">
                    <small>
                      最近心跳 · 样例
                      <time dateTime={n.heartbeat}>
                        {formatTime(n.heartbeat, "HH:mm:ss")}
                      </time>
                    </small>
                    <Button
                      type="link"
                      onClick={() => setDetail({ kind: "node", id: n.id })}
                    >
                      查看详情 ↗
                    </Button>
                    {can(role, "system.write") && (
                      <Button onClick={() => manage("nodes", n)}>维护</Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <section className="panel native-resource-empty">
              <Empty description="没有匹配的节点" />
              <p>调整名称、状态或节点类型后重试。</p>
            </section>
          )}
          <div className="native-system-bottom">
            <section className="panel native-resource-capacity">
              <header className="panel-header">
                <h2>资源与执行能力</h2>
                <small>可用容量按在线节点统计</small>
              </header>
              <DataTable
                rowKey="name"
                pagination={false}
                dataSource={[
                  {
                    name: "容器离线推理",
                    resource: "CPU / GPU",
                    status: "可用",
                    detail: "图像输入与标准化输出",
                    note: "任务启动前重新检查资源与模型适配",
                  },
                  {
                    name: "指标与结果封存",
                    resource: "CPU",
                    status: "可用",
                    detail: "指标计算、结果快照与报告材料",
                  },
                  {
                    name: "CARLA 开环仿真",
                    resource: "能力占位",
                    status: "待接入",
                    detail: "当前未登记可用仿真环境",
                    note: "不计入可调度容量",
                  },
                ]}
                columns={[
                  {
                    title: "执行类型",
                    width: "31%",
                    render: (_, r) => (
                      <>
                        <strong>{r.name}</strong>
                        <small className="cell-sub">{r.resource}</small>
                      </>
                    ),
                  },
                  {
                    title: "资源状态",
                    width: "21%",
                    render: (_, r) => (
                      <ResourceBadge
                        label={r.status}
                        tone={r.status === "可用" ? "green" : "amber"}
                      />
                    ),
                  },
                  {
                    title: "能力说明",
                    render: (_, r) => (
                      <>
                        {r.detail}
                        {r.note && <small className="cell-sub">{r.note}</small>}
                      </>
                    ),
                  },
                ]}
              />
            </section>
            <section className="panel native-resource-attention">
              <header className="panel-header">
                <h2>关注项</h2>
                <ResourceBadge label={attentionCount + " 项"} tone="amber" />
              </header>
              {data.system.nodes
                .filter((n) => n.state !== "online")
                .map((n) => (
                  <div className="native-attention" key={n.id}>
                    <div className="native-attention-heading">
                      <strong>
                        {n.name}
                        {n.state === "maintenance" ? "维护中" : "离线"}
                      </strong>
                      <ResourceBadge label="资源" tone="amber" />
                    </div>
                    <p>
                      {n.state === "maintenance" ? "节点维护中" : "心跳中断"}
                      ，CPU、内存和 GPU 当前占用未知。
                    </p>
                    <Button
                      type="link"
                      onClick={() => setDetail({ kind: "node", id: n.id })}
                    >
                      查看节点详情 ↗
                    </Button>
                  </div>
                ))}
              {data.system.storages
                .filter((s) => s.state !== "online")
                .map((s) => (
                  <div className="native-attention" key={s.id}>
                    <div className="native-attention-heading">
                      <strong>{s.name}连接异常</strong>
                      <ResourceBadge label="存储" tone="red" />
                    </div>
                    <p>当前无法读取归档内容，建议核查连接与授权。</p>
                    <Button
                      type="link"
                      onClick={() => setDetail({ kind: "storage", id: s.id })}
                    >
                      查看存储详情 ↗
                    </Button>
                  </div>
                ))}
            </section>
          </div>
        </>
      )}
      {tab === "users" && (
        <SystemUsersPanel
          data={data}
          users={users}
          currentRole={role}
          search={userSearch}
          userRole={userRole}
          onSearch={setUserSearch}
          onRoleChange={setUserRole}
          onRefresh={refetch}
          onDetail={(u) => {
            listDetailTrigger.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setDetail({ kind: "user", id: u.id });
          }}
          onManage={
            can(role, "system.write") ? (u) => manage("users", u) : undefined
          }
          onExport={
            can(role, "system.write") && can(role, "report.export")
              ? () => setExportOpen(true)
              : undefined
          }
        />
      )}
      {tab === "storage" && (
        <SystemIntegrationsPanel
          key={params.get("tab") || "storage"}
          data={data}
          initialView={
            params.get("tab") === "adapters" ? "adapters" : "storage"
          }
          onRefresh={refetch}
          onDetail={(selection) => {
            listDetailTrigger.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setDetail(selection);
          }}
          onManage={can(role, "system.write") ? manage : undefined}
        />
      )}
      {tab === "audit" && (
        <SystemAuditPanel
          data={data}
          onRefresh={refetch}
          canExport={can(role, "report.export")}
          busy={busy}
          onAuthorizeExport={async (values, ids) =>
            !!(await execute("export.list", "", "", {
              ...values,
              scope: "audit",
              recordIds: ids,
            }))
          }
          onDetail={(id) => {
            listDetailTrigger.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setDetail({ kind: "log", id });
          }}
        />
      )}
      <p className="list-footnote">
        资源、账号与日志中的初始样例为演示数据；维护操作另行追加本机审计，不代表已连接实际节点或认证服务。
      </p>
      <SystemDetailDrawer
        open={!!detail}
        detail={detail ? systemDetail(data, detail) : null}
        onClose={() => {
          setDetail(null);
          const trigger = listDetailTrigger.current;
          // A quick close can finish before the opening animation callback fires.
          requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
        }}
        onAfterClose={() => {
          const trigger = listDetailTrigger.current;
          listDetailTrigger.current = null;
          // Restore after the drawer has completed its own focus handling.
          queueMicrotask(() => trigger?.focus({ preventScroll: true }));
        }}
      />
      <Modal
        open={!!edit}
        title={"维护 " + edit?.name}
        onCancel={() => setEdit(null)}
        onOk={async () => {
          const values = await form.validateFields().catch(() => null);
          if (!values) return;
          if (
            edit &&
            (await execute("system.update", edit.id, "", {
              ...values,
              collection: edit.collection,
            }))
          ) {
            setEdit(null);
            message.success("演示管理记录已更新并追加审计");
          }
        }}
        confirmLoading={busy}
        okText="确认变更"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="state" label="目标状态" rules={[{ required: true }]}>
            <Select
              options={(edit?.collection === "users"
                ? ["active", "disabled"]
                : edit?.collection === "adapters"
                  ? ["enabled", "disabled"]
                  : ["online", "maintenance", "offline"]
              ).map((value) => ({
                value,
                label: <StatusTag status={value} />,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="reason"
            label="变更原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
        <Alert
          type="warning"
          message="高风险操作独立授权并记录原因；占用中的执行节点不能直接停用。"
        />
      </Modal>
      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="导出用户清单"
        formats={["CSV"]}
        scope={"当前筛选 · " + users.length + " 条"}
        busy={busy}
        onExport={async (values) => {
          if (
            await execute("export.list", "", "", { ...values, scope: "users" })
          ) {
            downloadCSV("用户清单.csv", [
              ["账号", "名称", "组织", "角色", "状态"],
              ...users.map((u) => [
                u.id,
                u.name,
                u.organization,
                u.role,
                u.state,
              ]),
            ]);
            setExportOpen(false);
          }
        }}
      />
    </>
  );
}
