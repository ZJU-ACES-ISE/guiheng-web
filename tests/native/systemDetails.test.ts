import { beforeEach, describe, expect, it } from "vitest";
import { readDemo } from "../../src/features/platform/demoRepository";
import { systemDetail } from "../../src/features/platform/systemDetails";
import type { Platform } from "../../src/features/platform/types";
let data: Platform;
beforeEach(() => {
  localStorage.clear();
  data = readDemo();
});
const fields = (detail: ReturnType<typeof systemDetail>) =>
  Object.fromEntries(detail!.sections.flatMap((s) => s.entries));

describe("系统详情", () => {
  it("节点使用中文单位及项目名称，零负载保留为零", () => {
    const node = data.system.nodes[1];
    node.cpu = 0;
    const result = systemDetail(data, { kind: "node", id: node.id });
    expect(result?.status.label).toBe("在线");
    expect(fields(result)).toMatchObject({
      CPU: "16 核",
      内存: "64 GB",
      GPU: "未配置 GPU",
      执行槽位: "1 / 4 个占用",
      "CPU 使用率": "0%",
      项目范围: "道路感知模型验证",
    });
  });
  it("离线负载即使残留数字也显示未知，维护中不沿用在线说明", () => {
    const node = data.system.nodes[0];
    node.state = "offline";
    let result = systemDetail(data, { kind: "node", id: node.id });
    expect(fields(result)).toMatchObject({
      "CPU 使用率": "未知",
      内存使用率: "未知",
      执行槽位: "当前未知 / 登记 2 个",
      检查结果: "当前无法检查",
    });
    node.state = "maintenance";
    result = systemDetail(data, { kind: "node", id: node.id });
    expect(result?.description).toContain("节点维护中");
    node.state = "online";
    node.cpu = NaN;
    node.memory = null;
    expect(
      fields(systemDetail(data, { kind: "node", id: node.id })),
    ).toMatchObject({ "CPU 使用率": "未知", 内存使用率: "未知" });
  });
  it("存储异常容量保持未知，详情按白名单展示，不遍历额外连接字段", () => {
    const storage = data.system.storages[2];
    storage.used = 2;
    Object.assign(storage, {
      connectionString: "SHOULD_NOT_RENDER",
      password: "SHOULD_NOT_RENDER",
    });
    const result = systemDetail(data, { kind: "storage", id: storage.id });
    expect(result?.status).toEqual({ label: "连接异常", tone: "red" });
    expect(fields(result)).toMatchObject({
      登记容量: "8 TB",
      已用容量: "未知",
      连接凭据: "不展示",
      项目范围: "道路感知模型验证",
    });
    expect(JSON.stringify(result)).not.toContain("SHOULD_NOT_RENDER");
  });
  it("未知记录与未识别状态不会被当成可用，缺失项目不显示原始数组", () => {
    expect(systemDetail(data, { kind: "node", id: "not-found" })).toBeNull();
    const storage = data.system.storages[0];
    storage.state = "invalid";
    storage.projects = [];
    storage.checked = "invalid-date";
    const result = systemDetail(data, { kind: "storage", id: storage.id });
    expect(result?.status.label).toBe("状态未确认");
    expect(fields(result)).toMatchObject({
      项目范围: "未配置项目范围",
      最近检查: "未提供",
    });
  });
  it("账号停用正确显示，未知角色不继承任何业务权限", () => {
    const user = data.system.users[0];
    user.state = "disabled";
    user.role = "unregistered";
    const result = systemDetail(data, { kind: "user", id: user.id });
    expect(result?.status.label).toBe("已停用");
    expect(fields(result)).toMatchObject({
      业务执行: "需单独确认授权",
      最终复核: "需单独确认授权",
    });
  });
  it("未接入与停用的适配器保持不可引用", () => {
    for (const adapter of data.system.adapters.filter(
      (a) => a.state !== "enabled",
    )) {
      const result = systemDetail(data, { kind: "adapter", id: adapter.id });
      expect(fields(result)["新任务引用"]).toBe(
        adapter.state === "disabled" ? "禁止新引用，保留历史查看" : "尚不可用",
      );
    }
  });
  it("区分演示日志和本机追加日志，不伪造未提供的请求及前后状态", () => {
    const sample = systemDetail(data, {
      kind: "log",
      id: data.system.logs[0].id,
    });
    expect(sample?.note).toContain("独立的审计演示样例");
    data.audit.push({
      id: "local-test",
      at: "2026-09-24T01:00:00Z",
      actor: "lead",
      action: "查看详情",
      objectId: "NODE-DEMO-01",
      project: "PRJ-DEMO-001",
      reason: "",
      result: "success",
    });
    const result = systemDetail(data, { kind: "log", id: "local-test" });
    expect(result?.note).toContain("本机追加");
    expect(fields(result)).toMatchObject({
      请求编号: "未提供",
      操作前: "未提供",
      "操作后 / 回执状态": "未提供",
    });
  });
});
