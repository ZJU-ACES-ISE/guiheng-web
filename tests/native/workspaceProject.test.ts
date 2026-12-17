import { describe, expect, it } from "vitest";
import { workspaceProjectPayload } from "../../src/features/platform/workspaceProject";

describe("工作台项目创建输入", () => {
  it("整理名称和成员，并自动纳入负责人，不改变原始输入", () => {
    const values = {
      name: "  新项目  ",
      owner: "测试负责人 A",
      members: "测试工程师 B， 测试负责人 A,测试工程师 B\n数据工程师 D",
      description: "  道路验证  ",
    };
    const before = { ...values };
    const result = workspaceProjectPayload(values);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      name: "新项目",
      owner: "测试负责人 A",
      members: ["测试工程师 B", "测试负责人 A", "数据工程师 D"],
      description: "道路验证",
      organization: "示例实验室",
    });
    expect(values).toEqual(before);
    expect(result.data).not.toHaveProperty("createdAt");
  });
  it("成员为空或仅分隔符时仍包含所选负责人", () => {
    for (const members of [undefined, "", " ，,\n、 "]) {
      const result = workspaceProjectPayload({
        name: "新项目",
        owner: "测试工程师 B",
        members,
      });
      expect(result.success && result.data.members).toEqual(["测试工程师 B"]);
    }
  });
  it("空名称、空负责人和超过长度上限保留既有校验", () => {
    const base = { name: "新项目", owner: "测试负责人 A" };
    for (const patch of [
      { name: "   " },
      { name: "项".repeat(81) },
      { owner: " " },
      { description: "述".repeat(1001) },
    ]) {
      expect(workspaceProjectPayload({ ...base, ...patch }).success).toBe(
        false,
      );
    }
    expect(
      workspaceProjectPayload({
        ...base,
        name: "项".repeat(80),
        description: "述".repeat(1000),
      }).success,
    ).toBe(true);
  });
});
