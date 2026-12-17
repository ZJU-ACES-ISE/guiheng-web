import { useState } from "react";
import { Avatar, Button, Input, Select, Space, Tabs, Tag } from "antd";
import { ArrowClockwise } from "@phosphor-icons/react";
import type { Platform, Role } from "@/features/platform/types";
import { formatTime } from "@/features/platform/time";
import { DataTable } from "./primitives";

type User = Platform["system"]["users"][number];
type Props = {
  data: Platform;
  users: User[];
  currentRole: Role;
  search: string;
  userRole: string;
  onSearch: (value: string) => void;
  onRoleChange: (value: string) => void;
  onRefresh: () => Promise<unknown>;
  onDetail: (user: User) => void;
  onManage?: (user: User) => void;
  onExport?: () => void;
};

function loginTime(value: string) {
  if (!value) return "暂无登录记录";
  if (/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    const formatted = formatTime(value, "YYYY-MM-DD HH:mm");
    return formatted === "Invalid Date" ? "未提供" : formatted;
  }
  // Legacy demonstration times are labels without a timezone.
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(value)
    ? value
    : "未提供";
}

export function SystemUsersPanel({
  data,
  users,
  currentRole,
  search,
  userRole,
  onSearch,
  onRoleChange,
  onRefresh,
  onDetail,
  onManage,
  onExport,
}: Props) {
  const [view, setView] = useState("users");
  const [refreshing, setRefreshing] = useState(false);
  const organizations = [
    ...new Set(data.system.users.map((u) => u.organization).filter(Boolean)),
  ];
  const roleInfo = (id: string) => data.system.roles.find((r) => r.id === id);
  return (
    <>
      <div className="native-users-summary">
        <p>
          <strong>
            {data.system.users.length} 个用户 · {data.system.roles.length}{" "}
            类角色
          </strong>
          {organizations.length > 0 && <span>{organizations.join("、")}</span>}
        </p>
        <p>所有角色可查询用户、角色与授权摘要</p>
      </div>
      <section className="panel native-users-panel" aria-label="用户与角色">
        <Tabs
          className="native-users-tabs"
          activeKey={view}
          onChange={setView}
          animated={false}
          tabBarGutter={26}
          items={[
            {
              key: "users",
              label: (
                <span>
                  用户列表
                  <span className="native-users-inline-count">
                    {data.system.users.length}
                  </span>
                </span>
              ),
              children: (
                <>
                  <div className="native-users-toolbar">
                    <Input
                      aria-label="搜索用户"
                      placeholder="搜索姓名、用户编号或组织"
                      value={search}
                      onChange={(e) => onSearch(e.target.value)}
                      allowClear
                    />
                    <Select
                      aria-label="用户角色"
                      value={userRole}
                      onChange={onRoleChange}
                      options={[
                        { value: "all", label: "全部角色" },
                        ...data.system.roles.map((r) => ({
                          value: r.id,
                          label: r.name,
                        })),
                      ]}
                    />
                    <Button
                      type="link"
                      onClick={() => {
                        onSearch("");
                        onRoleChange("all");
                      }}
                    >
                      重置
                    </Button>
                    <span className="native-users-count" role="status">
                      {users.length} 个匹配用户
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
                    {onExport && (
                      <Button onClick={onExport}>导出用户清单</Button>
                    )}
                  </div>
                  <DataTable
                    className="native-users-table"
                    dataSource={users}
                    pagination={false}
                    tableLayout="fixed"
                    scroll={{ x: 1000 }}
                    columns={[
                      {
                        title: "用户",
                        width: "22%",
                        render: (_, u) => (
                          <div className="native-users-person">
                            <Avatar aria-hidden="true" size={32}>
                              {roleInfo(u.role)?.avatar ||
                                u.name.trim().slice(0, 1) ||
                                "?"}
                            </Avatar>
                            <div>
                              <strong>{u.name}</strong>
                              <small className="cell-sub native-users-id">
                                {u.id}
                              </small>
                            </div>
                          </div>
                        ),
                      },
                      {
                        title: "角色 / 组织",
                        width: "14%",
                        render: (_, u) => (
                          <>
                            {roleInfo(u.role)?.name || u.role || "未分配角色"}
                            <small className="cell-sub">
                              {u.organization || "未提供"}
                            </small>
                          </>
                        ),
                      },
                      {
                        title: "授权范围",
                        width: "19%",
                        render: (_, u) => (
                          <>
                            {u.projects
                              .map((id) =>
                                id === "all"
                                  ? u.role === "admin"
                                    ? "全部项目 · 管理范围"
                                    : "全部项目"
                                  : data.projects.find((p) => p.id === id)
                                      ?.name || id,
                              )
                              .join("、") || "未授权项目"}
                            <small className="cell-sub">
                              {u.role === "admin"
                                ? "业务角色另行授权"
                                : "按所授业务权限查阅"}
                            </small>
                          </>
                        ),
                      },
                      {
                        title: "账号状态",
                        width: "11%",
                        render: (_, u) => (
                          <Tag
                            bordered={false}
                            className={
                              "native-users-status " +
                              (u.state === "active" ? "green" : "neutral")
                            }
                          >
                            <span aria-hidden="true" />
                            {u.state === "active"
                              ? "正常"
                              : u.state === "disabled"
                                ? "已停用"
                                : "状态未确认"}
                          </Tag>
                        ),
                      },
                      {
                        title: "最近登录 · 示例",
                        width: "18%",
                        render: (_, u) => loginTime(u.login),
                      },
                      {
                        title: "操作",
                        width: "16%",
                        render: (_, u) => (
                          <Space wrap>
                            <Button type="link" onClick={() => onDetail(u)}>
                              查看授权 ↗
                            </Button>
                            {onManage && (
                              <Button onClick={() => onManage(u)}>
                                维护授权
                              </Button>
                            )}
                          </Space>
                        ),
                      },
                    ]}
                  />
                </>
              ),
            },
            {
              key: "roles",
              label: "角色权限矩阵",
              children: (
                <>
                  <div className="native-users-roles">
                    {data.system.roles.map((r) => (
                      <article key={r.id}>
                        <h2>{r.name}</h2>
                        <p>{r.note}</p>
                      </article>
                    ))}
                  </div>
                  <DataTable
                    className="native-users-permissions"
                    rowKey={(r) => r[0]}
                    dataSource={data.system.permissions}
                    pagination={false}
                    scroll={{ x: 1000 }}
                    columns={[
                      { title: "操作", render: (_, r) => r[0] },
                      ...data.system.roles.map((r, i) => ({
                        title: r.name,
                        className:
                          r.id === currentRole
                            ? "native-users-current-role"
                            : undefined,
                        render: (_: unknown, row: string[]) =>
                          row[i + 1] || "需单独授权",
                      })),
                    ]}
                  />
                  <p className="native-users-permission-note">
                    用户与角色、操作日志对所有角色开放查询；实际业务权限还需同时满足角色、项目范围与专项授权。平台管理员不自动获得业务操作权限。
                  </p>
                </>
              ),
            },
          ]}
        />
      </section>
    </>
  );
}
