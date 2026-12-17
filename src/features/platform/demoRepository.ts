import {
  reportSourceSignature,
  reportTemplates,
  templateKey,
} from "./reportCreate";
import fixtures from "./fixtures.json";
import sampleData from "./run-samples.json";
import type {
  Platform,
  Role,
  Command,
  CommandResult,
  TaskDraft,
  RunSnapshot,
  ModelVersion,
  Manifest,
  UnitResult,
  Permission,
} from "./types";
import {
  can,
  clone,
  uid,
  projectSchema,
  manifestSchema,
  reviewSchema,
  preflight,
  resultOf,
  reportGate,
  legalControl,
  modelBindings,
} from "./rules";
const KEY = "reggauge-native-platform-v1",
  RECEIPTS = "reggauge-native-commands-v1";
export const samples = sampleData as Record<string, UnitResult[]>;
export class DomainError extends Error {
  constructor(
    message: string,
    public code = 422,
  ) {
    super(message);
  }
}
function requireValue(
  condition: unknown,
  message: string,
  code = 422,
): asserts condition {
  if (!condition) throw new DomainError(message, code);
}
export function readDemo(
  storage: Pick<Storage, "getItem"> = localStorage,
): Platform {
  const text = storage.getItem(KEY);
  if (!text) return clone(fixtures) as Platform;
  let value: Platform;
  try {
    value = JSON.parse(text);
  } catch {
    throw new DomainError(
      "本机演示记录格式损坏；原记录已保留，请先导出备份。",
      500,
    );
  }
  requireValue(
    value.mode === "demo" &&
      Array.isArray(value.projects) &&
      Array.isArray(value.tasks) &&
      Number.isInteger(value.revision),
    "演示记录版本不兼容；未重置已有数据。",
    500,
  );
  return value;
}
export function blankDraft(data: Platform, project: string): TaskDraft {
  const draft = clone(
      data.tasks[0]?.draft || fixtures.tasks[0].draft,
    ) as TaskDraft,
    id = uid("TASK");
  Object.assign(draft, {
    taskId: id,
    draftId: uid("DRAFT"),
    project,
    name: "",
    selected: [],
    submitted: null,
    pending: null,
    revision: 0,
    preflight: false,
    caseConfigs: {},
    inputCheck: "stale",
  });
  const model = data.models.find((m) => m.project === project),
    version = model?.versions.find((v) => !v.disabled && v.revisions.length);
  draft.modelBindings = version
    ? [
        {
          modelVersion: version.id,
          adapter: version.revisions.at(-1)?.id || "",
        },
      ]
    : [];
  draft.model = version?.id || "";
  draft.adapter = version?.revisions.at(-1)?.id || "";
  draft.modelReady = !!version;
  return draft;
}
function buildSnapshot(data: Platform, d: TaskDraft, id: string): RunSnapshot {
  const base = clone(data.tasks.find((t) => t.runs.length)?.runs[0].snapshot);
  requireValue(base, "缺少执行契约模板", 500);
  const selected = data.knowledge.entries
    .filter((c) => d.selected.includes(c.caseId) && c.state === "PUBLISHED")
    .filter((c, i, a) => a.findIndex((k) => k.caseId === c.caseId) === i);
  const cases = selected.map((c) => {
    const rule = data.knowledge.rules.find((r) => r.id === c.rule);
    return {
      id: c.caseId,
      code: c.code,
      name: c.name,
      rule: c.rule || "",
      m: d.caseConfigs[c.caseId]?.m ?? rule?.m ?? 0,
      decay: d.caseConfigs[c.caseId]?.decay ?? rule?.decay ?? null,
      version: c.version,
    };
  });
  const units: RunSnapshot["units"] = [],
    bindings = modelBindings(d);
  for (const binding of bindings)
    for (const c of cases) {
      const cfg = d.caseConfigs[c.id],
        methods = cfg?.methods || d.methods,
        start = cfg?.start ?? d.start,
        end = cfg?.end ?? d.end;
      const entry = selected.find((entry) => entry.caseId === c.id)!;
      for (let repeat = 1; repeat <= (cfg?.repeat || d.repeat); repeat++) {
        const add = (
          method: string,
          label: string,
          parameter: number | null,
          parameterText: string,
        ) =>
          units.push({
            id: units.length + 1,
            caseId: c.id,
            caseName: c.name,
            modelVersion: binding.modelVersion,
            adapter: binding.adapter,
            start,
            end,
            seed: cfg?.seed ?? d.seed,
            method,
            label,
            parameter,
            parameterText,
            repeat,
            n: end - start + 1,
            rule: c.rule,
            m: c.m,
            decay: c.decay,
          });
        add(
          "baseline",
          entry.type === "accuracy" ? "原始输入" : "原始基线",
          null,
          "无扰动",
        );
        if (entry.type === "robustness")
          for (const key of ["noise", "brightness"] as const) {
            const method = methods[key];
            if (!method.enabled) continue;
            const values =
              key === "noise" ? [0.02, 0.05, 0.08] : [0.9, 0.7, 0.5];
            const levels =
              method.mode === "custom"
                ? [{ value: method.custom, level: "自定义" }]
                : method.levels.map((level) => ({
                    value: values[level - 1],
                    level: "L" + level,
                  }));
            for (const { value, level } of levels)
              add(
                key,
                (key === "noise" ? "高斯噪声" : "亮度降低") + " · " + level,
                value,
                String(value),
              );
          }
      }
    }
  const model = data.models.find((m) =>
      m.versions.some((v) => v.id === d.model),
    ),
    version = model?.versions.find((v) => v.id === d.model);
  return {
    ...base,
    modelBindings: clone(bindings),
    taskId: d.taskId,
    taskName: d.name,
    projectId: d.project,
    projectName: data.projects.find((p) => p.id === d.project)!.name,
    owner: d.owner,
    type: d.type,
    priority: d.priority,
    notes: d.notes,
    schedule: d.timing === "scheduled" ? d.schedule : null,
    modelVersion: d.model,
    modelName: model?.name || "",
    modelLabel: version?.label || "",
    adapter: d.adapter,
    data: {
      ...base.data,
      id: d.dataId,
      name: d.dataName,
      total: d.dataCount,
      selected: d.end - d.start + 1,
      start: d.start,
      end: d.end,
      excluded: d.dataCount - (d.end - d.start + 1),
      reason: d.excludeReason,
    },
    cases,
    units,
    seed: d.seed,
    repeat: d.repeat,
    createdAt: new Date().toISOString(),
    runId: id,
    configId: uid("SNAP"),
    ruleSources: {
      ...base.ruleSources,
      common: clone(d.common),
      overrides: clone(d.override),
    },
  };
}
const permissionFor = (type: string): Permission =>
  type === "run.review"
    ? "review.write"
    : type.startsWith("run.")
      ? "run.control"
      : type.startsWith("project.")
        ? "project.write"
        : type.startsWith("report.") || type === "export.list"
          ? "report.export"
          : type.startsWith("system.")
            ? "system.write"
            : type.startsWith("knowledge.")
              ? "knowledge.publish"
              : "task.write";
export function applyCommand(
  input: Platform,
  command: Command,
  role: Role,
): { data: Platform; result: CommandResult } {
  requireValue(
    can(role, permissionFor(command.type)),
    "当前角色没有此操作权限",
    403,
  );
  requireValue(
    command.expectedRevision === input.revision,
    "数据已被其他操作更新，请刷新后重试。",
    409,
  );
  const data = clone(input),
    p = command.payload,
    now = new Date().toISOString();
  let id = command.entityId || "";
  const getTask = () => {
    const task = data.tasks.find((t) => t.id === id);
    requireValue(task, "测试配置不存在", 404);
    requireValue(
      task.draft.project === command.project,
      "配置不属于当前项目",
      403,
    );
    return task;
  };
  const getRun = () => {
    const run = data.tasks
      .flatMap((t) => t.runs)
      .find((r) => r.snapshot.runId === id);
    requireValue(run, "运行不存在", 404);
    return run;
  };
  if (command.project)
    requireValue(
      data.projects.some(
        (project) =>
          project.id === command.project && project.status !== "ARCHIVED",
      ),
      "项目不存在或已归档",
      404,
    );
  switch (command.type) {
    case "project.save": {
      const parsed = projectSchema.safeParse(p);
      requireValue(
        parsed.success,
        parsed.success ? "" : parsed.error.issues[0].message,
      );
      requireValue(
        !data.projects.some(
          (project) => project.id !== id && project.name === parsed.data.name,
        ),
        "已有同名项目",
      );
      if (id) {
        const project = data.projects.find((project) => project.id === id);
        requireValue(project, "项目不存在", 404);
        Object.assign(project, parsed.data, { updatedAt: now });
      } else {
        id = uid("PRJ");
        data.projects.unshift({
          ...parsed.data,
          id,
          createdAt: now,
          updatedAt: now,
          status: "ACTIVE",
        });
      }
      break;
    }
    case "project.delete": {
      requireValue(data.mode === "demo", "仅可删除本机演示项目", 403);
      requireValue(id === command.project, "不能跨项目删除", 403);
      requireValue(
        data.projects.some((project) => project.id === id),
        "项目不存在",
        404,
      );
      data.projects = data.projects.filter((project) => project.id !== id);
      data.tasks = data.tasks.filter((task) => task.draft.project !== id);
      data.models = data.models.filter((model) => model.project !== id);
      data.reports = data.reports.filter(
        (report) => report.source.config.projectId !== id,
      );
      break;
    }
    case "project.archive": {
      const project = data.projects.find((project) => project.id === id);
      requireValue(project, "项目不存在", 404);
      requireValue(
        !data.tasks.some(
          (t) =>
            t.draft.project === id &&
            t.runs.some((r) =>
              ["QUEUED", "RUNNING", "PAUSED"].includes(r.runtime.run),
            ),
        ),
        "项目仍有活动运行，请先处理运行",
      );
      requireValue(String(p.reason || "").trim(), "请填写归档原因");
      project.status = "ARCHIVED";
      project.updatedAt = now;
      break;
    }
    case "task.save": {
      const draft = clone(p.draft) as TaskDraft;
      requireValue(draft && draft.taskId && draft.project, "配置格式不完整");
      requireValue(
        draft.project === command.project,
        "配置不能跨项目保存",
        403,
      );
      requireValue(
        !draft.submitted && !draft.pending,
        "已提交快照不能覆盖，请复制为新配置",
      );
      const task = data.tasks.find((t) => t.id === draft.taskId);
      requireValue(
        !task || task.draft.project === draft.project,
        "已有配置不能移动到其他项目",
        403,
      );
      requireValue(
        !task?.draft.submitted,
        "已提交配置只读，必须复制后修改",
        409,
      );
      draft.revision = (task?.draft.revision || 0) + 1;
      id = draft.taskId;
      if (task) {
        task.draft = draft;
        task.step = Number(p.step) || 1;
        task.savedAt = now;
        task.updatedAt = now;
      } else
        data.tasks.unshift({
          id,
          draft,
          step: Number(p.step) || 1,
          savedAt: now,
          updatedAt: now,
          runs: [],
        });
      break;
    }
    case "task.copy": {
      const task = getTask();
      const copy = clone(task);
      id = uid("TASK");
      copy.id = id;
      copy.draft.taskId = id;
      copy.draft.draftId = uid("DRAFT");
      copy.draft.name = copy.draft.name + " · 副本";
      copy.draft.submitted = null;
      copy.draft.pending = null;
      copy.draft.revision = 0;
      copy.runs = [];
      copy.step = 1;
      copy.savedAt = copy.updatedAt = now;
      data.tasks.unshift(copy);
      break;
    }
    case "task.start": {
      const task = getTask();
      requireValue(
        task.draft.project === command.project,
        "运行不属于当前项目",
        403,
      );
      requireValue(!task.draft.submitted, "请复制配置发起新的运行", 409);
      const errors = preflight(data, task.draft);
      requireValue(!errors.length, errors.join("；"));
      id = uid("RUN");
      const snapshot = buildSnapshot(data, task.draft, id);
      task.runs.unshift({
        snapshot,
        runtime: {
          run: "QUEUED",
          snapshot: "A1",
          reviews: Object.fromEntries(snapshot.cases.map((c) => [c.id, []])),
          comments: Object.fromEntries(snapshot.cases.map((c) => [c.id, []])),
          reports: [],
          command: null,
          technical: "待完整判定",
          reviewed: 0,
          caseCount: snapshot.cases.length,
        },
      });
      task.draft.submitted = clone(snapshot);
      task.updatedAt = now;
      break;
    }
    case "run.control": {
      const run = getRun(),
        action = String(p.action);
      requireValue(
        run.snapshot.projectId === command.project,
        "运行不属于当前项目",
        403,
      );
      requireValue(
        legalControl(run.runtime.run, action),
        "该运行状态不允许此操作",
        409,
      );
      if (action === "stop")
        requireValue(String(p.reason || "").trim(), "终止任务必须填写原因");
      run.runtime.run =
        action === "pause"
          ? "PAUSED"
          : action === "resume"
            ? "RUNNING"
            : "TERMINATED";
      run.runtime.command = {
        id: command.idempotencyKey,
        action,
        reason: String(p.reason || ""),
        at: now,
      };
      break;
    }
    case "run.review": {
      const run = getRun(),
        parsed = reviewSchema.safeParse(p);
      requireValue(
        parsed.success,
        parsed.success ? "" : parsed.error.issues[0].message,
      );
      requireValue(
        run.snapshot.projectId === command.project,
        "运行不属于当前项目",
        403,
      );
      requireValue(
        ["SUCCEEDED", "TERMINATED", "FAILED"].includes(run.runtime.run),
        "运行结束后才可复核",
      );
      requireValue(
        run.snapshot.cases.some((c) => c.id === parsed.data.caseId),
        "用例不属于当前运行",
      );
      const rows =
        run.runtime.reviews[parsed.data.caseId] ||
        (run.runtime.reviews[parsed.data.caseId] = []);
      rows.push({
        revision: rows.length + 1,
        verdict: parsed.data.verdict,
        note: parsed.data.note,
        mode: parsed.data.mode,
        author: role,
        self: true,
        files: [],
        at: now,
      });
      run.runtime.reviewed = run.snapshot.cases.filter(
        (c) => run.runtime.reviews[c.id]?.length,
      ).length;
      run.runtime.sealed =
        run.runtime.run === "SUCCEEDED" &&
        run.runtime.reviewed === run.snapshot.cases.length;
      break;
    }
    case "report.create": {
      const run = getRun(),
        source = resultOf(run, samples),
        kind = String(p.kind || "formal"),
        range = Array.isArray(p.range)
          ? p.range.map(String)
          : source.config.cases.map((c) => c.id);
      requireValue(
        run.snapshot.projectId === command.project,
        "报告来源不属于当前项目",
        403,
      );
      requireValue(
        ["formal", "diagnostic"].includes(kind),
        "请选择有效的报告类别",
      );
      requireValue(
        p.title === undefined ||
          (typeof p.title === "string" && p.title.trim()),
        "请填写报告名称",
      );
      const template =
        p.template === undefined
          ? reportTemplates[0]
          : reportTemplates.find((t) => templateKey(t) === p.template);
      requireValue(template, "所选模板版本不可用");
      const formats = p.formats === undefined ? ["HTML"] : p.formats;
      requireValue(
        Array.isArray(formats) &&
          formats.length &&
          formats.every((f) => ["PDF", "DOCX", "HTML"].includes(f)),
        "请选择有效的目标格式",
      );
      requireValue(
        !p.sourceSignature ||
          p.sourceSignature === reportSourceSignature(source),
        "来源结果或复核已变化，请刷新生成条件后确认",
      );
      const errors = reportGate(source, kind, range);
      requireValue(!errors.length, errors.join("；"));
      const previous = data.reports.find(
        (r) => r.id === String(p.previousId || ""),
      );
      requireValue(!p.previousId || previous, "报告前版不存在");
      requireValue(
        !previous || previous.source.config.projectId === command.project,
        "报告前版不属于当前项目",
        403,
      );
      requireValue(
        !previous || previous.source.config.runId === id,
        "报告新版必须沿用同一来源运行",
      );
      id = uid("REPORT");
      data.reports.unshift({
        id,
        groupId: previous?.groupId || id,
        version: previous
          ? Math.max(
              ...data.reports
                .filter((r) => r.groupId === previous.groupId)
                .map((r) => r.version),
            ) + 1
          : 1,
        previousId: previous?.id || null,
        title: String(p.title || source.config.taskName + " · 测试报告").trim(),
        kind,
        template: clone(template),
        formats: [...new Set(formats)],
        range,
        source,
        author: role,
        createdAt: now,
        state: "READY",
        fileState: "AVAILABLE",
        sourceAvailable: true,
        attempts: [
          {
            id: uid("ATTEMPT"),
            at: now,
            state: "READY",
            message: "前端演示报告；未调用真实报告生成服务",
          },
        ],
        seedDemo: false,
      });
      break;
    }
    case "export.list": {
      requireValue(String(p.purpose || "").trim(), "请填写导出用途");
      break;
    }
    case "report.export": {
      const report = data.reports.find((r) => r.id === id);
      requireValue(report, "报告不存在", 404);
      requireValue(
        report.source.config.projectId === command.project,
        "报告不属于当前项目",
        403,
      );
      requireValue(p.purpose && String(p.purpose).trim(), "请填写导出用途");
      requireValue(report.state === "READY", "报告尚未就绪");
      break;
    }
    case "model.save": {
      requireValue(String(p.name || "").trim(), "请输入模型名称");
      id = uid("MODEL");
      const model = {
        id,
        project: command.project,
        name: String(p.name),
        owner: String(p.owner || "测试负责人 A"),
        organization: String(p.organization || "示例实验室"),
        description: String(p.description || ""),
        versions: [] as ModelVersion[],
      };
      data.models.unshift(model);
      break;
    }
    case "model.version": {
      const model = data.models.find((m) => m.id === id);
      requireValue(model, "模型不存在", 404);
      requireValue(
        model.project === command.project,
        "模型不属于当前项目",
        403,
      );
      const label = String(p.label || "").trim();
      requireValue(label, "请填写版本号");
      requireValue(
        /^sha256:[a-f\d]{64}$/i.test(String(p.identity || "")),
        "模型身份必须为完整 SHA-256 摘要",
      );
      requireValue(
        !model.versions.some((v) => v.label === label),
        "版本号已存在",
      );
      const template = clone(
        data.models.flatMap((m) => m.versions).find((v) => v.revisions.length)!,
      );
      id = uid("MODELVER");
      const config = clone(template.revisions[0].config);
      template.id = id;
      template.label = label;
      template.identity = String(p.identity || "");
      template.identityLocked = false;
      template.disabled = false;
      template.adaptation = uid("ADP");
      template.revisions = [];
      template.draft = { config, source: null, savedAt: now };
      model.versions.push(template);
      break;
    }
    case "model.saveDraft":
    case "model.freeze":
    case "model.check": {
      const model = data.models.find((m) =>
        m.versions.some((v) => v.id === id),
      );
      requireValue(model, "模型版本不存在", 404);
      requireValue(
        model.project === command.project,
        "模型不属于当前项目",
        403,
      );
      const version = model.versions.find((v) => v.id === id)!;
      requireValue(!version.disabled, "停用版本不可修改");
      const config = clone(p.config) as Manifest,
        parsed = manifestSchema.safeParse(config);
      requireValue(
        parsed.success,
        parsed.success ? "" : parsed.error.issues[0].message,
      );
      requireValue(
        !/\b(password|token|secret|api[_-]?key)["\s]*[:=]/i.test(
          JSON.stringify(config),
        ),
        "清单不可包含明文凭据，请引用受控密钥标识",
      );
      if (command.type === "model.freeze") {
        const number = version.revisions.length + 1;
        version.revisions.push({
          id: version.adaptation + " / r" + number,
          number,
          config,
          identity: version.identity,
          at: now,
          source: version.revisions.at(-1)?.id || null,
          checks: [],
          preRuns: [],
        });
        version.draft = null;
        version.identityLocked = true;
      } else if (command.type === "model.check") {
        requireValue(version.revisions.length, "请先冻结契约修订");
        const revision = version.revisions.at(-1)!;
        requireValue(
          JSON.stringify(revision.config) === JSON.stringify(config),
          "配置已变化，请先保存新的冻结修订",
          409,
        );
        const check = {
          id: uid("CHECK"),
          kind: "check",
          state: "SUCCEEDED",
          envRevision: 1,
          at: now,
          items: [
            {
              name: "清单 Schema",
              state: "SUCCEEDED",
              detail: "前端格式验证通过；容器调用与推理服务未接入",
            },
          ],
        };
        revision.checks.push(check);
      } else
        version.draft = {
          config,
          source: version.revisions.at(-1)?.id || null,
          savedAt: now,
        };
      break;
    }
    case "knowledge.version": {
      const original = data.knowledge.entries.find((c) => c.id === id);
      requireValue(original, "用例版本不存在", 404);
      const version = String(p.version || "").trim();
      requireValue(version, "请输入新版本号");
      requireValue(
        !data.knowledge.entries.some(
          (c) => c.code === original.code && c.version === version,
        ),
        "该版本已存在",
      );
      const entry = clone(original);
      entry.version = version;
      entry.id = entry.code + "@" + version;
      entry.state = "DRAFT";
      entry.change = String(p.change || "");
      id = entry.id;
      data.knowledge.entries.unshift(entry);
      break;
    }
    case "knowledge.save":
    case "knowledge.publish":
    case "knowledge.retire": {
      const entry = data.knowledge.entries.find((c) => c.id === id);
      requireValue(entry, "用例不存在", 404);
      if (command.type === "knowledge.save") {
        requireValue(
          entry.state === "DRAFT" || entry.state === "REVIEW",
          "发布版本只读，请创建新版本",
        );
        Object.assign(entry, {
          description: String(p.description || entry.description),
          change: String(p.change || entry.change),
          state: p.submit ? "REVIEW" : entry.state,
        });
      }
      if (command.type === "knowledge.publish") {
        requireValue(entry.state === "REVIEW", "提交评审后才能发布");
        entry.state = "PUBLISHED";
        entry.publishedAt = now;
      }
      if (command.type === "knowledge.retire") {
        requireValue(entry.state === "PUBLISHED", "只有已发布版本可以停用");
        requireValue(String(p.reason || "").trim(), "请填写停用原因");
        entry.state = "RETIRED";
        entry.reason = String(p.reason);
      }
      break;
    }
    case "system.update": {
      requireValue(String(p.reason || "").trim(), "请填写操作原因");
      const collection = String(p.collection);
      requireValue(
        ["nodes", "users", "storages", "adapters"].includes(collection),
        "未知管理对象",
      );
      const rows =
        data.system[collection as "nodes" | "users" | "storages" | "adapters"];
      const row = rows.find((r) => r.id === id);
      requireValue(row, "管理对象不存在", 404);
      if ("slotsUsed" in row)
        requireValue(
          !(
            (row.slotsUsed || 0) > 0 &&
            ["maintenance", "offline"].includes(String(p.state))
          ),
          "节点仍有运行占用，请先排空",
        );
      requireValue(
        (collection === "users"
          ? ["active", "disabled"]
          : collection === "adapters"
            ? ["enabled", "disabled"]
            : ["online", "maintenance", "offline"]
        ).includes(String(p.state)),
        "状态值无效",
      );
      row.state = String(p.state);
      break;
    }
    default:
      throw new DomainError("此操作尚未实现，未修改数据", 501);
  }
  data.revision++;
  data.audit.unshift({
    id: uid("AUDIT"),
    at: now,
    actor: role,
    action: command.type,
    objectId: id,
    project: command.project,
    reason: String(p.reason || p.note || p.purpose || ""),
    result: "success",
  });
  return { data, result: { id, revision: data.revision, message: "已保存" } };
}
export function executeDemo(
  command: Command,
  role: Role,
  storage: Storage = localStorage,
): CommandResult {
  requireValue(
    can(role, permissionFor(command.type)),
    "当前角色没有此操作权限",
    403,
  );
  const current = readDemo(storage) as Platform & {
    _receipts?: Record<string, { result: CommandResult; signature: string }>;
  };
  const receipts = current._receipts || {},
    signature = JSON.stringify({
      role,
      type: command.type,
      entityId: command.entityId,
      project: command.project,
      payload: command.payload,
    });
  const receipt = receipts[command.idempotencyKey];
  if (receipt) {
    requireValue(receipt.signature === signature, "幂等键已用于不同操作", 409);
    return receipt.result;
  }
  const raw = storage.getItem(RECEIPTS);
  if (raw) {
    let old: Record<string, CommandResult>;
    try {
      old = JSON.parse(raw);
    } catch {
      throw new DomainError("命令回执损坏，未重复执行操作", 500);
    }
    if (old[command.idempotencyKey]) return old[command.idempotencyKey];
  }
  const { data, result } = applyCommand(current, command, role);
  receipts[command.idempotencyKey] = { result, signature };
  // One localStorage write is atomic: a quota error cannot persist the mutation without its receipt.
  try {
    storage.setItem(
      KEY,
      JSON.stringify({
        ...data,
        _receipts: Object.fromEntries(Object.entries(receipts).slice(-100)),
      }),
    );
  } catch {
    throw new DomainError("本机存储空间不足或不可写，请导出记录后重试", 507);
  }
  return result;
}
