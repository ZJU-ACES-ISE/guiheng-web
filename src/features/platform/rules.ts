import { z } from "zod";
import type {
  Platform,
  TaskDraft,
  Run,
  UnitResult,
  ResultSnapshot,
  Role,
  Permission,
  KnowledgeEntry,
} from "./types";
export const projectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "请输入项目名称")
    .max(80, "项目名称不能超过 80 字"),
  organization: z.string().trim().min(1, "请输入责任单位"),
  owner: z.string().min(1, "请选择负责人"),
  description: z.string().max(1000).default(""),
  members: z.array(z.string()).min(1, "至少选择一位成员"),
});
export const taskSchema = z
  .object({
    name: z.string().trim().min(1, "请输入测试配置名称").max(100),
    project: z.string().min(1),
    owner: z.string().min(1),
    seed: z.number().int().min(0),
    repeat: z.number().int().min(1).max(10),
    start: z.number().int().min(1),
    end: z.number().int().min(1),
    dataCount: z.number().int().positive(),
    selected: z.array(z.string()).min(1, "至少选择一个已发布且可执行的用例"),
  })
  .superRefine((v, c) => {
    if (v.end < v.start || v.end > v.dataCount)
      c.addIssue({
        code: "custom",
        path: ["end"],
        message: "样本范围超出数据集或起止顺序不正确",
      });
  });
export const manifestSchema = z
  .object({
    image: z.string().min(1, "请填写镜像地址"),
    imageDigest: z
      .string()
      .regex(/^sha256:[a-f\d]{64}$/i, "请填写 sha256 镜像摘要"),
    args: z.string().refine((v) => {
      try {
        return Array.isArray(JSON.parse(v));
      } catch {
        return false;
      }
    }, "调用参数必须为 JSON 数组"),
    environment: z.string().min(1),
    cpu: z.number().positive(),
    memory: z.number().positive(),
    gpu: z.number().int().min(0),
    timeout: z.number().positive(),
    inputName: z.string().min(1),
    shape: z.string().regex(/^\d+(,\d+)+$/, "输入形状应为逗号分隔的正整数"),
    outputParser: z.string().min(1),
    mapping: z.record(z.string()),
  })
  .passthrough();
export const reviewSchema = z.object({
  caseId: z.string().min(1),
  verdict: z.string().min(1),
  note: z.string().trim().min(1, "请填写复核理由"),
  mode: z.enum(["agree", "override"]),
});
const permissions: Record<Permission, Role[]> = {
  read: ["lead", "engineer", "reviewer", "viewer", "admin"],
  "project.write": ["lead", "engineer"],
  "task.write": ["lead", "engineer"],
  "run.control": ["lead", "engineer"],
  "review.write": ["lead", "reviewer"],
  "report.export": ["lead", "engineer", "reviewer"],
  "knowledge.publish": ["lead", "reviewer"],
  "system.write": ["admin"],
};
export const can = (role: Role, p: Permission) => permissions[p].includes(role);
export const clone = <T>(v: T): T => structuredClone(v);
export const uid = (prefix: string) =>
  prefix + "-" + crypto.randomUUID().slice(0, 8).toUpperCase();
export const findRun = (data: Platform, id: string) =>
  data.tasks.flatMap((t) => t.runs).find((r) => r.snapshot.runId === id);
export const runState = (run?: Run) => run?.runtime.run || "DRAFT";
export const completed = (run: Run) => run.runtime.run === "SUCCEEDED";
export function compatibility(entry: KnowledgeEntry, draft: TaskDraft) {
  const errors: string[] = [];
  if (entry.state !== "PUBLISHED") errors.push("该版本未发布或已停用");
  if (!entry.executable) errors.push(entry.reason || "当前执行路径不支持");
  if (draft.type !== "combined" && entry.type !== draft.type)
    errors.push("测试类型不匹配");
  if (entry.task !== "目标检测") errors.push("被测对象类型不兼容");
  return errors;
}
export const modelBindings = (draft: TaskDraft) =>
  draft.modelBindings?.length
    ? draft.modelBindings
    : draft.model
      ? [{ modelVersion: draft.model, adapter: draft.adapter }]
      : [];
export function preflight(data: Platform, draft: TaskDraft) {
  const errors: string[] = [];
  const parsed = taskSchema.safeParse(draft);
  if (!parsed.success)
    errors.push(...parsed.error.issues.map((i) => i.message));
  if (
    !data.projects.some(
      (p) => p.id === draft.project && p.status !== "ARCHIVED",
    )
  )
    errors.push("项目不可用");
  const bindings = modelBindings(draft);
  if (!bindings.length) errors.push("请选择至少一个模型版本");
  for (const binding of bindings) {
    const version = data.models
      .filter((m) => m.project === draft.project)
      .flatMap((m) => m.versions)
      .find((v) => v.id === binding.modelVersion);
    const revision = version?.revisions.find((r) => r.id === binding.adapter);
    if (!version || version.disabled || !revision) {
      errors.push(binding.modelVersion + " 的冻结契约不可用");
      continue;
    }
    const check = revision.checks.at(-1),
      pre = revision.preRuns.at(-1);
    if (
      check?.state !== "SUCCEEDED" ||
      pre?.state !== "SUCCEEDED" ||
      pre.checkId !== check?.id ||
      pre.envRevision !== check?.envRevision
    )
      errors.push(binding.modelVersion + " 的契约校验和样例预运行尚未通过");
  }
  if (draft.annotation !== "complete") errors.push("输入与标注未完整配对");
  if (!draft.registered) errors.push("输入数据尚未登记");
  for (const id of draft.selected) {
    const entry = data.knowledge.entries.find(
      (c) => c.caseId === id && c.state === "PUBLISHED",
    );
    if (!entry) {
      errors.push("用例 " + id + " 的发布版本不存在");
      continue;
    }
    errors.push(...compatibility(entry, draft));
    const cfg = draft.caseConfigs[id];
    if (cfg) {
      if (!cfg.configured) errors.push("请保存用例 " + id + " 的配置");
      if (
        !Number.isInteger(cfg.start) ||
        !Number.isInteger(cfg.end) ||
        cfg.start < 1 ||
        cfg.end < cfg.start ||
        cfg.end > draft.dataCount
      )
        errors.push("用例 " + id + " 的样本范围无效");
      if (
        !Number.isInteger(cfg.repeat) ||
        cfg.repeat < 1 ||
        cfg.repeat > 10 ||
        !Number.isInteger(cfg.seed) ||
        cfg.seed < 0
      )
        errors.push("用例 " + id + " 的重复次数或种子无效");
      if (cfg.annotation !== "complete")
        errors.push("用例 " + id + " 标注未完整配对");
      const rule = data.knowledge.rules.find((rule) => rule.id === entry.rule);
      if (
        rule &&
        (cfg.m !== rule.m || cfg.decay !== rule.decay) &&
        !cfg.reason.trim()
      )
        errors.push("用例 " + id + " 调整阈值必须填写依据");
      if (
        entry.type === "accuracy" &&
        rule &&
        (cfg.m !== rule.m || cfg.decay !== rule.decay)
      )
        errors.push("基础准确性发布阈值不可覆盖");
    }
    const methods = cfg?.methods || draft.methods;
    if (entry.type === "robustness")
      for (const key of ["noise", "brightness"] as const) {
        const m = methods[key];
        if (
          m.enabled &&
          ((m.mode === "levels" &&
            (!m.levels.length ||
              m.levels.some((level) => ![1, 2, 3].includes(level)))) ||
            (m.mode === "custom" &&
              (!Number.isFinite(m.custom) || m.custom < 0 || m.custom > 1)))
        )
          errors.push("用例 " + id + " 的扰动参数无效");
      }
  }
  return [...new Set(errors)];
}
export function automatic(units: UnitResult[]) {
  if (!units.length || units.some((u) => !u.done)) return "待完整判定";
  if (units.some((u) => u.value === null)) return "无法判定";
  if (units.some((u) => u.verdict === "未通过")) return "未通过";
  return units.every((u) => u.verdict === "通过") ? "通过" : "无法判定";
}
export function matchingBaseline(units: UnitResult[], unit: UnitResult) {
  return units.find(
    (candidate) =>
      candidate.method === "baseline" &&
      candidate.caseId === unit.caseId &&
      candidate.modelVersion === unit.modelVersion &&
      candidate.adapter === unit.adapter &&
      candidate.repeat === unit.repeat &&
      candidate.start === unit.start &&
      candidate.end === unit.end &&
      candidate.n === unit.n,
  );
}
/** Numeric outputs belong exclusively to imported demo snapshots; new runs have no invented output. */
export function resultOf(
  run: Run,
  samples: Record<string, UnitResult[]>,
): ResultSnapshot {
  const p = run.snapshot,
    stored = samples[p.runId] || [];
  const units = p.units.map((u) => {
    const found = stored.find((x) => x.id === u.id);
    return found
      ? clone(found)
      : {
          ...u,
          done: false,
          processed: 0,
          value: null,
          actualDecay: null,
          verdict: "未执行",
        };
  });
  const complete = completed(run);
  if (!complete)
    for (const u of units) {
      if (run.runtime.run === "QUEUED") {
        u.done = false;
        u.processed = 0;
        u.value = null;
        u.actualDecay = null;
        u.verdict = "未执行";
      }
    }
  const reviews = clone(run.runtime.reviews);
  const sealed =
    complete &&
    p.cases.every((c) => (reviews[c.id]?.length || 0) > 0) &&
    run.runtime.sealed !== false;
  return {
    config: clone(p),
    runState: run.runtime.run,
    complete,
    units,
    reviews,
    comments: clone(run.runtime.comments),
    evidenceComplete:
      complete &&
      run.runtime.evidenceComplete !== false &&
      units.length > 0 &&
      units.every((u) => u.done && u.value !== null),
    sealed,
    resultId: "RESULT-" + p.runId,
    technical: automatic(units),
    capturedAt: new Date().toISOString(),
  };
}
export function reportGate(
  result: ResultSnapshot,
  kind: string,
  range: string[],
) {
  const issues: string[] = [];
  if (!range.length) issues.push("至少选择一个用例");
  if (range.some((id) => !result.config.cases.some((c) => c.id === id)))
    issues.push("报告范围包含其他运行用例");
  if (kind === "formal") {
    if (range.length !== result.config.cases.length)
      issues.push("正式报告必须覆盖完整运行");
    if (!result.complete) issues.push("运行尚未完成");
    if (!result.evidenceComplete) issues.push("必要指标或证据存在缺口");
    if (!result.sealed) issues.push("全部用例复核后才能封存");
  } else if (!result.units.some((u) => u.done && range.includes(u.caseId)))
    issues.push("当前范围没有已完成的执行单元");
  return issues;
}
export function legalControl(state: string, action: string) {
  return (
    (action === "pause" && state === "RUNNING") ||
    (action === "resume" && state === "PAUSED") ||
    (action === "stop" && ["QUEUED", "RUNNING", "PAUSED"].includes(state))
  );
}
export const redact = (s: string) =>
  s
    .replace(/(authorization\s*[:=]\s*)(?:Bearer\s+)?[^\s,;]+/gi, "$1[已脱敏]")
    .replace(/Bearer\s+[\w.\-]+/gi, "Bearer [已脱敏]")
    .replace(
      /((?:token|password|secret|api[_-]?key)["\s]*[:=]\s*)([^\s,;]+)/gi,
      "$1[已脱敏]",
    );
