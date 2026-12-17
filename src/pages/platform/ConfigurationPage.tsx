import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  Alert,
  App,
  Button,
  Checkbox,
  Collapse,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Tooltip,
} from "antd";
import { FloppyDisk, Stack } from "@phosphor-icons/react";
import { useAppDispatch, useAppSelector } from "@/app/hooks";
import { rememberDraft, forgetDraft } from "@/features/platform/uiSlice";
import { usePlatform } from "@/features/platform/usePlatform";
import { blankDraft } from "@/features/platform/demoRepository";
import {
  can,
  clone,
  compatibility,
  preflight,
  modelBindings,
} from "@/features/platform/rules";
import { formatTime } from "@/features/platform/time";
import type {
  Platform,
  TaskDraft,
  CaseConfig,
  KnowledgeEntry,
} from "@/features/platform/types";
import { PageState, EmptyState } from "@/components/platform/feedback";
import {
  DataTable,
  MetricCard,
  StatusTag,
  TaskStepper,
  CompatibilityCheck,
  PreflightCheckPanel,
} from "@/components/platform/primitives";
import { useLeaveGuard } from "@/components/platform/useLeaveGuard";
import { ProjectScope } from "./NativeLayout";
const titles = [
  "选择被测模型",
  "契约校验",
  "选择测试用例",
  "配置用例条件",
  "确认执行计划",
];
const descriptions = [
  "选择本项目要验证的模型版本",
  "校验每个模型的输入输出、资源与已验证修订",
  "从知识库选择适用的发布用例",
  "逐条设置样本、真值、方法和规则",
  "核对范围与多模型执行计划后启动",
];
export function ConfigurationPage() {
  const query = usePlatform(),
    [params] = useSearchParams(),
    project =
      params.get("project") ||
      query.data?.tasks.find((t) => t.id === params.get("task"))?.draft
        .project ||
      query.data?.projects[0]?.id ||
      "";
  return (
    <main id="main" className="workspace config-workspace" tabIndex={-1}>
      <PageState
        loading={query.isLoading}
        error={query.error}
        retry={query.refetch}
      >
        {query.data && (
          <ConfigurationEditor
            key={
              (params.get("task") || project) + ":" + (params.get("step") || "")
            }
            data={query.data}
            project={project}
            taskId={params.get("task") || ""}
            entryStep={params.get("step")}
          />
        )}
      </PageState>
    </main>
  );
}
function ConfigurationEditor({
  data,
  project,
  taskId,
  entryStep,
}: {
  data: Platform;
  project: string;
  taskId: string;
  entryStep: string | null;
}) {
  const task = data.tasks.find((t) => t.id === taskId),
    remembered = useAppSelector((s) => s.platformUI.drafts[taskId || project]),
    dispatch = useAppDispatch(),
    { execute, role, busy } = usePlatform(),
    { message } = App.useApp(),
    navigate = useNavigate();
  const [draft, setDraft] = useState<TaskDraft>(() =>
      clone(
        task?.draft.submitted
          ? task.draft
          : remembered?.value || task?.draft || blankDraft(data, project),
      ),
    ),
    [step, setStep] = useState(
      entryStep && /^[1-5]$/.test(entryStep)
        ? Number(entryStep) - 1
        : (remembered?.step ?? Math.max(0, (task?.step || 1) - 1)),
    ),
    [dirty, setDirty] = useState(remembered?.dirty || false),
    [caseEdit, setCaseEdit] = useState<KnowledgeEntry | null>(null),
    [confirm, setConfirm] = useState(false),
    [checks, setChecks] = useState<string[] | null>(null),
    [form] = Form.useForm<TaskDraft>();
  const readonly = !!draft.submitted || !can(role, "task.write"),
    entries = data.knowledge.entries
      .filter((c) => c.state === "PUBLISHED")
      .filter((c, i, a) => a.findIndex((e) => e.caseId === c.caseId) === i),
    selected = entries.filter((c) => draft.selected.includes(c.caseId)),
    modelRows = data.models
      .filter((m) => m.project === project)
      .flatMap((m) =>
        m.versions.map((v) => ({ id: v.id, model: m, version: v })),
      ),
    version = modelRows.find((m) => m.id === draft.model)?.version;
  function update(change: Partial<TaskDraft>) {
    const value = { ...draft, ...change };
    setDraft(value);
    setDirty(true);
    dispatch(
      rememberDraft({ id: taskId || project, value, step, dirty: true }),
    );
    setChecks(null);
  }
  async function save() {
    try {
      await form.validateFields();
    } catch {
      return false;
    }
    const result = await execute("task.save", draft.taskId, project, {
      draft,
      step: step + 1,
    });
    if (!result) return false;
    setDirty(false);
    dispatch(
      rememberDraft({
        id: taskId || project,
        value: draft,
        step,
        dirty: false,
      }),
    );
    message.success("草稿已保存");
    return true;
  }
  const guard = useLeaveGuard(dirty, save, () =>
    dispatch(forgetDraft(taskId || project)),
  );
  const configFor = (entry: KnowledgeEntry): CaseConfig =>
    draft.caseConfigs[entry.caseId] || {
      configured: false,
      range: draft.range,
      start: draft.start,
      end: draft.end,
      annotation: draft.annotation,
      m: data.knowledge.rules.find((r) => r.id === entry.rule)?.m || 0,
      decay:
        data.knowledge.rules.find((r) => r.id === entry.rule)?.decay ?? null,
      reason: "",
      repeat: draft.repeat,
      seed: draft.seed,
      methods: clone(draft.methods),
    };
  const bindings = modelBindings(draft);
  const units =
    bindings.length *
    selected.reduce((total, c) => {
      const cfg = configFor(c);
      return (
        total +
        cfg.repeat *
          (c.type === "accuracy"
            ? 1
            : 1 +
              (["noise", "brightness"] as const).reduce(
                (n, key) =>
                  n +
                  (cfg.methods[key].enabled
                    ? cfg.methods[key].mode === "custom"
                      ? 1
                      : cfg.methods[key].levels.length
                    : 0),
                0,
              ))
      );
    }, 0);
  const issues = preflight(data, draft),
    sampleExecutions =
      bindings.length *
      selected.reduce((total, c) => {
        const cfg = configFor(c),
          branches =
            c.type === "accuracy"
              ? 1
              : 1 +
                (["noise", "brightness"] as const).reduce(
                  (n, key) =>
                    n +
                    (cfg.methods[key].enabled
                      ? cfg.methods[key].mode === "custom"
                        ? 1
                        : cfg.methods[key].levels.length
                      : 0),
                  0,
                );
        return total + cfg.repeat * branches * (cfg.end - cfg.start + 1);
      }, 0);
  const selectedColumns = [
    {
      title: "用例 / 规则",
      key: "case",
      render: (_: unknown, c: KnowledgeEntry) => (
        <>
          <strong>{c.name}</strong>
          <small className="cell-sub">{c.rule || "规则尚未提供"}</small>
        </>
      ),
    },
    {
      title: "输入范围与标注",
      key: "input",
      render: (_: unknown, c: KnowledgeEntry) => (
        <>
          {configFor(c).start}–{configFor(c).end} ·{" "}
          {configFor(c).end - configFor(c).start + 1} 张
          <small className="cell-sub">
            {configFor(c).annotation === "complete"
              ? "真值完整配对"
              : "真值缺失"}
          </small>
        </>
      ),
    },
    {
      title: "执行方法",
      key: "methods",
      render: (_: unknown, c: KnowledgeEntry) => (
        <>
          {c.type === "accuracy" ? "原始输入" : "高斯噪声、亮度降低"}
          <small className="cell-sub">
            重复 {configFor(c).repeat} 次 · 种子 {configFor(c).seed}
          </small>
        </>
      ),
    },
    {
      title: "最终生效",
      key: "rule",
      render: (_: unknown, c: KnowledgeEntry) => (
        <>
          <strong>mAP ≥ {configFor(c).m.toFixed(2)}</strong>
          <small className="cell-sub">
            {configFor(c).decay === null
              ? "退化不适用"
              : "退化 ≤ " + configFor(c).decay + "%"}
          </small>
        </>
      ),
    },
    {
      title: "操作",
      key: "actions",
      render: (_: unknown, c: KnowledgeEntry) => (
        <Button type="link" disabled={readonly} onClick={() => setCaseEdit(c)}>
          {draft.caseConfigs[c.caseId]?.configured ? "修改配置" : "配置用例"} ↗
        </Button>
      ),
    },
  ];
  async function start() {
    if (!(await save())) return;
    setConfirm(false);
    setChecks(preflight(data, draft));
    message.info("配置已保存，请确认检查结果后提交运行");
  }
  async function submitRun() {
    const result = await execute("task.start", draft.taskId, project);
    if (result) {
      guard.allow();
      setDirty(false);
      dispatch(forgetDraft(taskId || project));
      navigate("/execution?run=" + result.id);
      message.success("运行快照已固定，等待执行服务调度");
    }
  }
  return (
    <>
      <ProjectScope
        project={project}
        task={taskId || undefined}
        active="config"
      />
      <TaskStepper
        current={step}
        onChange={(next) => {
          setStep(next);
          dispatch(
            rememberDraft({
              id: taskId || project,
              value: draft,
              step: next,
              dirty,
            }),
          );
        }}
      />
      {draft.submitted && (
        <Alert
          className="native-snapshot-notice"
          type="info"
          message={"此配置已绑定 " + draft.submitted.runId}
          description={
            <>
              <p>已提交快照只读；编辑需要复制为新测试配置。</p>
              <Space>
                <Button
                  type="primary"
                  onClick={() => {
                    guard.allow();
                    navigate("/execution?run=" + draft.submitted!.runId);
                  }}
                >
                  查看该运行
                </Button>
                <Button
                  disabled={!can(role, "task.write")}
                  onClick={async () => {
                    const r = await execute("task.copy", draft.taskId, project);
                    if (r) {
                      guard.allow();
                      navigate(
                        "/configuration?task=" + r.id + "&project=" + project,
                      );
                    }
                  }}
                >
                  复制为新测试配置
                </Button>
              </Space>
            </>
          }
        />
      )}
      <div className="native-wizard-layout">
        <section className="panel config-panel">
          <header className="panel-header">
            <div>
              <span className="eyebrow">
                STEP {String(step + 1).padStart(2, "0")} / 05
              </span>
              <h2>{titles[step]}</h2>
              <p>{descriptions[step]}</p>
            </div>
            <StatusTag
              status={readonly ? "快照只读" : dirty ? "未保存" : "草稿已保存"}
            />
          </header>
          <div className="native-config-content">
            <Form
              form={form}
              layout="vertical"
              initialValues={draft}
              disabled={readonly}
              onValuesChange={(values) => update(values)}
            >
              {step === 0 && (
                <>
                  <div className="native-form-grid">
                    <Form.Item
                      label="测试配置名称"
                      name="name"
                      rules={[
                        {
                          required: true,
                          whitespace: true,
                          message: "请输入测试配置名称",
                        },
                      ]}
                    >
                      <Input maxLength={100} placeholder="为本次测试配置命名" />
                    </Form.Item>
                    <Form.Item
                      label="负责人"
                      name="owner"
                      rules={[{ required: true }]}
                    >
                      <Select
                        options={[
                          "测试负责人 A",
                          "测试工程师 B",
                          "算法工程师 C",
                          "数据工程师 D",
                        ].map((value) => ({ value, label: value }))}
                      />
                    </Form.Item>
                  </div>
                  <Form.Item name="type" label="测试类型">
                    <Radio.Group
                      options={[
                        { value: "combined", label: "准确性 + 鲁棒性" },
                        { value: "accuracy", label: "准确性" },
                        { value: "robustness", label: "鲁棒性" },
                      ]}
                    />
                  </Form.Item>
                  <h3>本项目模型版本</h3>
                  {modelRows.length ? (
                    <DataTable
                      rowKey="id"
                      dataSource={modelRows}
                      pagination={false}
                      rowSelection={undefined}
                      columns={[
                        {
                          title: "选择",
                          render: (_, r) => (
                            <Checkbox
                              aria-label={"选择模型 " + r.version.label}
                              checked={bindings.some(
                                (b) => b.modelVersion === r.id,
                              )}
                              disabled={readonly || r.version.disabled}
                              onChange={(e) => {
                                const modelBindings = e.target.checked
                                  ? [
                                      ...bindings,
                                      {
                                        modelVersion: r.id,
                                        adapter:
                                          r.version.revisions.at(-1)?.id || "",
                                      },
                                    ]
                                  : bindings.filter(
                                      (b) => b.modelVersion !== r.id,
                                    );
                                update({
                                  modelBindings,
                                  model: modelBindings[0]?.modelVersion || "",
                                  adapter: modelBindings[0]?.adapter || "",
                                  modelReady: modelBindings.length > 0,
                                });
                              }}
                            />
                          ),
                        },
                        {
                          title: "模型",
                          render: (_, r) => (
                            <>
                              <strong>{r.model.name}</strong>
                              <small className="cell-sub">{r.model.id}</small>
                            </>
                          ),
                        },
                        { title: "版本", render: (_, r) => r.version.label },
                        {
                          title: "契约修订",
                          render: (_, r) =>
                            r.version.revisions.at(-1)?.id || "尚未验证",
                        },
                        {
                          title: "状态",
                          render: (_, r) => (
                            <StatusTag
                              status={
                                r.version.disabled
                                  ? "RETIRED"
                                  : r.version.revisions.some(
                                        (rev) => rev.preRuns.length,
                                      )
                                    ? "READY"
                                    : "DRAFT"
                              }
                            />
                          ),
                        },
                      ]}
                    />
                  ) : (
                    <EmptyState
                      description="当前项目尚无模型版本"
                      action={
                        <Link to={"/models?project=" + project}>
                          登记模型版本 ↗
                        </Link>
                      }
                    />
                  )}
                  <Form.Item label="配置说明" name="notes">
                    <Input.TextArea rows={3} />
                  </Form.Item>
                </>
              )}
              {step === 1 && (
                <>
                  <div className="native-model-scope">
                    <h3>
                      {modelRows.find((m) => m.id === draft.model)?.model
                        .name || "尚未选择模型"}{" "}
                      · {version?.label || "—"}
                    </h3>
                    <p>
                      {bindings
                        .map((b) => b.modelVersion + " · " + b.adapter)
                        .join("；") || "契约修订尚未冻结"}
                    </p>
                    <Link
                      to={
                        "/models?project=" +
                        project +
                        "&version=" +
                        draft.model +
                        "&task=" +
                        draft.taskId
                      }
                    >
                      进入模型契约校验 ↗
                    </Link>
                  </div>
                  <PreflightCheckPanel
                    items={[
                      {
                        name: "模型版本",
                        state:
                          version && !version.disabled ? "SUCCEEDED" : "FAILED",
                        detail: version?.id || "返回第一步选择模型",
                      },
                      {
                        name: "冻结契约",
                        state: version?.revisions.length
                          ? "SUCCEEDED"
                          : "FAILED",
                        detail:
                          version?.revisions.at(-1)?.id || "保存并冻结契约修订",
                      },
                      {
                        name: "样例预运行",
                        state: version?.revisions.some((r) => r.preRuns.length)
                          ? "SUCCEEDED"
                          : "UNKNOWN",
                        detail: version?.revisions.some((r) => r.preRuns.length)
                          ? "已有演示预运行记录"
                          : "尚未接入真实预运行服务",
                      },
                    ]}
                  />
                  <Alert
                    type="info"
                    showIcon
                    message="冻结修订作为本次测试的引用版本；修改输入输出契约时必须形成新修订。"
                  />
                </>
              )}
              {step === 2 && (
                <>
                  <CompatibilityCheck
                    issues={!draft.modelReady ? ["请先选择并验证模型契约"] : []}
                  />
                  <DataTable
                    dataSource={entries}
                    rowKey="id"
                    pagination={{ defaultPageSize: 6 }}
                    columns={[
                      {
                        title: "选用",
                        width: 60,
                        render: (_, entry) => {
                          const reasons = compatibility(entry, draft);
                          return (
                            <Tooltip title={reasons.join("；")}>
                              <Checkbox
                                aria-label={"选用 " + entry.name}
                                checked={draft.selected.includes(entry.caseId)}
                                disabled={readonly || !!reasons.length}
                                onChange={(e) =>
                                  update({
                                    selected: e.target.checked
                                      ? [...draft.selected, entry.caseId]
                                      : draft.selected.filter(
                                          (id) => id !== entry.caseId,
                                        ),
                                  })
                                }
                              />
                            </Tooltip>
                          );
                        },
                      },
                      {
                        title: "测试用例",
                        render: (_, entry) => (
                          <>
                            <strong>{entry.name}</strong>
                            <small className="cell-sub">
                              {entry.code} · {entry.version}
                            </small>
                          </>
                        ),
                      },
                      { title: "适用对象", dataIndex: "task" },
                      {
                        title: "发布状态",
                        render: (_, entry) => (
                          <StatusTag status={entry.state} />
                        ),
                      },
                      {
                        title: "执行能力",
                        render: (_, entry) =>
                          entry.executable
                            ? "已接入演示路径"
                            : entry.reason || "未接入",
                      },
                      {
                        title: "详情",
                        render: (_, entry) => (
                          <Link
                            to={
                              "/knowledge?view=cases&case=" +
                              encodeURIComponent(entry.id)
                            }
                          >
                            查看 ↗
                          </Link>
                        ),
                      },
                    ]}
                  />
                </>
              )}
              {step === 3 && (
                <>
                  <div className="native-form-grid">
                    <Form.Item name="dataName" label="输入数据版本">
                      <Select
                        options={[
                          {
                            value: "道路图像集",
                            label: "道路图像集 / v1 · 100 张",
                          },
                        ]}
                      />
                    </Form.Item>
                    <Form.Item name="annotation" label="标注配对">
                      <Select
                        options={[
                          { value: "complete", label: "真值完整配对" },
                          { value: "missing", label: "存在缺失标注" },
                        ]}
                      />
                    </Form.Item>
                    <Form.Item
                      name="start"
                      label="起始样本"
                      rules={[{ required: true }]}
                    >
                      <InputNumber min={1} max={draft.dataCount} />
                    </Form.Item>
                    <Form.Item
                      name="end"
                      label="结束样本"
                      rules={[{ required: true }]}
                    >
                      <InputNumber min={draft.start} max={draft.dataCount} />
                    </Form.Item>
                    <Form.Item name="seed" label="随机种子">
                      <InputNumber min={0} precision={0} />
                    </Form.Item>
                    <Form.Item name="repeat" label="重复次数">
                      <InputNumber min={1} max={10} precision={0} />
                    </Form.Item>
                  </div>
                  <h3>逐条用例条件</h3>
                  <DataTable
                    dataSource={selected}
                    rowKey="id"
                    pagination={false}
                    columns={selectedColumns}
                  />
                  <Alert
                    type="info"
                    message="基础准确性门槛来自发布规则；可覆盖项必须填写依据。每种扰动独立作用于相同原始输入。"
                  />
                </>
              )}
              {step === 4 && (
                <>
                  <div className="native-metric-grid">
                    <MetricCard title="已确认模型" value={bindings.length} />
                    <MetricCard title="关联用例" value={selected.length} />
                    <MetricCard title="计划执行单元" value={units} />
                    <MetricCard title="样本执行次数" value={sampleExecutions} />
                  </div>
                  <div className="section-heading">
                    <h3>执行计划</h3>
                    <Button type="link" onClick={() => setStep(3)}>
                      返回逐条配置 ↗
                    </Button>
                  </div>
                  <DataTable
                    dataSource={selected}
                    rowKey="id"
                    pagination={false}
                    columns={selectedColumns}
                  />
                  <Collapse
                    items={[
                      {
                        key: "snapshot",
                        label: "展开配置与版本快照",
                        children: (
                          <pre className="native-json">
                            {JSON.stringify(
                              {
                                modelBindings: bindings,
                                modelVersion: draft.model,
                                adapter: draft.adapter,
                                data: {
                                  id: draft.dataId,
                                  start: draft.start,
                                  end: draft.end,
                                },
                                rules: selected.map((c) => ({
                                  case: c.code,
                                  version: c.version,
                                  rule: c.rule,
                                })),
                                seed: draft.seed,
                                repeat: draft.repeat,
                              },
                              null,
                              2,
                            )}
                          </pre>
                        ),
                      },
                    ]}
                  />
                  <PreflightCheckPanel
                    items={
                      issues.length
                        ? issues.map((detail, i) => ({
                            name: "待处理 " + (i + 1),
                            state: "FAILED",
                            detail,
                          }))
                        : [
                            {
                              name: "前端配置检查",
                              state: "SUCCEEDED",
                              detail:
                                "模型、用例、输入与参数声明通过；启动时仍需服务端复检。",
                            },
                          ]
                    }
                    onRetry={() => setChecks(preflight(data, draft))}
                  />
                  {checks && (
                    <Alert
                      type={checks.length ? "warning" : "success"}
                      message={
                        checks.length
                          ? checks.join("；")
                          : "配置检查通过，可提交运行"
                      }
                    />
                  )}
                </>
              )}
            </Form>
          </div>
          <footer className="native-wizard-actions">
            <div>
              <Button
                icon={<FloppyDisk size={16} />}
                onClick={save}
                loading={busy}
                disabled={readonly}
              >
                保存草稿
              </Button>
              <small>
                上次保存 {formatTime(task?.savedAt, "YYYY/MM/DD HH:mm")}
              </small>
            </div>
            <Space>
              <Button disabled={step === 0} onClick={() => setStep(step - 1)}>
                上一步
              </Button>
              {step < 4 ? (
                <Button
                  type="primary"
                  onClick={async () => {
                    try {
                      await form.validateFields();
                      setStep(step + 1);
                    } catch {
                      message.warning("请完成当前步骤的必填项");
                    }
                  }}
                >
                  下一步
                </Button>
              ) : (
                <Button
                  type="primary"
                  disabled={readonly || issues.length > 0}
                  onClick={() => setConfirm(true)}
                >
                  检查并确认运行
                </Button>
              )}
            </Space>
          </footer>
        </section>
        <aside className="panel plan-aside native-plan-aside">
          <header className="panel-header">
            <h2>
              <Stack size={18} /> 本次执行计划
            </h2>
            <StatusTag status="预览" />
          </header>
          <div className="native-plan-body">
            <div className="native-metric-grid two">
              <MetricCard title="被测模型" value={bindings.length} unit="个" />
              <MetricCard title="关联用例" value={selected.length} unit="项" />
              <MetricCard title="计划执行单元" value={units} unit="个" />
              <MetricCard title="样本执行次数" value={sampleExecutions} />
            </div>
            <dl>
              <dt>模型与契约</dt>
              <dd>
                {version?.label || "未选择"} · {draft.adapter || "未校验"}
              </dd>
              <dt>输入</dt>
              <dd>{draft.dataName} / v1</dd>
              <dt>规则</dt>
              <dd>
                {selected
                  .map((c) => c.rule?.replace("RULE-DEMO-", ""))
                  .join(" · ") || "未选择"}
              </dd>
            </dl>
            {issues.length > 0 && (
              <Alert
                type="warning"
                message={issues.length + " 项配置待处理"}
                description={issues[0]}
              />
            )}
            <p className="native-plan-flow">模型与契约 → 匹配基准 → 独立扰动</p>
            <small>
              每个被测版本固定其契约、数据与规则。独立方法不叠加、不相乘展开。
            </small>
          </div>
        </aside>
      </div>
      {guard.dialog}
      <CaseConfigEditor
        entry={caseEdit}
        initial={caseEdit ? configFor(caseEdit) : undefined}
        onClose={() => setCaseEdit(null)}
        onSave={(value) => {
          if (caseEdit)
            update({
              caseConfigs: { ...draft.caseConfigs, [caseEdit.caseId]: value },
            });
          setCaseEdit(null);
        }}
      />
      <Modal
        title="确认执行计划"
        open={confirm}
        onCancel={() => setConfirm(false)}
        footer={
          <Space>
            <Button onClick={() => setConfirm(false)}>返回配置</Button>
            <Button loading={busy} onClick={start}>
              保存并检查
            </Button>
            <Button
              type="primary"
              disabled={dirty || issues.length > 0}
              loading={busy}
              onClick={submitRun}
            >
              提交运行
            </Button>
          </Space>
        }
      >
        <p>提交后固定模型、输入、用例及规则版本，后续修改必须创建新配置。</p>
        <p>
          {selected.length} 个用例 · {units} 个执行单元 · {sampleExecutions}{" "}
          次样本执行
        </p>
        {data.mode === "demo" && (
          <Alert
            type="info"
            message="当前为演示环境；新运行只记录排队快照，不会伪造推理结果。"
          />
        )}
      </Modal>
    </>
  );
}
function CaseConfigEditor({
  entry,
  initial,
  onClose,
  onSave,
}: {
  entry: KnowledgeEntry | null;
  initial?: CaseConfig;
  onClose: () => void;
  onSave: (value: CaseConfig) => void;
}) {
  const [form] = Form.useForm<CaseConfig>();
  return (
    <Drawer
      title={entry?.name + " · 用例条件"}
      open={!!entry}
      onClose={onClose}
      width={650}
      destroyOnHidden
      afterOpenChange={(open) => {
        if (open && initial) {
          form.resetFields();
          form.setFieldsValue(initial);
        }
      }}
      extra={
        <Button
          type="primary"
          onClick={async () => {
            const value = await form.validateFields();
            onSave({ ...initial!, ...value, configured: true });
          }}
        >
          保存用例配置
        </Button>
      }
    >
      <Form form={form} layout="vertical">
        <div className="native-form-grid">
          <Form.Item name="start" label="起始样本" rules={[{ required: true }]}>
            <InputNumber min={1} />
          </Form.Item>
          <Form.Item
            name="end"
            label="结束样本"
            rules={[
              { required: true },
              ({ getFieldValue }) => ({
                validator: (_, value) =>
                  value >= getFieldValue("start")
                    ? Promise.resolve()
                    : Promise.reject(new Error("结束样本不能小于起始样本")),
              }),
            ]}
          >
            <InputNumber min={1} />
          </Form.Item>
          <Form.Item
            name="m"
            label="mAP@0.50 门槛"
            rules={[{ required: true }]}
          >
            <InputNumber
              min={0}
              max={1}
              step={0.01}
              disabled={entry?.type === "accuracy"}
            />
          </Form.Item>
          <Form.Item name="decay" label="相对退化上限（%）">
            <InputNumber
              min={0}
              max={100}
              disabled={entry?.type === "accuracy"}
            />
          </Form.Item>
          <Form.Item name="repeat" label="重复次数">
            <InputNumber min={1} max={10} />
          </Form.Item>
          <Form.Item name="seed" label="随机种子">
            <InputNumber min={0} precision={0} />
          </Form.Item>
        </div>
        {entry?.type === "robustness" &&
          (["noise", "brightness"] as const).map((key) => (
            <section className="native-method-card" key={key}>
              <Form.Item
                name={["methods", key, "enabled"]}
                valuePropName="checked"
              >
                <Checkbox>{key === "noise" ? "高斯噪声" : "亮度降低"}</Checkbox>
              </Form.Item>
              <Form.Item name={["methods", key, "levels"]} label="独立强度等级">
                <Checkbox.Group
                  options={[
                    { value: 1, label: "L1" },
                    { value: 2, label: "L2" },
                    { value: 3, label: "L3" },
                  ]}
                />
              </Form.Item>
            </section>
          ))}
        <Form.Item
          name="reason"
          label="配置或阈值变更依据"
          rules={
            entry?.type === "robustness"
              ? [
                  {
                    required: true,
                    whitespace: true,
                    message: "请填写配置依据",
                  },
                ]
              : []
          }
        >
          <Input.TextArea rows={3} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}
