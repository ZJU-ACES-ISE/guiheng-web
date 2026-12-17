import type { Platform } from "./types";

export const knowledgeStateLabel = (state: string) =>
  ({
    PUBLISHED: "已发布",
    RETIRED: "已停用",
    DRAFT: "未发布",
    REVIEW: "待评审",
  })[state] || "状态未确认";

export function knowledgeDetail(data: Platform["knowledge"], id: string) {
  const entry = data.entries.find((item) => item.id === id);
  if (!entry) return null;
  const warnings: string[] = [];
  if (entry.state !== "PUBLISHED") {
    warnings.push(
      entry.state === "RETIRED"
        ? entry.reason || "版本已停用，不可新增引用"
        : "用例尚未发布，不可用于执行",
    );
  }
  if (!entry.executable)
    warnings.push(entry.reason || "当前执行路径尚未支持此用例");
  return {
    entry,
    versions: data.entries
      .filter(
        (item) =>
          item.code === entry.code &&
          (["PUBLISHED", "RETIRED"].includes(item.state) ||
            item.id === entry.id),
      )
      .sort((a, b) =>
        b.version.localeCompare(a.version, undefined, { numeric: true }),
      ),
    methods: entry.methods.map((ref) => ({
      ref,
      record: data.methods.find((item) => item.id === ref),
    })),
    rule: data.rules.find((item) => item.id === entry.rule),
    bases: entry.basis.map((ref) => ({
      ref,
      record: data.bases.find((item) => item.id === ref),
    })),
    warnings: [...new Set(warnings)],
  };
}
export type KnowledgeDetail = NonNullable<ReturnType<typeof knowledgeDetail>>;
export type KnowledgeResource = {
  kind: "method" | "rule" | "basis";
  id: string;
};
