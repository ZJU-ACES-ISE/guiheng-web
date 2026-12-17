import type { Report, ResultSnapshot, Run } from "./types";

export const reportTemplates: Report["template"][] = [
  { id: "TEMPLATE-DEMO-TECH", name: "技术测试报告", version: "v1" },
  { id: "TEMPLATE-DEMO-INTERNAL", name: "内部评估报告", version: "v1" },
  { id: "TEMPLATE-DEMO-PREP", name: "认证准备材料", version: "v1" },
];
export const templateKey = (template: Report["template"]) =>
  template.id + "/" + template.version;
export function reportCreateDraft(runs: Run[], previous?: Report) {
  const run = previous
    ? runs.find((r) => r.snapshot.runId === previous.source.config.runId)
    : runs[0];
  const formats = previous?.formats.filter((f) => ["PDF", "DOCX"].includes(f));
  return {
    runId: previous?.source.config.runId || run?.snapshot.runId || "",
    title: previous?.title ?? (run ? run.snapshot.taskName + " · 报告" : ""),
    kind: previous?.kind || "formal",
    template: templateKey(previous?.template || reportTemplates[0]),
    range: [...(previous?.range ?? run?.snapshot.cases.map((c) => c.id) ?? [])],
    formats: formats?.length ? [...formats] : ["PDF", "DOCX"],
  };
}
export function reportSourceSignature(source: ResultSnapshot | null) {
  if (!source) return "";
  // Capture time changes on each read; all report content remains part of the check.
  return JSON.stringify({ ...source, capturedAt: undefined });
}
