import { beforeEach, describe, expect, it } from "vitest";
import { readDemo } from "../../src/features/platform/demoRepository";
import { knowledgeDetail } from "../../src/features/platform/knowledgeDetail";
import type { Platform } from "../../src/features/platform/types";
let knowledge: Platform["knowledge"];
beforeEach(() => {
  localStorage.clear();
  knowledge = readDemo().knowledge;
});
describe("固定版本用例查阅", () => {
  it("只提供同用例的已发布/历史版本，保持原数组不变", () => {
    const before = JSON.stringify(knowledge);
    const detail = knowledgeDetail(knowledge, "CASE-DEMO-001@v2")!;
    expect(detail.versions.map((entry) => entry.version)).toEqual(["v2", "v1"]);
    expect(detail.warnings).toEqual([]);
    expect(detail.methods[0].record?.name).toBe("原始输入基准");
    expect(detail.entry.prerequisites).toHaveLength(3);
    expect(JSON.stringify(knowledge)).toBe(before);
  });
  it("历史版本严格解析当时规则，不替换为当前门槛", () => {
    const current = knowledgeDetail(knowledge, "CASE-DEMO-002@v1")!;
    const history = knowledgeDetail(knowledge, "CASE-DEMO-002@v0.9")!;
    expect(current.rule?.m).toBe(0.7);
    expect(history.rule?.m).toBe(0.68);
    expect(history.rule?.decay).toBe(20);
    expect(history.warnings.join(" ")).toContain("禁止新增引用");
  });
  it("缺失用例或关联资源不借用其他已存在的定义", () => {
    expect(knowledgeDetail(knowledge, "不存在")).toBeNull();
    knowledge.entries[0].rule = "missing-rule";
    knowledge.entries[0].methods = ["missing-method"];
    knowledge.entries[0].basis = ["missing-basis"];
    const detail = knowledgeDetail(knowledge, knowledge.entries[0].id)!;
    expect(detail.rule).toBeUndefined();
    expect(detail.methods).toEqual([
      { ref: "missing-method", record: undefined },
    ]);
    expect(detail.bases).toEqual([{ ref: "missing-basis", record: undefined }]);
  });
  it("直达草稿可查阅，但不加入其他固定版本下拉列表", () => {
    const draft = {
      ...knowledge.entries[0],
      id: "CASE-DEMO-001@v3",
      version: "v3",
      state: "DRAFT",
    };
    knowledge.entries.unshift(draft);
    expect(
      knowledgeDetail(knowledge, "CASE-DEMO-001@v2")!.versions.map(
        (entry) => entry.version,
      ),
    ).toEqual(["v2", "v1"]);
    const detail = knowledgeDetail(knowledge, draft.id)!;
    expect(detail.versions.map((entry) => entry.version)).toEqual([
      "v3",
      "v2",
      "v1",
    ]);
    expect(detail.warnings).toContain("用例尚未发布，不可用于执行");
  });
  it("未支持的用例保留阻断原因，不推断执行就绪", () => {
    const detail = knowledgeDetail(knowledge, "CASE-DEMO-CARLA-001@v1")!;
    expect(detail.rule).toBeUndefined();
    expect(detail.warnings.join(" ")).toContain("CARLA");
  });
});
