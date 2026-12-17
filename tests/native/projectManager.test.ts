import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCommand,
  blankDraft,
  executeDemo,
  readDemo,
} from "../../src/features/platform/demoRepository";
import { clone } from "../../src/features/platform/rules";
import type {
  Command,
  Platform,
  Role,
} from "../../src/features/platform/types";

let data: Platform;
beforeEach(() => {
  localStorage.clear();
  data = readDemo();
});
const command = (id = "PRJ-DEMO-001", project = id): Command => ({
  type: "project.delete",
  entityId: id,
  project,
  payload: {},
  expectedRevision: data.revision,
  idempotencyKey: crypto.randomUUID(),
});

describe("工作台项目管理删除", () => {
  it("只清理选中项目的模型、配置、运行与关联报告，保留其他项目和审计", () => {
    const before = clone(data);
    const id = "PRJ-DEMO-001";
    const result = applyCommand(data, command(id), "lead").data;
    expect(result.projects).toEqual(before.projects.filter((p) => p.id !== id));
    expect(result.tasks).toEqual(
      before.tasks.filter((t) => t.draft.project !== id),
    );
    expect(result.models).toEqual(
      before.models.filter((m) => m.project !== id),
    );
    expect(result.reports).toEqual(
      before.reports.filter((r) => r.source.config.projectId !== id),
    );
    expect(result.knowledge).toEqual(before.knowledge);
    expect(result.audit.slice(1)).toEqual(before.audit);
    expect(result.audit[0]).toMatchObject({
      action: "project.delete",
      objectId: id,
      project: id,
    });
    expect(data).toEqual(before);
  });
  it("拒绝越权、无效项目、跨项目和过期版本，保留原记录", () => {
    const before = clone(data);
    for (const role of ["viewer", "reviewer", "admin"] as Role[]) {
      expect(() => applyCommand(data, command(), role)).toThrow("权限");
    }
    expect(() => applyCommand(data, command("missing"), "lead")).toThrow(
      "项目不存在",
    );
    expect(() =>
      applyCommand(data, command("PRJ-DEMO-001", "PRJ-DEMO-002"), "lead"),
    ).toThrow("跨项目");
    expect(() =>
      applyCommand(data, { ...command(), expectedRevision: -1 }, "lead"),
    ).toThrow("刷新");
    expect(() =>
      applyCommand({ ...data, mode: "service" }, command(), "lead"),
    ).toThrow("本机演示");
    expect(data).toEqual(before);
  });
  it("存储失败不部分删除，重试成功，重复请求保持幂等", () => {
    localStorage.setItem("reggauge-native-platform-v1", JSON.stringify(data));
    const before = localStorage.getItem("reggauge-native-platform-v1");
    const request = command();
    const write = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementationOnce(() => {
        throw new Error("quota");
      });
    expect(() => executeDemo(request, "lead")).toThrow("不可写");
    expect(localStorage.getItem("reggauge-native-platform-v1")).toBe(before);
    write.mockRestore();
    const result = executeDemo(request, "lead");
    const stored = localStorage.getItem("reggauge-native-platform-v1");
    expect(executeDemo(request, "lead")).toEqual(result);
    expect(localStorage.getItem("reggauge-native-platform-v1")).toBe(stored);
  });
  it("删除全部项目后保持空列表，新项目仍可建立空配置", () => {
    for (const project of [...data.projects]) {
      data = applyCommand(data, command(project.id), "engineer").data;
    }
    expect(data.projects).toEqual([]);
    expect(data.tasks).toEqual([]);
    expect(data.models).toEqual([]);
    expect(data.reports).toEqual([]);
    const draft = blankDraft(data, "PRJ-NEW");
    expect(draft.project).toBe("PRJ-NEW");
    expect(draft.selected).toEqual([]);
    expect(draft.modelBindings).toEqual([]);
  });
});
