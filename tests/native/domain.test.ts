import { describe, it, expect, beforeEach } from "vitest";
import {
  applyCommand,
  readDemo,
  executeDemo,
  blankDraft,
  samples,
} from "../../src/features/platform/demoRepository";
import {
  clone,
  preflight,
  resultOf,
  reportGate,
  automatic,
  can,
  redact,
  matchingBaseline,
} from "../../src/features/platform/rules";
import type {
  Platform,
  Command,
  Role,
} from "../../src/features/platform/types";
let data: Platform;
beforeEach(() => {
  localStorage.clear();
  data = readDemo();
});
const cmd = (
  type: string,
  entityId: string,
  project: string,
  payload: Record<string, unknown> = {},
  revision = 0,
): Command => ({
  type,
  entityId,
  project,
  payload,
  expectedRevision: revision,
  idempotencyKey: crypto.randomUUID(),
});
const apply = (command: Command, role: Role = "lead") =>
  applyCommand(data, command, role);
const completed = () =>
  data.tasks
    .flatMap((t) => t.runs)
    .find((r) => r.snapshot.runId === "RUN-DEMO-001")!;
const draft = () => {
  const d = blankDraft(data, "PRJ-DEMO-001");
  d.name = "新配置";
  d.selected = ["c1", "c2"];
  return d;
};
describe("版本、范围和执行安全", () => {
  it("已提交配置只读，不覆盖固定快照", () => {
    const task = data.tasks.find((t) => t.draft.submitted)!;
    const before = clone(task);
    const change = clone(task.draft);
    change.name = "篡改";
    change.submitted = null;
    expect(() =>
      apply(cmd("task.save", task.id, task.draft.project, { draft: change })),
    ).toThrow("只读");
    expect(task).toEqual(before);
  });
  it("复制创建独立身份且保留原历史", () => {
    const original = data.tasks[0],
      r = apply(cmd("task.copy", original.id, original.draft.project));
    const copy = r.data.tasks[0];
    expect(copy.id).not.toBe(original.id);
    expect(copy.runs).toEqual([]);
    expect(copy.draft.submitted).toBeNull();
    expect(r.data.tasks.find((t) => t.id === original.id)).toEqual(original);
  });
  it("拒绝跨项目复制", () =>
    expect(() =>
      apply(cmd("task.copy", data.tasks[0].id, "PRJ-DEMO-002")),
    ).toThrow("当前项目"));
  it("不能把现有草稿移动到另一项目", () => {
    const t = data.tasks.find((t) => !t.draft.submitted)!;
    const d = clone(t.draft);
    d.project = data.projects.find((p) => p.id !== d.project)!.id;
    expect(() =>
      apply(cmd("task.save", t.id, d.project, { draft: d })),
    ).toThrow("其他项目");
  });
  it("并发过期提交返回版本冲突且不变更原对象", () => {
    expect(() =>
      apply(
        cmd("task.copy", data.tasks[0].id, data.tasks[0].draft.project, {}, 99),
      ),
    ).toThrow("刷新");
    expect(data.revision).toBe(0);
  });
  it("同一幂等键只追加一次对象和审计", () => {
    const c = cmd("task.copy", data.tasks[0].id, data.tasks[0].draft.project);
    const a = executeDemo(c, "lead"),
      b = executeDemo(c, "lead");
    expect(a).toEqual(b);
    expect(readDemo().tasks).toHaveLength(data.tasks.length + 1);
    expect(readDemo().audit).toHaveLength(1);
  });
  it("只读和管理员不自动获得业务写权限", () => {
    for (const role of ["viewer", "admin"] as const)
      expect(() =>
        apply(
          cmd("task.copy", data.tasks[0].id, data.tasks[0].draft.project),
          role,
        ),
      ).toThrow("权限");
    expect(can("admin", "system.write")).toBe(true);
  });
  it("新运行只有排队快照，没有伪造进度或指标", () => {
    const d = draft();
    const saved = apply(cmd("task.save", d.taskId, d.project, { draft: d }));
    const result = applyCommand(
      saved.data,
      cmd("task.start", d.taskId, d.project, {}, saved.data.revision),
      "lead",
    );
    const run = result.data.tasks[0].runs[0],
      source = resultOf(run, samples);
    expect(run.runtime.run).toBe("QUEUED");
    expect(
      source.units.every(
        (u) => !u.done && u.value === null && u.processed === 0,
      ),
    ).toBe(true);
    expect(source.technical).toBe("待完整判定");
  });
  it("多模型计划逐一固定模型/契约，按用例范围与等级生成单元", () => {
    const d = draft();
    d.modelBindings = data.models[0].versions
      .slice(0, 2)
      .map((v) => ({ modelVersion: v.id, adapter: v.revisions[0].id }));
    d.caseConfigs.c2 = {
      configured: true,
      range: "custom",
      start: 10,
      end: 20,
      annotation: "complete",
      m: 0.7,
      decay: 15,
      reason: "缩小检查范围",
      repeat: 2,
      seed: 7,
      methods: {
        noise: { enabled: true, mode: "levels", levels: [3], custom: 0.03 },
        brightness: {
          enabled: false,
          mode: "levels",
          levels: [1],
          custom: 0.6,
        },
      },
    };
    const saved = apply(cmd("task.save", d.taskId, d.project, { draft: d }));
    const result = applyCommand(
      saved.data,
      cmd("task.start", d.taskId, d.project, {}, 1),
      "lead",
    );
    const snap = result.data.tasks[0].runs[0].snapshot;
    expect(snap.units).toHaveLength(10);
    const noise = snap.units.filter((u) => u.method === "noise");
    expect(noise).toHaveLength(4);
    expect(
      noise.every(
        (u) =>
          u.n === 11 &&
          u.seed === 7 &&
          u.parameter === 0.08 &&
          u.label.includes("L3"),
      ),
    ).toBe(true);
    expect(new Set(snap.units.map((u) => u.modelVersion)).size).toBe(2);
    d.methods.noise.levels = [];
    expect(snap.units).toHaveLength(10);
  });
  it("只通过 Schema 检查而没有成功预运行的修订不可启动", () => {
    const d = draft();
    data.models[0].versions[0].revisions[0].preRuns = [];
    expect(preflight(data, d).join()).toContain("预运行尚未通过");
  });
  it("预运行绑定的检查和环境版本必须匹配", () => {
    const d = draft();
    data.models[0].versions[0].revisions[0].preRuns[0].checkId = "OLD";
    expect(preflight(data, d).length).toBeGreaterThan(0);
  });
  it("未发布或未实现用例不可执行", () => {
    const d = draft();
    data.knowledge.entries
      .filter((e) => e.caseId === "c1")
      .forEach((e) => (e.state = "DRAFT"));
    expect(preflight(data, d).join()).toContain("发布版本不存在");
  });
  it("禁止伪造阈值覆盖且必须提供依据", () => {
    const d = draft();
    d.caseConfigs.c1 = {
      configured: true,
      range: "all",
      start: 1,
      end: 100,
      annotation: "complete",
      m: 0.1,
      decay: null,
      reason: "",
      repeat: 1,
      seed: 42,
      methods: d.methods,
    };
    expect(preflight(data, d).join()).toContain("不可覆盖");
    expect(preflight(data, d).join()).toContain("依据");
  });
  it("终止必须有原因，已结束运行不能再次控制", () => {
    const run = data.tasks
      .flatMap((t) => t.runs)
      .find((r) => r.runtime.run === "RUNNING")!;
    expect(() =>
      apply(
        cmd("run.control", run.snapshot.runId, run.snapshot.projectId, {
          action: "stop",
        }),
      ),
    ).toThrow("原因");
    const out = apply(
      cmd("run.control", run.snapshot.runId, run.snapshot.projectId, {
        action: "stop",
        reason: "人工结束测试",
      }),
    );
    expect(
      out.data.tasks
        .flatMap((t) => t.runs)
        .find((r) => r.snapshot.runId === run.snapshot.runId)?.runtime.run,
    ).toBe("TERMINATED");
    const end = completed();
    expect(() =>
      apply(
        cmd("run.control", end.snapshot.runId, end.snapshot.projectId, {
          action: "resume",
        }),
      ),
    ).toThrow("状态");
  });
  it("损坏本地数据不静默重置", () => {
    localStorage.setItem("reggauge-native-platform-v1", "broken");
    expect(() => readDemo()).toThrow("原记录已保留");
    expect(localStorage.getItem("reggauge-native-platform-v1")).toBe("broken");
  });
});
describe("复核、报告与知识版本", () => {
  it("人工改判只追加结论，原始指标和自动结论不变", () => {
    const run = completed(),
      before = resultOf(run, samples);
    const after = apply(
      cmd("run.review", run.snapshot.runId, run.snapshot.projectId, {
        caseId: "c2",
        verdict: "通过",
        note: "人工分析并记录例外",
        mode: "override",
      }),
    );
    const next = after.data.tasks
      .flatMap((t) => t.runs)
      .find((r) => r.snapshot.runId === run.snapshot.runId)!;
    const result = resultOf(next, samples);
    expect(result.units).toEqual(before.units);
    expect(result.technical).toBe(before.technical);
    expect(result.reviews.c2.at(-1)?.verdict).toBe("通过");
    expect(run.runtime.reviews.c2).toEqual(before.reviews.c2);
  });
  it("未完整复核不得生成正式报告，已完成部分可以诊断", () => {
    const source = resultOf(completed(), samples);
    expect(
      reportGate(
        source,
        "formal",
        source.config.cases.map((c) => c.id),
      ),
    ).toContain("全部用例复核后才能封存");
    expect(reportGate(source, "diagnostic", ["c1"])).toEqual([]);
  });
  it("基准不能跨模型、样本范围或重复轮次匹配", () => {
    const original = resultOf(completed(), samples).units[0];
    const baseline = {
      ...original,
      method: "baseline",
      modelVersion: "model-b",
      adapter: "adapter-b",
      start: 1,
      end: 100,
      n: 100,
      repeat: 2,
    };
    const unit = { ...baseline, method: "noise" };
    const alternatives = [
      { ...baseline, modelVersion: "model-a" },
      { ...baseline, adapter: "adapter-a" },
      { ...baseline, start: 2 },
      { ...baseline, repeat: 1 },
    ];
    expect(matchingBaseline(alternatives, unit)).toBeUndefined();
    expect(matchingBaseline([...alternatives, baseline], unit)).toBe(baseline);
  });
  it("没有执行单元时不能宣称证据完整", () => {
    const run = completed();
    run.snapshot.units = [];
    expect(resultOf(run, samples).evidenceComplete).toBe(false);
  });
  it("未执行、缺失指标都不能视为通过", () => {
    const source = resultOf(completed(), samples);
    source.units[0].value = null;
    expect(automatic(source.units)).toBe("无法判定");
    source.units[0].done = false;
    expect(automatic(source.units)).toBe("待完整判定");
    const unknown = {
      ...source.units[0],
      done: true,
      value: 0.9,
      verdict: "无法判定",
    };
    expect(automatic([unknown])).toBe("无法判定");
  });
  it("有技术失败也能生成正式报告，但必须完整复核且证据齐全", () => {
    const run = completed();
    for (const c of run.snapshot.cases)
      run.runtime.reviews[c.id] = [
        {
          revision: 1,
          verdict: "未通过",
          note: "核对指标",
          mode: "agree",
          author: "reviewer",
          self: true,
          files: [],
          at: new Date().toISOString(),
        },
      ];
    run.runtime.sealed = true;
    const source = resultOf(run, samples);
    expect(source.technical).toBe("未通过");
    expect(
      reportGate(
        source,
        "formal",
        source.config.cases.map((c) => c.id),
      ),
    ).toEqual([]);
    source.evidenceComplete = false;
    expect(
      reportGate(
        source,
        "formal",
        source.config.cases.map((c) => c.id),
      ),
    ).toContain("必要指标或证据存在缺口");
  });
  it("报告固定来源内容，后续复核不改变旧报告", () => {
    const run = completed();
    const made = apply(
      cmd("report.create", run.snapshot.runId, run.snapshot.projectId, {
        kind: "diagnostic",
        range: ["c1"],
      }),
    );
    const report = clone(made.data.reports[0]);
    const changed = applyCommand(
      made.data,
      cmd(
        "run.review",
        run.snapshot.runId,
        run.snapshot.projectId,
        { caseId: "c1", mode: "override", verdict: "未通过", note: "新增复核" },
        made.data.revision,
      ),
      "lead",
    );
    expect(changed.data.reports[0]).toEqual(report);
  });
  it("从旧报告重复生成也不重复版本号", () => {
    const run = completed();
    let state = data;
    let previous = "";
    for (let i = 0; i < 3; i++) {
      const made = applyCommand(
        state,
        cmd(
          "report.create",
          run.snapshot.runId,
          run.snapshot.projectId,
          { kind: "diagnostic", range: ["c1"], previousId: previous },
          state.revision,
        ),
        "lead",
      );
      state = made.data;
      if (i === 0) previous = made.result.id;
      expect(state.reports[0].version).toBe(i + 1);
    }
  });
  it("导出必须记录用途并检查授权", () => {
    const report = data.reports[0],
      project = report.source.config.projectId;
    expect(() => apply(cmd("report.export", report.id, project))).toThrow(
      "用途",
    );
    expect(() =>
      apply(
        cmd("report.export", report.id, project, { purpose: "归档" }),
        "viewer",
      ),
    ).toThrow("权限");
    const result = apply(
      cmd("report.export", report.id, project, { purpose: "项目归档" }),
    );
    expect(result.data.audit[0].reason).toBe("项目归档");
  });
  it("已发布知识资产不可就地修改", () => {
    const entry = data.knowledge.entries.find((e) => e.state === "PUBLISHED")!;
    expect(() =>
      apply(cmd("knowledge.save", entry.id, "", { description: "changed" })),
    ).toThrow("发布版本只读");
    const next = apply(
      cmd("knowledge.version", entry.id, "", {
        version: "v99",
        change: "新增规则",
      }),
    );
    expect(next.data.knowledge.entries[0].state).toBe("DRAFT");
    expect(next.data.knowledge.entries.find((e) => e.id === entry.id)).toEqual(
      entry,
    );
  });
  it("占用中的节点不能维护或离线", () => {
    const n = data.system.nodes.find((n) => n.slotsUsed > 0)!;
    for (const state of ["maintenance", "offline"])
      expect(() =>
        apply(
          cmd("system.update", n.id, "", {
            collection: "nodes",
            state,
            reason: "测试",
          }),
          "admin",
        ),
      ).toThrow("运行占用");
  });
  it("日志遮蔽令牌、密码和授权值", () => {
    const text = redact("token=abc password=123 Authorization: Bearer abc.xyz");
    expect(text).not.toContain("abc");
    expect(text).not.toContain("123");
  });
});
it("相同幂等键不可绑定不同操作内容", () => {
  const task = data.tasks[0],
    first = cmd("task.copy", task.id, task.draft.project);
  executeDemo(first, "lead");
  expect(() =>
    executeDemo({ ...first, payload: { name: "不同请求" } }, "lead"),
  ).toThrow("幂等键");
});
it("写入失败时对象与幂等回执均不会部分保存", () => {
  const before = JSON.stringify(data),
    memory = new Map([["reggauge-native-platform-v1", before]]);
  const storage = {
    getItem: (key: string) => memory.get(key) || null,
    setItem: () => {
      throw new Error("quota");
    },
  } as unknown as Storage;
  expect(() =>
    executeDemo(
      cmd("task.copy", data.tasks[0].id, data.tasks[0].draft.project),
      "lead",
      storage,
    ),
  ).toThrow("存储空间");
  expect(memory.get("reggauge-native-platform-v1")).toBe(before);
});
