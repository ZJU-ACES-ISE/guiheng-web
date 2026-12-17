import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  Alert,
  App,
  Button,
  Collapse,
  Descriptions,
  Drawer,
  Dropdown,
  Tag,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Space,
} from "antd";
import {
  Check,
  Stack,
  FileText,
  Cpu,
  ChartLine,
  Checks,
  Archive,
  CaretDown,
  SlidersHorizontal,
  Play,
  Pause,
  Stop,
} from "@phosphor-icons/react";
import { useExecutionEvents } from "@/features/platform/events";
import { usePlatform } from "@/features/platform/usePlatform";
import {
  findRun,
  resultOf,
  can,
  reportGate,
  automatic,
  redact,
  matchingBaseline,
} from "@/features/platform/rules";
import { samples } from "@/features/platform/demoRepository";
import { formatTime } from "@/features/platform/time";
import type { Run, UnitResult, Platform } from "@/features/platform/types";
import { PageState, EmptyState } from "@/components/platform/feedback";
import {
  DataTable,
  StatusTag,
  MetricCard,
  BaselineComparison,
  TraceabilityPanel,
} from "@/components/platform/primitives";
import {
  ExecutionGraph,
  JudgmentExplainPanel,
  LiveLogViewer,
  ResourceMonitor,
  type LogRecord,
} from "@/components/platform/execution";
import { ExportDialog, downloadText } from "@/components/platform/exports";
import {
  metricReady,
  metricStatus,
  filterMetrics,
} from "@/features/platform/executionMetrics";
const stageIcons = [
  FileText,
  Stack,
  Cpu,
  ChartLine,
  SlidersHorizontal,
  Checks,
  Archive,
];
const stageNames = [
  "输入准备",
  "扰动生成",
  "模型推理",
  "指标计算",
  "阈值判定",
  "结果复核",
  "结果封存",
];
export function ExecutionPage() {
  const query = usePlatform(),
    [params] = useSearchParams(),
    id = params.get("run") || "",
    run = query.data ? findRun(query.data, id) : undefined;
  return (
    <main
      id="main"
      className={
        "workspace execution-workspace" +
        (params.get("stage") === "3" ? " native-metrics-view" : "")
      }
      tabIndex={-1}
    >
      <PageState
        loading={query.isLoading}
        error={query.error}
        retry={query.refetch}
      >
        {run && query.data ? (
          <RunView key={id} run={run} data={query.data} />
        ) : (
          <EmptyState
            description={
              id ? "运行不存在或不在当前授权范围" : "请选择一个固定运行快照"
            }
            action={<Link to="/workspace">返回工作台选择运行 ↗</Link>}
          />
        )}
      </PageState>
    </main>
  );
}
function RunView({ run, data }: { run: Run; data: Platform }) {
  const [params, setParams] = useSearchParams(),
    navigate = useNavigate(),
    { execute, role, busy, refetch } = usePlatform(),
    { message } = App.useApp(),
    [control, setControl] = useState<"pause" | "resume" | "stop" | null>(null),
    [review, setReview] = useState<string | null>(null),
    [unitDetail, setUnitDetail] = useState<UnitResult | null>(null),
    [trace, setTrace] = useState(false),
    [logExport, setLogExport] = useState<LogRecord[] | null>(null),
    [filter, setFilter] = useState("all"),
    [controlForm] = Form.useForm(),
    [reviewForm] = Form.useForm();
  const events = useExecutionEvents(
    run.snapshot.runId,
    data.mode === "service",
    refetch,
  );
  const source = useMemo(
      () =>
        data.results?.[run.snapshot.runId] ||
        resultOf(run, data.mode === "demo" ? samples : {}),
      [run, data],
    ),
    p = run.snapshot,
    caseId = params.get("case") || p.cases[0]?.id,
    selected = p.cases.find((c) => c.id === caseId) || p.cases[0],
    stage = Math.max(
      0,
      Math.min(
        6,
        Number(
          params.get("stage") ?? (run.runtime.run === "SUCCEEDED" ? 4 : 2),
        ) || 0,
      ),
    );
  const units = source.units.filter((u) => u.caseId === selected?.id),
    reviewed = p.cases.filter((c) => run.runtime.reviews[c.id]?.length).length,
    complete = source.complete,
    terminal = ["SUCCEEDED", "FAILED", "TERMINATED"].includes(run.runtime.run),
    formalIssues = reportGate(
      source,
      "formal",
      p.cases.map((c) => c.id),
    );
  function openStage(i: number) {
    params.set("stage", String(i));
    setParams(params);
    setFilter("all");
  }
  const stageNotes = [
    p.data.selected + " 张 · 输入已就绪",
    units.filter((u) => u.method !== "baseline").length +
      " 个扰动单元 · 独立执行",
    units.reduce((n, u) => n + u.processed, 0) +
      " / " +
      units.reduce((n, u) => n + u.n, 0) +
      " 次推理",
    units.filter(metricReady).length + " / " + units.length + " 单元指标可查看",
    units.filter((u) => u.done).length + " / " + units.length + " 单元已判定",
    p.cases.length - reviewed + " 项待复核",
    source.sealed
      ? "已完成演示封存"
      : "待复核 " + (p.cases.length - reviewed) + " 项",
  ];
  const nodes = useMemo(
    () =>
      stageNames.map((name, i) => ({
        id: String(i),
        name,
        state:
          data.mode === "service"
            ? run.runtime.topology?.nodes.find((n) => n.name === name)?.state ||
              "UNKNOWN"
            : i === 3
              ? units.length > 0 && units.every(metricReady)
                ? "SUCCEEDED"
                : "PENDING"
              : i < 5
                ? complete
                  ? "SUCCEEDED"
                  : i === 2
                    ? run.runtime.run
                    : "PENDING"
                : i === 5
                  ? reviewed === p.cases.length
                    ? "SUCCEEDED"
                    : "PENDING"
                  : source.sealed
                    ? "SUCCEEDED"
                    : "PENDING",
        detail: stageNotes[i],
      })),
    [run, data.mode, reviewed, source.sealed, stageNotes.join("|")],
  );
  const scoped = stage >= 5 ? source.units : units,
    filtered =
      stage === 3
        ? filterMetrics(scoped, filter)
        : scoped.filter((u) => filter === "all" || u.verdict === filter);
  const HeadingIcon = stageIcons[stage],
    metricComplete = units.length > 0 && units.every(metricReady),
    metricStageLabel = metricComplete
      ? data.mode === "demo"
        ? "演示完成"
        : "计算完成"
      : units.length > 0 && units.every((u) => u.done)
        ? "存在缺口"
        : units.some((u) => u.done)
          ? "部分完成"
          : "等待开始";
  function openReview(id: string) {
    setReview(id);
    const automaticVerdict = automatic(
      source.units.filter((u) => u.caseId === id),
    );
    reviewForm.resetFields();
    reviewForm.setFieldsValue({
      caseId: id,
      verdict: automaticVerdict,
      mode: "agree",
      note: "",
    });
  }
  async function submitReview() {
    const values = await reviewForm.validateFields().catch(() => null);
    if (!values) return;
    if (values.mode === "agree")
      values.verdict = automatic(
        source.units.filter((u) => u.caseId === values.caseId),
      );
    if (await execute("run.review", p.runId, p.projectId, values)) {
      setReview(null);
      message.success("复核意见已追加，自动指标与判定保持原值");
    }
  }
  async function makeReport(kind: "formal" | "diagnostic") {
    const range = p.cases.map((c) => c.id),
      issues = reportGate(source, kind, range);
    if (issues.length) {
      message.warning(issues.join("；"));
      return;
    }
    const result = await execute("report.create", p.runId, p.projectId, {
      kind,
      range,
    });
    if (result)
      navigate("/reports?project=" + p.projectId + "&report=" + result.id);
  }
  const commonColumns = [
    {
      key: "unit",
      title: "执行单元",
      render: (_: unknown, u: UnitResult) => (
        <>
          <strong>{u.label}</strong>
          <small className="cell-sub">
            {u.caseName} · {u.modelVersion || p.modelVersion} · {u.id}
          </small>
        </>
      ),
    },
    {
      key: "count",
      title: "已处理 / 计划",
      render: (_: unknown, u: UnitResult) => u.processed + " / " + u.n,
    },
    {
      key: "map",
      title: "mAP@0.50",
      render: (_: unknown, u: UnitResult) => u.value?.toFixed(2) ?? "未提供",
    },
    {
      key: "decay",
      title: "相对退化",
      render: (_: unknown, u: UnitResult) =>
        u.method === "baseline"
          ? "不适用"
          : u.actualDecay === null
            ? "不可计算"
            : u.actualDecay.toFixed(1) + "%",
    },
    {
      key: "verdict",
      title: "自动判定",
      render: (_: unknown, u: UnitResult) => <StatusTag status={u.verdict} />,
    },
    {
      key: "action",
      title: "操作",
      render: (_: unknown, u: UnitResult) => (
        <Button type="link" onClick={() => setUnitDetail(u)}>
          查看依据
        </Button>
      ),
    },
  ];
  const audit = data.audit.filter((a) => a.objectId === p.runId),
    node = data.system.nodes[0];
  return (
    <>
      <div className="project-context native-execution-context">
        <div>
          <Link
            className="native-back-link"
            to={"/tasks?project=" + p.projectId + "&view=cases"}
          >
            ← 返回项目用例
          </Link>
          <span>当前用例</span>
          <strong>{selected?.name}</strong>
          <Dropdown
            trigger={["click"]}
            menu={{
              selectable: true,
              selectedKeys: [selected?.id || ""],
              items: p.cases.map((c) => ({ key: c.id, label: c.name })),
              onClick: ({ key }) => {
                params.set("case", key);
                setParams(params);
                setFilter("all");
              },
            }}
          >
            <Button
              type="link"
              className="native-case-switch"
              aria-label="切换用例"
            >
              切换用例 <CaretDown size={12} aria-hidden />
            </Button>
          </Dropdown>
        </div>
        <nav aria-label="项目内导航">
          <Link
            to={"/configuration?project=" + p.projectId + "&task=" + p.taskId}
            aria-current="page"
          >
            测试配置
          </Link>
          <Link to={"/tasks?project=" + p.projectId + "&view=cases"}>
            项目用例
          </Link>
          <Link to={"/reports?project=" + p.projectId}>项目报告</Link>
        </nav>
      </div>
      <div className="native-run-toolbar">
        <span>当前运行</span>
        <Select
          aria-label="当前运行"
          value={p.runId}
          onChange={(id) => navigate("/execution?run=" + id)}
          options={data.tasks
            .filter((t) => t.draft.project === p.projectId)
            .flatMap((t) => t.runs)
            .map((r) => ({ value: r.snapshot.runId, label: r.snapshot.runId }))}
        />
        <span>查看范围</span>
        <Select
          aria-label="查看范围"
          value={caseId}
          onChange={(value) => {
            params.set("case", value);
            setParams(params);
          }}
          options={p.cases.map((c) => ({ value: c.id, label: c.name }))}
        />
        <span className="native-grow" />
        {["RUNNING", "PAUSED", "QUEUED"].includes(run.runtime.run) && (
          <Space>
            <StatusTag status={run.runtime.run} />
            {run.runtime.run !== "QUEUED" && (
              <Button
                disabled={!can(role, "run.control")}
                icon={
                  run.runtime.run === "PAUSED" ? (
                    <Play size={14} />
                  ) : (
                    <Pause size={14} />
                  )
                }
                onClick={() => {
                  controlForm.resetFields();
                  setControl(run.runtime.run === "PAUSED" ? "resume" : "pause");
                }}
              >
                {run.runtime.run === "PAUSED" ? "继续" : "暂停"}
              </Button>
            )}
            <Button
              danger
              disabled={!can(role, "run.control")}
              icon={<Stop size={14} />}
              onClick={() => {
                controlForm.resetFields();
                setControl("stop");
              }}
            >
              终止
            </Button>
          </Space>
        )}
      </div>
      <div className="stage-row native-stage-row" aria-label="执行阶段">
        {stageNames.map((name, i) => {
          const StageIcon = stageIcons[i];
          return (
            <Button
              key={name}
              className={
                "native-stage-card " +
                (stage === i ? "selected" : "") +
                (nodes[i].state === "SUCCEEDED" ? " completed" : "")
              }
              aria-pressed={stage === i}
              onClick={() => openStage(i)}
            >
              <span className="native-stage-title">
                <span className="native-stage-icon">
                  <StageIcon size={16} aria-hidden />
                </span>
                <strong>{name}</strong>
                <span
                  className={
                    "native-stage-indicator " +
                    (nodes[i].state === "SUCCEEDED" ? "done" : "")
                  }
                  aria-label={
                    nodes[i].state === "SUCCEEDED" ? "阶段完成" : "阶段待就绪"
                  }
                >
                  {nodes[i].state === "SUCCEEDED" ? (
                    <Check size={14} aria-hidden />
                  ) : (
                    "·"
                  )}
                </span>
              </span>
              <span>{stageNotes[i]}</span>
              <small>
                {stage === i
                  ? "当前查看"
                  : i === 2
                    ? "查看执行监控"
                    : "查看阶段详情"}
              </small>
            </Button>
          );
        })}
      </div>
      <section
        className={
          "panel native-stage-panel" +
          (stage === 3 ? " native-metrics-panel" : "")
        }
      >
        <header className="sd-header">
          <span className="sd-heading-icon">
            <HeadingIcon size={23} aria-hidden />
          </span>
          <h2>{stageNames[stage]}</h2>
          {stage === 3 ? (
            <Tag
              bordered={false}
              className={
                "native-metric-status " +
                (metricComplete
                  ? "green"
                  : units.some((u) => u.done)
                    ? "amber"
                    : "neutral")
              }
            >
              {metricStageLabel}
            </Tag>
          ) : (
            <StatusTag
              status={
                stage < 5 && complete
                  ? "演示完成"
                  : stage === 6 && source.sealed
                    ? "已封存"
                    : stage === 5
                      ? "待复核"
                      : run.runtime.run
              }
            />
          )}
          <Button className="sd-return" onClick={() => openStage(2)}>
            返回执行监控
          </Button>
        </header>
        <div className="sd-body">
          <div className="sd-toolbar">
            <span>
              {stage >= 5
                ? "全运行共享 · " + p.taskName
                : "当前用例 · " + selected?.name}
            </span>
            <Button onClick={() => refetch()}>刷新阶段状态</Button>
          </div>
          <p className="sd-scope-note">
            {stage >= 5
              ? "复核与封存属于全运行范围，不随局部用例筛选改变。"
              : "筛选仅影响当前阶段的查看范围，不改变运行控制或提交快照。"}
          </p>
          {stage === 0 && (
            <>
              <div className="native-metric-grid">
                <MetricCard
                  title="输入样本"
                  value={p.data.selected}
                  unit="张"
                />
                <MetricCard
                  title="范围"
                  value={p.data.start + "–" + p.data.end}
                />
                <MetricCard title="标注版本" value={p.data.annotation} />
                <MetricCard title="随机种子" value={p.seed} />
              </div>
              <Descriptions
                bordered
                column={2}
                items={[
                  { key: "model", label: "模型版本", children: p.modelVersion },
                  { key: "adapter", label: "契约修订", children: p.adapter },
                  {
                    key: "data",
                    label: "数据版本",
                    children: p.data.id + " / " + p.data.version,
                  },
                  { key: "snapshot", label: "配置快照", children: p.configId },
                  {
                    key: "at",
                    label: "快照时间",
                    children: formatTime(p.createdAt, "YYYY/MM/DD HH:mm:ss"),
                  },
                  {
                    key: "count",
                    label: "排除样本",
                    children:
                      p.data.excluded + " · " + (p.data.reason || "无排除"),
                  },
                ]}
              />
              <Button type="link" onClick={() => setTrace(true)}>
                查看版本与规则追溯 ↗
              </Button>
            </>
          )}
          {stage === 1 && (
            <>
              <div className="native-metric-grid">
                <MetricCard
                  title="无扰动基准"
                  value={units.filter((u) => u.method === "baseline").length}
                />
                <MetricCard
                  title="独立扰动单元"
                  value={units.filter((u) => u.method !== "baseline").length}
                />
                <MetricCard title="重复次数" value={p.repeat} />
                <MetricCard title="随机种子" value={p.seed} />
              </div>
              <DataTable
                dataSource={units}
                pagination={false}
                columns={[
                  { title: "方法 / 分支", dataIndex: "label" },
                  { title: "参数", dataIndex: "parameterText" },
                  { title: "轮次", dataIndex: "repeat" },
                  { title: "样本量", dataIndex: "n" },
                  { title: "规则版本", dataIndex: "rule" },
                ]}
              />
              <Alert
                type="info"
                message="每种方法独立作用于原始输入，并与同一范围的无扰动基准比较。"
              />
            </>
          )}
          {stage === 2 && (
            <>
              {data.mode === "service" && (
                <Alert type="info" message={"事件连接：" + events.state} />
              )}
              {data.mode === "demo" || run.runtime.topology ? (
                <ExecutionGraph
                  nodes={run.runtime.topology?.nodes || nodes}
                  edges={run.runtime.topology?.edges}
                  onSelect={(id) => {
                    const index = nodes.findIndex(
                      (n) =>
                        n.id === id ||
                        n.name ===
                          run.runtime.topology?.nodes.find(
                            (node) => node.id === id,
                          )?.name,
                    );
                    if (index >= 0) openStage(index);
                  }}
                />
              ) : (
                <EmptyState description="执行服务尚未提供真实拓扑" />
              )}
              <div className="native-inference-layout">
                <section className="native-scene">
                  <h3>
                    运行样例回放 <StatusTag status="演示媒体" />
                  </h3>
                  <img
                    src="/prototypes/assets/03-execution/road-scene-demo-041.png"
                    alt="原型提供的道路场景演示样本"
                  />
                  <p>
                    样例媒体与本次运行的真实输出分开标识；原始输出服务未接入。
                  </p>
                  <Collapse
                    items={[
                      {
                        key: "media",
                        label: "查看原型演示视频与阶段截图",
                        children: (
                          <>
                            <video
                              muted
                              controls
                              preload="metadata"
                              src="/prototypes/assets/03-execution/simulation-media/demo.webm"
                              aria-label="固定演示回放视频"
                            />
                            <div className="native-media-thumbnails">
                              {["before", "during", "after"].map((name, i) => (
                                <figure key={name}>
                                  <img
                                    src={
                                      "/prototypes/assets/03-execution/simulation-media/" +
                                      name +
                                      ".png"
                                    }
                                    alt={
                                      ["执行前", "执行中", "执行后"][i] +
                                      "演示截图"
                                    }
                                  />
                                  <figcaption>
                                    {["执行前", "执行中", "执行后"][i]}
                                  </figcaption>
                                </figure>
                              ))}
                            </div>
                          </>
                        ),
                      },
                    ]}
                  />
                </section>
                <ResourceMonitor
                  node={node.name + " · 演示采样"}
                  samples={[
                    {
                      at: node.heartbeat,
                      cpu: node.cpu,
                      memory: node.memory,
                      gpu: node.gpuUsed,
                    },
                  ]}
                />
              </div>
              <DataTable dataSource={units} columns={commonColumns} />
              <LiveLogViewer
                onExport={can(role, "report.export") ? setLogExport : undefined}
                records={
                  data.mode === "service"
                    ? events.records
                    : audit.map((a) => ({
                        id: a.id,
                        at: formatTime(a.at, "HH:mm:ss"),
                        level: "INFO",
                        message: a.action + " " + a.reason,
                      }))
                }
                cursor={
                  data.mode === "service" ? String(events.cursor) : audit[0]?.id
                }
                onReload={data.mode === "service" ? events.reconnect : refetch}
              />
              {run.runtime.run === "QUEUED" && (
                <Alert
                  type="info"
                  message="运行快照已固定，等待调度。当前演示环境未连接执行服务，不会自动产生推理结果。"
                />
              )}
            </>
          )}
          {(stage === 3 || stage === 4) && (
            <>
              <div className="native-metric-grid">
                {stage === 4 ? (
                  <>
                    <MetricCard
                      title="通过"
                      value={units.filter((u) => u.verdict === "通过").length}
                      note="满足全部适用门槛"
                    />
                    <MetricCard
                      title="未通过"
                      value={units.filter((u) => u.verdict === "未通过").length}
                      note="至少一项门槛不满足"
                    />
                    <MetricCard
                      title="待判定 / 无法判定"
                      value={
                        units.filter(
                          (u) => !["通过", "未通过"].includes(u.verdict),
                        ).length
                      }
                      note="未完成与缺值不计通过"
                    />
                    <MetricCard
                      title="判定来源"
                      value="规则快照"
                      note="不会热改当前运行"
                    />
                  </>
                ) : (
                  <>
                    <MetricCard
                      title="计划单元"
                      value={units.length}
                      note="当前查看范围"
                    />
                    <MetricCard
                      title="指标可查看"
                      value={units.filter(metricReady).length}
                      note={
                        data.mode === "demo"
                          ? "已完成且有匹配演示值"
                          : "已完成且有匹配指标值"
                      }
                    />
                    <MetricCard
                      title="指标待就绪"
                      value={units.filter((u) => !metricReady(u)).length}
                      note="等待或缺失单独保留"
                    />
                    <MetricCard
                      title="核心指标"
                      value="mAP@0.50"
                      note="点估计演示"
                    />
                  </>
                )}
              </div>
              <section className="sd-section">
                <header>
                  <h3>{stage === 4 ? "逐项阈值判定" : "指标计算明细"}</h3>
                  <p>
                    {stage === 4
                      ? "绝对指标与相对退化分别检查；人工复核不覆盖自动结果。"
                      : "指标按每个单元的完整样本范围展示，不是当前图片的分数。"}
                  </p>
                </header>
                <div className="native-filter-bar">
                  <span>{stage === 3 ? "指标状态" : "自动判定"}</span>
                  <Select
                    aria-label={stage === 3 ? "指标状态筛选" : "自动判定筛选"}
                    value={filter}
                    onChange={setFilter}
                    options={
                      stage === 3
                        ? [
                            { value: "all", label: "全部状态" },
                            { value: "ready", label: "指标可查看" },
                            { value: "pending", label: "待就绪／缺失" },
                          ]
                        : ["all", "通过", "未通过", "无法判定", "未执行"].map(
                            (value) => ({
                              value,
                              label: value === "all" ? "全部判定" : value,
                            }),
                          )
                    }
                  />
                  <span className="native-grow" />
                  {filtered.length} 个单元
                </div>
                <DataTable
                  dataSource={filtered}
                  pagination={false}
                  columns={
                    stage === 3
                      ? [
                          {
                            ...commonColumns[0],
                            width: "23%",
                            render: (_: unknown, u: UnitResult) => (
                              <>
                                <strong>{u.label}</strong>
                                <small className="cell-sub">
                                  {u.caseName} · {u.id}
                                </small>
                              </>
                            ),
                          },
                          { ...commonColumns[1], width: "18%" },
                          {
                            ...commonColumns[2],
                            width: "16%",
                            render: (_: unknown, u: UnitResult) =>
                              metricReady(u) ? u.value!.toFixed(2) : "—",
                          },
                          {
                            ...commonColumns[3],
                            width: "14%",
                            render: (_: unknown, u: UnitResult) =>
                              u.method === "baseline"
                                ? "不适用"
                                : metricReady(u) &&
                                    typeof u.actualDecay === "number" &&
                                    Number.isFinite(u.actualDecay)
                                  ? u.actualDecay.toFixed(1) + "%"
                                  : "—",
                          },
                          {
                            key: "metric-status",
                            title: "状态",
                            width: "15%",
                            render: (_: unknown, u: UnitResult) => {
                              const status = metricStatus(u);
                              return (
                                <Tag
                                  bordered={false}
                                  className={
                                    "native-metric-status " + status.tone
                                  }
                                >
                                  {status.label}
                                </Tag>
                              );
                            },
                          },
                          commonColumns[5],
                        ]
                      : [
                          commonColumns[0],
                          {
                            title: "绝对指标门槛",
                            render: (_, u: UnitResult) => (
                              <>
                                {u.value === null
                                  ? "未提供"
                                  : u.value.toFixed(2)}{" "}
                                ≥ {u.m.toFixed(2)}
                                <small className="cell-sub">
                                  {u.value === null
                                    ? "指标未就绪"
                                    : u.value >= u.m
                                      ? "达到门槛"
                                      : "未达到门槛"}
                                </small>
                              </>
                            ),
                          },
                          {
                            title: "退化门槛",
                            render: (_, u: UnitResult) =>
                              u.method === "baseline"
                                ? "基准不适用"
                                : (u.actualDecay === null
                                    ? "不可计算"
                                    : u.actualDecay.toFixed(1) + "%") +
                                  " ≤ " +
                                  u.decay +
                                  "%",
                          },
                          commonColumns[4],
                          commonColumns[5],
                        ]
                  }
                />
              </section>
              {stage === 3 ? (
                <section className="sd-section native-calculation-method">
                  <header>
                    <h3>计算口径</h3>
                    <p>
                      指标实现版本、匹配及平均方式、MPR 统计方法需要另行冻结。
                    </p>
                  </header>
                  <p className="sd-note">
                    相对退化 =（对应基准值 − 当前单元值）÷ 对应基准值 ×
                    100%。基准为零、缺失或不兼容时显示不可计算。各单元 mAP
                    不作简单平均；原始输出和计算日志未接入。
                  </p>
                </section>
              ) : (
                <>
                  <section className="sd-section">
                    <header>
                      <h3>用例规则版本</h3>
                    </header>
                    <DataTable
                      dataSource={p.cases.filter((c) => c.id === caseId)}
                      pagination={false}
                      columns={[
                        { title: "用例", dataIndex: "name" },
                        { title: "规则版本", dataIndex: "rule" },
                        {
                          title: "用例自动汇总",
                          render: (_, c) => (
                            <StatusTag
                              status={automatic(
                                source.units.filter((u) => u.caseId === c.id),
                              )}
                            />
                          ),
                        },
                      ]}
                    />
                  </section>
                  <p className="sd-note">
                    正式报告检查执行完整性、证据与复核，不要求技术判定必须通过。置信区间与真实原件未提供时保持缺失状态。
                  </p>{" "}
                </>
              )}
            </>
          )}
          {stage === 5 && (
            <>
              <div className="native-metric-grid">
                <MetricCard title="待复核" value={p.cases.length - reviewed} />
                <MetricCard
                  title="已复核"
                  value={reviewed}
                  note={reviewed + " / " + p.cases.length + " 用例"}
                />
                <MetricCard
                  title="自动未通过"
                  value={
                    p.cases.filter(
                      (c) =>
                        automatic(
                          source.units.filter((u) => u.caseId === c.id),
                        ) === "未通过",
                    ).length
                  }
                />
                <MetricCard
                  title="封存门槛"
                  value={source.sealed ? "已满足" : "未满足"}
                />
              </div>
              <section className="sd-section">
                <header>
                  <h3>用例级复核清单</h3>
                  <p>逐条核对自动判定、规则版本和证据索引。</p>
                </header>
                <DataTable
                  dataSource={p.cases}
                  pagination={false}
                  columns={[
                    {
                      title: "用例",
                      render: (_, c) => (
                        <>
                          <strong>{c.name}</strong>
                          <small className="cell-sub">
                            {c.code} · {c.rule}
                          </small>
                        </>
                      ),
                    },
                    {
                      title: "自动判定",
                      render: (_, c) => (
                        <StatusTag
                          status={automatic(
                            source.units.filter((u) => u.caseId === c.id),
                          )}
                        />
                      ),
                    },
                    {
                      title: "复核状态",
                      render: (_, c) => (
                        <StatusTag
                          status={
                            run.runtime.reviews[c.id]?.length
                              ? "已复核"
                              : "待复核"
                          }
                        />
                      ),
                    },
                    {
                      title: "最新结论",
                      render: (_, c) => {
                        const r = run.runtime.reviews[c.id]?.at(-1);
                        return r ? "r" + r.revision + " · " + r.verdict : "—";
                      },
                    },
                    {
                      title: "操作",
                      render: (_, c) => (
                        <Button
                          type="link"
                          disabled={!terminal || !can(role, "review.write")}
                          onClick={() => openReview(c.id)}
                        >
                          进入复核
                        </Button>
                      ),
                    },
                  ]}
                />
              </section>
              <Alert
                type="info"
                message="原始指标和自动判定保留原值；复核意见追加新版本，不能补齐未执行或缺失指标。"
              />
            </>
          )}
          {stage === 6 && (
            <>
              <div className="native-metric-grid">
                <MetricCard
                  title="执行范围"
                  value={
                    source.units.filter((u) => u.done).length +
                    " / " +
                    source.units.length
                  }
                />
                <MetricCard
                  title="指标就绪"
                  value={
                    source.units.filter((u) => u.value !== null).length +
                    " / " +
                    source.units.length
                  }
                />
                <MetricCard
                  title="最终复核"
                  value={reviewed + " / " + p.cases.length}
                />
                <MetricCard
                  title="正式报告门槛"
                  value={formalIssues.length ? "尚未满足" : "演示可生成"}
                />
              </div>
              <section className="sd-section">
                <header>
                  <h3>封存清单</h3>
                  <p>快照及证据索引状态；原件下载和真实校验服务尚未接入。</p>
                </header>
                <DataTable
                  rowKey="name"
                  pagination={false}
                  dataSource={[
                    { name: "配置快照", value: p.configId, state: "已固定" },
                    {
                      name: "执行计划",
                      value: p.runId + " · " + p.units.length + " 单元",
                      state: "已固定",
                    },
                    {
                      name: "结果快照",
                      value: source.resultId,
                      state: complete ? "演示结果已保存" : "等待运行结束",
                    },
                    {
                      name: "原始输出及日志原件",
                      value: "—",
                      state: "原件服务未接入",
                    },
                    {
                      name: "文件校验摘要",
                      value: "—",
                      state: "真实摘要未提供",
                    },
                    {
                      name: "复核记录",
                      value: reviewed + " / " + p.cases.length + " 用例已复核",
                      state: reviewed === p.cases.length ? "已复核" : "待复核",
                    },
                  ]}
                  columns={[
                    { title: "材料", dataIndex: "name" },
                    { title: "来源标识", dataIndex: "value" },
                    {
                      title: "当前状态",
                      render: (_, r) => <StatusTag status={r.state} />,
                    },
                  ]}
                />
              </section>
              {formalIssues.length > 0 && (
                <Alert type="warning" message={formalIssues.join("；")} />
              )}
              <div className="sd-final-actions">
                <Button
                  disabled={!can(role, "report.export")}
                  onClick={() => makeReport("diagnostic")}
                >
                  诊断快照
                </Button>
                <Button
                  disabled={!terminal || !can(role, "review.write")}
                  onClick={() =>
                    openReview(
                      p.cases.find((c) => !run.runtime.reviews[c.id]?.length)
                        ?.id || p.cases[0].id,
                    )
                  }
                >
                  结果复核
                </Button>
                <Button
                  type="primary"
                  disabled={
                    !!formalIssues.length || !can(role, "report.export")
                  }
                  loading={busy}
                  onClick={() => makeReport("formal")}
                >
                  生成报告
                </Button>
              </div>
            </>
          )}
        </div>
      </section>
      {stage === 3 && (
        <footer className="native-metrics-footer">
          <span>
            {data.mode === "demo"
              ? "本次配置快照回放 · 无真实推理服务"
              : "本次运行沿用固定配置快照"}
          </span>
          <span>
            输入与规则沿用提交值；未有匹配{data.mode === "demo" ? "演示" : ""}
            指标时显示缺失
          </span>
          <span>返回配置不会改写本运行</span>
        </footer>
      )}
      <ExportDialog
        open={logExport !== null}
        onClose={() => setLogExport(null)}
        title="导出已加载日志"
        scope={p.runId + " · " + (logExport?.length || 0) + " 条（当前筛选）"}
        formats={["TXT"]}
        busy={busy}
        onExport={async (values) => {
          if (!logExport) return;
          const name = p.runId + "-运行记录.txt";
          if (
            await execute("export.list", p.runId, p.projectId, {
              ...values,
              scope: "当前已加载日志",
              count: logExport.length,
              fileName: name,
              recordIds: logExport.map((r) => r.id),
            })
          ) {
            downloadText(
              name,
              [
                "运行：" +
                  p.runId +
                  " · " +
                  (data.mode === "demo" ? "演示记录" : "服务记录"),
                ...logExport.map(
                  (r) => r.at + " " + r.level + " " + redact(r.message),
                ),
              ].join("\n"),
            );
            setLogExport(null);
          }
        }}
      />
      <Modal
        title={
          control === "stop"
            ? "终止当前运行"
            : control === "pause"
              ? "暂停当前运行"
              : "继续当前运行"
        }
        open={!!control}
        onCancel={() => setControl(null)}
        okText="确认操作"
        okButtonProps={{ danger: control === "stop" }}
        confirmLoading={busy}
        onOk={async () => {
          const values = await controlForm.validateFields().catch(() => null);
          if (!values) return;
          if (
            await execute("run.control", p.runId, p.projectId, {
              action: control,
              ...values,
            })
          ) {
            setControl(null);
            message.success("运行控制请求已保存");
          }
        }}
      >
        <p>对象：{p.runId}。当前已保存的执行记录和证据不会被删除。</p>
        <Form form={controlForm} layout="vertical">
          <Form.Item
            label={control === "stop" ? "终止原因" : "操作说明"}
            name="reason"
            rules={
              control === "stop"
                ? [
                    {
                      required: true,
                      whitespace: true,
                      message: "请填写终止原因",
                    },
                  ]
                : []
            }
          >
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title="结果复核 · 追加版本"
        open={!!review}
        onCancel={() => setReview(null)}
        onOk={submitReview}
        okText="提交复核"
        confirmLoading={busy}
        width={700}
      >
        <Form form={reviewForm} layout="vertical">
          <Form.Item
            name="caseId"
            label="复核用例"
            rules={[{ required: true }]}
          >
            <Select
              options={p.cases.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
          <Form.Item name="mode" label="复核方式">
            <Radio.Group
              options={[
                { value: "agree", label: "认可自动判定" },
                { value: "override", label: "另附人工结论" },
              ]}
            />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(a, b) => a.mode !== b.mode}>
            {({ getFieldValue }) =>
              getFieldValue("mode") === "override" ? (
                <Form.Item
                  name="verdict"
                  label="人工结论"
                  rules={[{ required: true }]}
                >
                  <Select
                    options={["通过", "未通过", "无法判定", "需补充证据"].map(
                      (value) => ({ value, label: value }),
                    )}
                  />
                </Form.Item>
              ) : null
            }
          </Form.Item>
          <Form.Item
            name="note"
            label="复核理由"
            rules={[
              { required: true, whitespace: true, message: "请填写复核理由" },
            ]}
          >
            <Input.TextArea rows={4} />
          </Form.Item>
          <Alert
            type="info"
            message="复核记录与原始自动结论分别保存，报告将同时显示。"
          />
        </Form>
      </Modal>
      <Drawer
        open={!!unitDetail}
        onClose={() => setUnitDetail(null)}
        title="判定依据与指标原值"
        width={740}
      >
        {unitDetail && (
          <>
            <h3>{unitDetail.label}</h3>
            <JudgmentExplainPanel unit={unitDetail} />
            <BaselineComparison
              baseline={
                matchingBaseline(source.units, unitDetail)?.value ?? null
              }
              value={unitDetail.value}
              scope={
                unitDetail.caseName +
                " · " +
                (unitDetail.modelVersion || p.modelVersion) +
                " · 第 " +
                unitDetail.repeat +
                " 次 · " +
                unitDetail.n +
                " 个样本"
              }
            />
          </>
        )}
      </Drawer>
      <TraceabilityPanel
        open={trace}
        onClose={() => setTrace(false)}
        items={[
          { title: "项目", value: p.projectName },
          { title: "对象版本", value: p.modelVersion },
          { title: "配置与输入快照", value: p.configId + " · " + p.data.id },
          {
            title: "用例与规则版本",
            value: p.cases.map((c) => c.code + " / " + c.rule).join("；"),
          },
          { title: "结果与证据索引", value: source.resultId },
        ]}
      />
    </>
  );
}
