import {
  Button,
  Descriptions,
  Drawer,
  Empty,
  Popover,
  Space,
  Steps,
  Table,
  Tag,
  Tooltip,
  Checkbox,
  Input,
  Alert,
} from "antd";
import type { TableProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useState, type Key, type ReactNode } from "react";
import {
  CheckCircle,
  Clock,
  WarningCircle,
  Prohibit,
  LockKey,
  Columns,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { usePlatform } from "@/features/platform/usePlatform";
import { can } from "@/features/platform/rules";
import type { Permission, Role } from "@/features/platform/types";
const statuses: Record<string, [string, string]> = {
  DRAFT: ["草稿", "neutral"],
  REVIEW: ["待评审", "amber"],
  PUBLISHED: ["已发布", "green"],
  RETIRED: ["已停用", "neutral"],
  ACTIVE: ["进行中", "teal"],
  ARCHIVED: ["已归档", "neutral"],
  QUEUED: ["计划排队", "teal"],
  RUNNING: ["执行中", "teal"],
  PAUSED: ["已暂停", "amber"],
  SUCCEEDED: ["执行完成", "green"],
  FAILED: ["执行异常", "red"],
  TERMINATED: ["已终止", "neutral"],
  READY: ["可用", "green"],
  LOCKED: ["已锁定", "green"],
  FROZEN: ["已冻结", "teal"],
  UNKNOWN: ["状态未确认", "amber"],
  GENERATING: ["生成中", "teal"],
  AVAILABLE: ["可用", "green"],
  PENDING: ["待生成", "amber"],
  EXPIRED: ["已失效", "red"],
  预览就绪: ["预览就绪", "green"],
  排队中: ["排队中", "teal"],
  结果待确认: ["结果待确认", "amber"],
  生成失败: ["生成失败", "red"],
  文件已过期: ["文件已过期", "red"],
  完整正式: ["完整正式", "teal"],
  诊断材料: ["诊断材料", "amber"],
  "诊断材料（演示）": ["诊断材料（演示）", "amber"],
  完整正式报告: ["完整正式报告", "teal"],
  "完整正式报告（演示）": ["完整正式报告（演示）", "teal"],
  "范围内判定：通过": ["范围内判定：通过", "green"],
  "范围内判定：未通过": ["范围内判定：未通过", "red"],
  "范围内判定：无法判定": ["范围内判定：无法判定", "amber"],
  "范围内判定：待完整判定": ["范围内判定：待完整判定", "neutral"],
  online: ["在线", "green"],
  offline: ["离线", "neutral"],
  maintenance: ["维护中", "amber"],
  active: ["启用", "green"],
  disabled: ["停用", "neutral"],
  enabled: ["启用", "green"],
  通过: ["通过", "green"],
  未通过: ["未通过", "red"],
  无法判定: ["无法判定", "amber"],
  待完整判定: ["待完整判定", "neutral"],
  待复核: ["待复核", "purple"],
  已复核: ["已复核", "green"],
  待完善: ["待完善", "amber"],
  待添加: ["待添加", "neutral"],
  未执行: ["未执行", "neutral"],
  规则配置: ["规则配置", "teal"],
  配置中: ["配置中", "blue"],
  待执行: ["待执行", "amber"],
  待选用例: ["待选用例", "neutral"],
  演示完成: ["演示完成", "green"],
  快照只读: ["快照只读", "neutral"],
};
export function StatusTag({
  status,
  reason,
  detail,
}: {
  status: string;
  reason?: string;
  detail?: string;
}) {
  const [label, tone] = statuses[status] || [status, "neutral"];
  const Icon =
    status === "LOCKED" || status === "FROZEN"
      ? LockKey
      : tone === "green"
        ? CheckCircle
        : tone === "red"
          ? WarningCircle
          : tone === "neutral"
            ? Prohibit
            : Clock;
  return (
    <Tooltip title={reason}>
      <Tag
        bordered={false}
        className={"status-label " + tone}
        icon={<Icon size={12} aria-hidden />}
      >
        {label}
        {detail ? " · " + detail : ""}
      </Tag>
    </Tooltip>
  );
}
export function PermissionGate({
  permission,
  children,
  fallback,
  role: provided,
}: {
  permission: Permission;
  children: ReactNode;
  fallback?: ReactNode;
  role?: Role;
}) {
  const { role } = usePlatform();
  return can(provided || role, permission) ? <>{children}</> : <>{fallback}</>;
}
export function ScopeBadge({
  project,
  object,
  onClick,
}: {
  project: string;
  object?: string;
  onClick?: () => void;
}) {
  return (
    <Button type="text" className="scope-badge" onClick={onClick}>
      {project}
      {object ? " · " + object : ""}
    </Button>
  );
}
export function VersionBadge({
  version,
  state = "当前",
}: {
  version: string;
  state?: string;
}) {
  return (
    <Tag className="version-badge">
      {version} · {state}
    </Tag>
  );
}
export function EvidenceIntegrityBadge({
  state,
}: {
  state: "完整" | "缺失" | "校验失败" | "待生成";
}) {
  return (
    <StatusTag
      status={state}
      reason={
        state === "完整"
          ? "全部声明的证据原件及摘要已经验证"
          : "查看证据索引中的缺失项与来源"
      }
    />
  );
}
export function FilterBar({
  value,
  onChange,
  placeholder = "搜索名称 / 编号",
  children,
  onReset,
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
  children?: ReactNode;
  onReset?: () => void;
}) {
  return (
    <div className="native-filter-bar">
      <Input
        allowClear
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        prefix={<MagnifyingGlass size={16} />}
        className="native-search"
      />
      {children}
      {onReset && (
        <Button type="link" onClick={onReset}>
          重置
        </Button>
      )}
    </div>
  );
}
export function DataTable<T extends object>({
  columns,
  dataSource,
  rowKey = "id",
  pageSize = 6,
  selectable = false,
  onSelection,
  tools = false,
  ...rest
}: Omit<TableProps<T>, "columns" | "dataSource" | "rowKey"> & {
  columns: ColumnsType<T>;
  dataSource: T[];
  rowKey?: string | ((r: T) => Key);
  pageSize?: number;
  selectable?: boolean;
  onSelection?: (keys: Key[]) => void;
  tools?: boolean;
}) {
  const [hidden, setHidden] = useState<Key[]>([]);
  const available = columns.filter((c) => c.key),
    visible = columns.filter((c) => !hidden.includes(c.key || ""));
  return (
    <div className="native-data-table">
      {tools && (
        <div className="table-tools">
          <Popover
            trigger="click"
            title="列设置"
            content={
              <Checkbox.Group
                value={available
                  .filter((c) => !hidden.includes(c.key!))
                  .map((c) => String(c.key))}
                onChange={(values) =>
                  setHidden(
                    available
                      .filter((c) => !values.includes(String(c.key)))
                      .map((c) => c.key!),
                  )
                }
                options={available.map((c) => ({
                  value: String(c.key),
                  label: typeof c.title === "string" ? c.title : String(c.key),
                }))}
              />
            }
          >
            <Button
              type="text"
              icon={<Columns size={16} />}
              aria-label="设置表格列"
            />
          </Popover>
        </div>
      )}
      <Table<T>
        rowClassName={(_row, index) => (index === 0 ? "native-first-row" : "")}
        {...rest}
        columns={visible}
        dataSource={dataSource}
        rowKey={rowKey}
        size="middle"
        rowSelection={selectable ? { onChange: onSelection } : undefined}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="没有符合筛选条件的记录"
            />
          ),
        }}
        pagination={
          rest.pagination === false
            ? false
            : {
                defaultPageSize: pageSize,
                showSizeChanger: true,
                pageSizeOptions: [6, 12, 24],
                showTotal: (total) => "共 " + total + " 条",
                ...rest.pagination,
              }
        }
        scroll={{ x: "max-content", ...rest.scroll }}
      />
    </div>
  );
}
export function TaskStepper({
  current,
  onChange,
}: {
  current: number;
  onChange: (step: number) => void;
}) {
  const titles = [
    "选择被测模型",
    "契约校验",
    "选择测试用例",
    "配置用例条件",
    "确认执行计划",
  ];
  const descriptions = [
    "选择本项目要验证的模型版本",
    "校验每个模型的输入输出、资源与已验证修订",
    "从知识库选择适用的发布用例",
    "逐条设置样本、真值、方法和规则",
    "核对范围与多模型执行计划后启动",
  ];
  return (
    <Steps
      current={current}
      responsive={false}
      onChange={onChange}
      items={titles.map((title, i) => ({
        title,
        description: descriptions[i],
      }))}
      className="native-task-stepper"
    />
  );
}
export function CompatibilityCheck({ issues }: { issues: string[] }) {
  return issues.length ? (
    <Alert
      type="warning"
      showIcon
      message="兼容性检查未通过"
      description={
        <ul>
          {issues.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      }
    />
  ) : (
    <Alert
      type="success"
      showIcon
      message="当前声明与已发布用例兼容"
      description="运行前仍需核验模型契约、数据版本与服务端权限。"
    />
  );
}
export function PreflightCheckPanel({
  items,
  onRetry,
}: {
  items: { name: string; state: string; detail: string }[];
  onRetry?: () => void;
}) {
  return (
    <section className="native-preflight">
      <div className="section-heading">
        <h3>执行前检查</h3>
        {onRetry && <Button onClick={onRetry}>重新检查</Button>}
      </div>
      <DataTable
        columns={[
          { title: "检查项", dataIndex: "name" },
          {
            title: "状态",
            dataIndex: "state",
            render: (s) => <StatusTag status={String(s)} />,
          },
          { title: "检查结果 / 修复建议", dataIndex: "detail" },
        ]}
        dataSource={items}
        rowKey="name"
        pagination={false}
      />
    </section>
  );
}
export function MetricCard({
  title,
  value,
  unit = "",
  note,
  direction,
  threshold,
  samples,
}: {
  title: string;
  value: ReactNode;
  unit?: string;
  note?: string;
  direction?: string;
  threshold?: string;
  samples?: number;
}) {
  return (
    <div className="native-metric-card">
      <span>{title}</span>
      <strong>
        {value}
        <small>{unit}</small>
      </strong>
      <small>
        {note ||
          [
            direction,
            threshold,
            samples !== undefined ? "样本量 " + samples : "",
          ]
            .filter(Boolean)
            .join(" · ")}
      </small>
    </div>
  );
}
export function TraceabilityPanel({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: { title: string; value: string; onClick?: () => void }[];
}) {
  return (
    <Drawer open={open} onClose={onClose} title="条款与执行追溯" width={580}>
      <Steps
        direction="vertical"
        size="small"
        items={items.map((x) => ({
          title: x.title,
          description: x.onClick ? (
            <Button type="link" onClick={x.onClick}>
              {x.value}
            </Button>
          ) : (
            x.value
          ),
          status: "finish" as const,
        }))}
      />
      <Alert
        message="缺少的条款或证据服务应保留缺口，不能推断为已验证。"
        type="info"
      />
    </Drawer>
  );
}
export function FindingDrawer({
  open,
  onClose,
  title,
  details,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  details: Record<string, ReactNode>;
}) {
  return (
    <Drawer open={open} onClose={onClose} title={title} width={580}>
      <Descriptions
        column={1}
        bordered
        items={Object.entries(details).map(([label, children]) => ({
          key: label,
          label,
          children,
        }))}
      />
    </Drawer>
  );
}
export function RetestComparison({
  original,
  current,
}: {
  original: { version: string; metric: number | null };
  current: { version: string; metric: number | null };
}) {
  return (
    <Descriptions
      title="原运行与复测对比"
      column={2}
      items={[
        { key: "original", label: "原版本", children: original.version },
        { key: "current", label: "复测版本", children: current.version },
        {
          key: "metric",
          label: "原指标",
          children: original.metric ?? "未提供",
        },
        {
          key: "newMetric",
          label: "复测指标",
          children: current.metric ?? "未提供",
        },
      ]}
    />
  );
}
export function BaselineComparison({
  baseline,
  value,
  scope,
}: {
  baseline: number | null;
  value: number | null;
  scope: string;
}) {
  const decay =
    baseline && value !== null ? ((baseline - value) / baseline) * 100 : null;
  return (
    <Space className="native-baseline">
      <MetricCard
        title="无扰动基准 mAP@0.50"
        value={baseline?.toFixed(2) ?? "未提供"}
        note={scope}
      />
      <MetricCard
        title="当前单元 mAP@0.50"
        value={value?.toFixed(2) ?? "未提供"}
        note={scope}
      />
      <MetricCard
        title="相对基线退化"
        value={decay?.toFixed(1) ?? "不可计算"}
        unit={decay === null ? "" : "%"}
        note="置信区间：未提供"
      />
    </Space>
  );
}
