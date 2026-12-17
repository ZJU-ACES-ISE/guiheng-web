import { beforeEach, describe, expect, it } from "vitest";
import {
  applyCommand,
  readDemo,
  samples,
} from "../../src/features/platform/demoRepository";
import {
  reportCreateDraft,
  reportSourceSignature,
  reportTemplates,
  templateKey,
} from "../../src/features/platform/reportCreate";
import { resultOf } from "../../src/features/platform/rules";
import type { Platform, Command } from "../../src/features/platform/types";
let data: Platform;
beforeEach(() => {
  localStorage.clear();
  data = readDemo();
});
const oldReport = () => data.reports.find((r) => r.kind === "diagnostic")!;
function create(
  payload: Record<string, unknown>,
  state = data,
  runId = "RUN-DEMO-001",
) {
  const command: Command = {
    type: "report.create",
    entityId: runId,
    project: "PRJ-DEMO-001",
    payload,
    expectedRevision: state.revision,
    idempotencyKey: crypto.randomUUID(),
  };
  return applyCommand(state, command, "lead");
}
describe("报告新版本配置", () => {
  it("沿用诊断报告的运行、类型、范围、格式及模板，并保留旧数据", () => {
    const previous = oldReport();
    previous.range = ["c2"];
    previous.formats = ["DOCX"];
    const before = JSON.stringify(previous);
    const draft = reportCreateDraft(
      data.tasks.flatMap((t) => t.runs),
      previous,
    );
    expect(draft).toMatchObject({
      runId: previous.source.config.runId,
      title: previous.title,
      kind: "diagnostic",
      range: ["c2"],
      formats: ["DOCX"],
      template: templateKey(previous.template),
    });
    draft.range.push("c1");
    draft.formats.push("PDF");
    expect(JSON.stringify(previous)).toBe(before);
  });
  it("不存在原运行时保持原标识，不切换到最新运行；兼容旧 HTML 报告", () => {
    const previous = oldReport();
    previous.formats = ["HTML"];
    const draft = reportCreateDraft([], previous);
    expect(draft.runId).toBe(previous.source.config.runId);
    expect(draft.formats).toEqual(["PDF", "DOCX"]);
    expect(reportCreateDraft([])).toMatchObject({
      runId: "",
      title: "",
      range: [],
      kind: "formal",
    });
  });
  it("生成新区分版本，保存模板/格式/子范围，旧报告完全不变", () => {
    const previous = oldReport(),
      original = JSON.stringify(previous);
    const payload = {
      title: "  诊断新版  ",
      kind: "diagnostic",
      range: ["c2"],
      template: templateKey(reportTemplates[1]),
      formats: ["DOCX"],
      previousId: previous.id,
    };
    const made = create(payload);
    const report = made.data.reports[0];
    expect(report).toMatchObject({
      title: "诊断新版",
      kind: "diagnostic",
      range: ["c2"],
      template: reportTemplates[1],
      formats: ["DOCX"],
      groupId: previous.groupId,
      version: previous.version + 1,
      previousId: previous.id,
    });
    expect(
      JSON.stringify(made.data.reports.find((r) => r.id === previous.id)),
    ).toBe(original);
    const again = create(payload, made.data);
    expect(again.data.reports[0].version).toBe(report.version + 1);
  });
  it("正式报告仍受复核约束；空范围、无格式、非法类型模板、空标题不能生成", () => {
    const valid = {
      title: "诊断",
      kind: "diagnostic",
      range: ["c1"],
      formats: ["PDF"],
    };
    expect(() =>
      create({ ...valid, kind: "formal", range: ["c1", "c2"] }),
    ).toThrow("复核");
    for (const [patch, message] of [
      [{ range: [] }, "至少选择"],
      [{ range: ["foreign-case"] }, "其他运行"],
      [{ formats: [] }, "格式"],
      [{ formats: ["EXE"] }, "格式"],
      [{ kind: "unknown" }, "类别"],
      [{ template: "missing" }, "模板"],
      [{ title: "  " }, "报告名称"],
      [{ previousId: "missing" }, "前版不存在"],
    ] as const)
      expect(() => create({ ...valid, ...patch })).toThrow(message);
  });
  it("跨运行新版本被拒绝；来源内容更新必须重新确认", () => {
    const run = data.tasks
      .flatMap((t) => t.runs)
      .find((r) => r.snapshot.runId === "RUN-DEMO-001")!;
    const source = resultOf(run, samples),
      signature = reportSourceSignature(source);
    expect(reportSourceSignature({ ...source, capturedAt: "changed" })).toBe(
      signature,
    );
    const payload = {
      kind: "diagnostic",
      range: ["c1"],
      previousId: oldReport().id,
      sourceSignature: signature,
    };
    expect(() => create({ ...payload, sourceSignature: "outdated" })).toThrow(
      "刷新生成条件",
    );
    expect(() =>
      create({ ...payload, sourceSignature: undefined }, data, "RUN-DEMO-000"),
    ).toThrow("同一来源运行");
    expect(() => create(payload)).not.toThrow();
  });
});
