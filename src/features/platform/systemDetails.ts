import type { Platform } from "./types";
import { formatTime } from "./time";

export type SystemDetailSelection = {
  kind: "node" | "storage" | "user" | "adapter" | "log";
  id: string;
};
type DetailSection = {
  title: string;
  entries: [string, string][];
  comparison?: boolean;
};
export type SystemDetail = {
  title: string;
  hint: string;
  status: { label: string; tone: "green" | "amber" | "red" | "neutral" };
  description: string;
  sections: DetailSection[];
  note: string;
};
const text = (value: string | null | undefined, fallback = "未提供") =>
  value?.trim() || fallback;
const amount = (value: number | null | undefined, unit: string) =>
  value != null && Number.isFinite(value) && value >= 0
    ? `${value}${unit}`
    : "未知";
const timestamp = (value: string, seconds = false) => {
  if (!value) return "未提供";
  // Timestamped records use the user's timezone; legacy sample labels have no timezone.
  if (/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    const result = formatTime(
      value,
      seconds ? "YYYY-MM-DD HH:mm:ss" : "YYYY-MM-DD HH:mm",
    );
    return result === "Invalid Date" ? "未提供" : result;
  }
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(value)
    ? value
    : "未提供";
};
const status = (
  label: string,
  tone: SystemDetail["status"]["tone"],
): SystemDetail["status"] => ({ label, tone });
const unknown = status("状态未确认", "amber");

export function systemDetail(
  data: Platform,
  selection: SystemDetailSelection,
): SystemDetail | null {
  const projectName = (id: string) =>
    id === "all"
      ? "全部项目（管理范围）"
      : data.projects.find((p) => p.id === id)?.name || text(id, "未关联项目");
  const projectScope = (ids: string[]) =>
    ids.length ? ids.map(projectName).join("、") : "未配置项目范围";
  const sampleTime = (value: string) =>
    timestamp(value) +
    (data.mode === "demo" && timestamp(value) !== "未提供" ? "（示例）" : "");
  switch (selection.kind) {
    case "node": {
      const n = data.system.nodes.find((item) => item.id === selection.id);
      if (!n) return null;
      const online = n.state === "online";
      return {
        title: n.name,
        hint: "运行资源 / " + n.id,
        status: online
          ? status("在线", "green")
          : n.state === "offline"
            ? status("离线", "amber")
            : n.state === "maintenance"
              ? status("维护中", "amber")
              : unknown,
        description:
          n.state === "maintenance"
            ? "节点维护中；当前负载未知，不计入可用资源。"
            : text(n.reason),
        sections: [
          {
            title: "资源配置",
            entries: [
              ["节点标识", text(n.host)],
              ["CPU", amount(n.cpuCores, " 核")],
              ["内存", amount(n.memoryTotal, " GB")],
              ["GPU", text(n.gpuModel)],
              [
                "执行槽位",
                !online || n.slotsUsed == null
                  ? "当前未知 / 登记 " + amount(n.slotsTotal, " 个")
                  : `${n.slotsUsed} / ${n.slotsTotal} 个占用`,
              ],
            ],
          },
          {
            title: "执行环境",
            entries: [
              ["执行代理", text(n.agent)],
              ["运行环境", text(n.runtime)],
              ["支持能力", n.capabilities.join("、") || "未登记"],
              ["项目范围", projectScope(n.projects)],
            ],
          },
          {
            title: "最近采集",
            entries: [
              ["样例心跳时间", timestamp(n.heartbeat, true)],
              ["CPU 使用率", online ? amount(n.cpu, "%") : "未知"],
              ["内存使用率", online ? amount(n.memory, "%") : "未知"],
              ["检查结果", online ? text(n.check) : "当前无法检查"],
            ],
          },
        ],
        note: "资源状态为采集样例。节点在线与检查通过不代表模型指标达标；实际调度前仍需校验资源需求。",
      };
    }
    case "storage": {
      const s = data.system.storages.find((item) => item.id === selection.id);
      if (!s) return null;
      return {
        title: s.name,
        hint: "受控存储 / " + s.id,
        status:
          s.state === "online"
            ? status("可用", "green")
            : s.state === "error"
              ? status("连接异常", "red")
              : s.state === "maintenance"
                ? status("维护中", "amber")
                : s.state === "offline"
                  ? status("离线", "amber")
                  : unknown,
        description: text(s.detail),
        sections: [
          {
            title: "存储摘要",
            entries: [
              ["登记名称", text(s.name)],
              ["存储别名", text(s.alias)],
              ["存储类型", text(s.kind)],
              ["用途", text(s.purpose)],
              ["登记容量", amount(s.total, " TB")],
              [
                "已用容量",
                s.state === "online"
                  ? amount(
                      s.used,
                      " TB" + (data.mode === "demo" ? "（示例）" : ""),
                    )
                  : "未知",
              ],
            ],
          },
          {
            title: "访问与检查",
            entries: [
              ["访问方式", text(s.access)],
              ["项目范围", projectScope(s.projects)],
              ["最近检查", sampleTime(s.checked)],
              ["连接凭据", "不展示"],
              ["保留期限", "待数据策略确认"],
            ],
          },
        ],
        note: "查看存储摘要不授予原始对象访问权限，任务仅能引用已授权的输入版本。",
      };
    }
    case "user": {
      const u = data.system.users.find((item) => item.id === selection.id);
      if (!u) return null;
      const roleIndex = data.system.roles.findIndex((r) => r.id === u.role),
        role = data.system.roles[roleIndex];
      const permission = (name: string) =>
        roleIndex < 0
          ? "需单独确认授权"
          : data.system.permissions.find((row) => row[0] === name)?.[
              roleIndex + 1
            ] || "需单独确认授权";
      return {
        title: u.name,
        hint: "用户授权 / " + u.id,
        status:
          u.state === "active"
            ? status("账号正常", "green")
            : u.state === "disabled"
              ? status("已停用", "neutral")
              : unknown,
        description: text(role?.note, "角色授权摘要未提供。"),
        sections: [
          {
            title: "账号信息",
            entries: [
              ["姓名", text(u.name)],
              ["组织", text(u.organization)],
              ["认证方式", text(u.auth)],
              ["最近登录", sampleTime(u.login)],
            ],
          },
          {
            title: "角色与范围",
            entries: [
              ["已分配角色", text(role?.name, "角色未登记")],
              ["项目范围", projectScope(u.projects)],
              ["业务执行", permission("模型适配与任务执行")],
              ["最终复核", permission("最终结果复核")],
              ["下载权限", "需分别授予报告与原始证据下载权限"],
            ],
          },
        ],
        note: "此处仅展示账号与授权摘要。查看详情不改变账号状态、角色或项目授权。",
      };
    }
    case "adapter": {
      const a = data.system.adapters.find((item) => item.id === selection.id);
      if (!a) return null;
      return {
        title: a.name,
        hint: "平台适配器 / " + a.id,
        status:
          a.state === "enabled"
            ? status("已启用", "green")
            : a.state === "disabled"
              ? status("已停用", "neutral")
              : a.state === "pending"
                ? status("待接入", "amber")
                : unknown,
        description: text(a.note),
        sections: [
          {
            title: "版本与能力",
            entries: [
              ["适配器名称", text(a.name)],
              ["类别", text(a.type)],
              ["登记版本", text(a.version)],
              ["能力", text(a.capability)],
              ["适用范围", text(a.scope)],
              [
                "新任务引用",
                a.state === "enabled"
                  ? "按任务兼容性与授权检查"
                  : a.state === "disabled"
                    ? "禁止新引用，保留历史查看"
                    : "尚不可用",
              ],
            ],
          },
        ],
        note: "平台插件与模型适配配置分别留存版本。启用状态表示登记能力，不代表实际服务已在此演示中运行。",
      };
    }
    case "log": {
      const sample = data.system.logs.find((item) => item.id === selection.id);
      const entry =
        sample || data.audit.find((item) => item.id === selection.id);
      if (!entry) return null;
      const role = data.system.roles.find((r) => r.id === entry.actor);
      const labels: Record<string, SystemDetail["status"]> = {
        success: status("成功", "green"),
        failure: status("失败", "red"),
        failed: status("失败", "red"),
        denied: status("已拒绝", "red"),
        unknown: status("待确认", "amber"),
      };
      return {
        title: "操作记录",
        hint: "审计日志 / " + entry.id,
        status: labels[entry.result] || unknown,
        description: text(entry.reason),
        sections: [
          {
            title: "操作信息",
            entries: [
              ["日志编号", entry.id],
              ["时间", timestamp(entry.at, true)],
              ["操作人", role?.user || text(entry.actor)],
              ["角色", text(role?.name)],
              ["操作类型", text(entry.action)],
              ["关联项目", projectName(entry.project)],
            ],
          },
          {
            title: "对象与请求",
            entries: [
              ["操作对象", text(sample?.object, entry.objectId)],
              ["对象编号", text(entry.objectId)],
              ["请求编号", text(sample?.request)],
            ],
          },
          {
            title: "状态记录",
            comparison: true,
            entries: [
              ["操作前", text(sample?.before)],
              ["操作后 / 回执状态", text(sample?.after)],
            ],
          },
        ],
        note: sample
          ? "这是独立的审计演示样例，用于展示字段与追溯方式，不是当前任务的实际审计记录。记录不可在此修改或删除。"
          : "这是本机追加的操作记录。未提供的请求或前后状态保持缺失，记录不可在此修改或删除。",
      };
    }
  }
}
