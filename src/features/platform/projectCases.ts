import type { Platform, Task } from "./types";

const methodNames: Record<string, string> = {
  noise: "高斯噪声",
  brightness: "亮度降低",
};

// Each reference belongs to a task. Frozen execution details take precedence
// over later edits to the draft or knowledge library.
export function projectCaseRows(
  tasks: Task[],
  knowledge: Platform["knowledge"],
) {
  return tasks.flatMap((task) =>
    task.draft.selected.map((caseId) => {
      const run = task.runs.find((r) =>
          r.snapshot.cases.some((c) => c.id === caseId),
        ),
        snapshot = run?.snapshot,
        frozen = snapshot?.cases.find((c) => c.id === caseId),
        entry =
          knowledge.entries.find(
            (c) => c.caseId === caseId && c.state === "PUBLISHED",
          ) || knowledge.entries.find((c) => c.caseId === caseId),
        cfg = task.draft.caseConfigs[caseId],
        configured = !!run || !!cfg?.configured,
        rule = knowledge.rules.find(
          (r) => r.id === (frozen?.rule || entry?.rule),
        ),
        accuracy = entry?.type === "accuracy",
        units = snapshot?.units.filter((u) => u.caseId === caseId) || [],
        total = snapshot?.data.total ?? task.draft.dataCount,
        start = snapshot
          ? (units[0]?.start ?? snapshot.data.start)
          : (cfg?.start ?? 1),
        end = snapshot
          ? (units[0]?.end ?? snapshot.data.end)
          : (cfg?.end ?? total),
        custom = snapshot
          ? start !== 1 || end !== total
          : cfg?.range === "custom",
        validRange =
          Number.isInteger(start) &&
          Number.isInteger(end) &&
          start >= 1 &&
          end >= start &&
          end <= total,
        scope = custom
          ? validRange
            ? `${start}–${end} · ${end - start + 1} 张`
            : "输入范围待确认"
          : total > 0
            ? `全部 ${total} 张`
            : "尚未选择输入",
        methods = snapshot
          ? [
              ...new Set(
                units.map((u) => u.method).filter((m) => m !== "baseline"),
              ),
            ]
          : Object.entries(cfg?.methods || {})
              .filter(([, m]) => m.enabled)
              .map(([key]) => key),
        repeat = snapshot
          ? units.length
            ? Math.max(...units.map((u) => u.repeat))
            : snapshot.repeat
          : (cfg?.repeat ?? 1),
        m = frozen ? frozen.m : (cfg?.m ?? rule?.m),
        decay = frozen ? frozen.decay : cfg ? cfg.decay : rule?.decay;
      return {
        id: task.id + "-" + caseId,
        caseId,
        task,
        run,
        configured,
        name: frozen?.name || entry?.name || caseId,
        // Historical snapshots do not carry a case version in the current API.
        // Do not present today's published version as the executed version.
        version: snapshot ? "运行快照" : entry?.version || "版本待确认",
        type: accuracy
          ? "准确性"
          : entry?.type === "robustness"
            ? "鲁棒性"
            : "—",
        taskName: snapshot?.taskName || task.draft.name || "未命名测试配置",
        scope,
        annotation: snapshot
          ? snapshot.data.annotation
            ? "真值完整配对"
            : "真值待确认"
          : !cfg?.configured
            ? "尚未保存"
            : cfg.annotation === "complete"
              ? "真值完整配对"
              : "真值待确认",
        method: accuracy
          ? "原始输入 · 基线规则"
          : methods.length
            ? `${methods.map((key) => methodNames[key] || key).join("、")} · 重复 ${repeat} 次`
            : "待选择方法",
        rule:
          m == null
            ? "规则待确认"
            : `mAP${accuracy ? " 基线" : ""} ≥ ${m.toFixed(2)}${decay == null ? "" : ` · 退化 ≤ ${decay}%`}`,
        status: run?.runtime.run || (configured ? "待启动" : "待配置"),
      };
    }),
  );
}

export type ProjectCaseRow = ReturnType<typeof projectCaseRows>[number];

export function projectCaseSummary(rows: ProjectCaseRow[]) {
  const configured = rows.filter((r) => r.configured).length;
  return {
    referenced: rows.length,
    configured,
    pending: rows.length - configured,
    running: rows.filter((r) =>
      ["RUNNING", "QUEUED", "PAUSED"].includes(r.status),
    ).length,
  };
}
