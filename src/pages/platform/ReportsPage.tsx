import { useState } from "react";
import { ReportCreateDialog } from "@/components/platform/ReportCreateDialog";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Input,
  Pagination,
  Select,
  Space,
  Tabs,
  Tag,
} from "antd";
import { Plus, ArrowClockwise } from "@phosphor-icons/react";
import { usePlatform } from "@/features/platform/usePlatform";
import { can } from "@/features/platform/rules";
import { formatTime, userTimezone } from "@/features/platform/time";
import type { Platform, Report } from "@/features/platform/types";
import {
  reportPreviewScope,
  reportEvidenceIndex,
  reportCaseReference,
  reportExecutionSummary,
} from "@/features/platform/reportPreview";
import { PageState, EmptyState } from "@/components/platform/feedback";
import {
  DataTable,
  StatusTag,
  VersionBadge,
} from "@/components/platform/primitives";
import {
  ExportDialog,
  EvidenceViewer,
  PdfPreview,
  downloadText,
  downloadCSV,
} from "@/components/platform/exports";
import { ProjectScope } from "./NativeLayout";
import {
  reportList,
  reportTabs,
  reportStateLabel,
  reportReviewSummary,
} from "@/features/platform/reportList";
export function ReportsPage() {
  const query = usePlatform(),
    [params] = useSearchParams(),
    report = query.data?.reports.find((r) => r.id === params.get("report")),
    project = params.get("project") || "";
  return (
    <main
      id="main"
      className={
        "workspace native-reports-workspace" +
        (!params.get("report")
          ? " native-reports-list-workspace"
          : " native-reports-preview-workspace")
      }
      tabIndex={-1}
    >
      <PageState
        loading={
          query.isLoading ||
          (!!params.get("report") && !report && query.isFetching)
        }
        error={query.error}
        retry={query.refetch}
      >
        {project && <ProjectScope project={project} active="reports" />}
        {query.data &&
          (params.get("report") ? (
            report ? (
              <ReportPreview report={report} />
            ) : (
              <EmptyState
                description="报告不存在或当前范围不可访问"
                action={<Link to="/reports">返回报告中心</Link>}
              />
            )
          ) : (
            <ReportList
              key={project || "all"}
              data={query.data}
              project={project}
            />
          ))}
      </PageState>
    </main>
  );
}
function ReportList({ data, project }: { data: Platform; project: string }) {
  const navigate = useNavigate(),
    { refetch, execute, role, busy } = usePlatform(),
    [search, setSearch] = useState(""),
    [filterProject, setFilterProject] = useState(project || "all"),
    [task, setTask] = useState("all"),
    [kind, setKind] = useState("all"),
    [tab, setTab] = useState("all"),
    [page, setPage] = useState(1),
    [advanced, setAdvanced] = useState(false),
    [create, setCreate] = useState(false),
    [history, setHistory] = useState<Report | null>(null),
    [exportOpen, setExportOpen] = useState(false);
  const { rows, counts } = reportList(data.reports, {
      project: project || filterProject,
      task,
      kind,
      tab,
      search,
    }),
    pageCount = Math.max(1, Math.ceil(rows.length / 6)),
    currentPage = Math.min(page, pageCount);
  return (
    <>
      <h1 className="sr-only">{project ? "项目报告" : "结果与报告"}</h1>
      <div className="native-report-filters">
        <span>所属项目</span>
        <Select
          aria-label="报告所属项目"
          className="native-report-project-filter"
          disabled={!!project}
          value={filterProject}
          onChange={(value) => {
            setFilterProject(value);
            setTask("all");
            setPage(1);
          }}
          options={[
            { value: "all", label: "全部项目" },
            ...data.projects.map((p) => ({ value: p.id, label: p.name })),
          ]}
        />
        <span>测试配置</span>
        <Select
          aria-label="报告测试配置"
          className="native-report-task-filter"
          value={task}
          onChange={(value) => {
            setTask(value);
            setPage(1);
          }}
          options={[
            { value: "all", label: "全部测试配置" },
            ...data.tasks
              .filter(
                (t) =>
                  filterProject === "all" || t.draft.project === filterProject,
              )
              .map((t) => ({ value: t.id, label: t.draft.name })),
          ]}
        />
        <span className="native-grow" />
        <Button
          type="primary"
          icon={<Plus size={14} weight="bold" aria-hidden />}
          className="native-report-generate"
          disabled={!can(role, "report.export")}
          onClick={() => setCreate(true)}
        >
          生成报告
        </Button>
      </div>
      <section className="panel native-report-list-panel">
        <Tabs
          className="native-section-tabs reports-tabs"
          activeKey={tab}
          onChange={(value) => {
            setTab(value);
            setPage(1);
          }}
          items={reportTabs.map(([key, label]) => ({
            key,
            label: (
              <>
                {label}
                <span className="native-report-tab-count">{counts[key]}</span>
              </>
            ),
          }))}
        />
        <div className="native-filter-bar native-report-searchbar">
          <Input
            aria-label="搜索报告"
            placeholder="搜索报告名称、测试配置或运行编号"
            className="native-search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            allowClear
          />
          <Select
            aria-label="报告类型"
            value={kind}
            onChange={(value) => {
              setKind(value);
              setPage(1);
            }}
            options={[
              { value: "all", label: "全部类型" },
              { value: "formal", label: "完整正式报告" },
              { value: "diagnostic", label: "诊断材料" },
            ]}
          />
          <Button
            aria-expanded={advanced}
            onClick={() => setAdvanced(!advanced)}
          >
            更多筛选 ⌄
          </Button>
          <Button
            type="link"
            onClick={() => {
              setSearch("");
              setKind("all");
              setTab("all");
              setTask("all");
              setPage(1);
            }}
          >
            重置
          </Button>
          <Button icon={<ArrowClockwise size={14} />} onClick={() => refetch()}>
            刷新
          </Button>
          <span className="native-grow" />
          <small role="status">{rows.length} 份匹配报告 · 版本分别留存</small>
        </div>
        {advanced && (
          <Alert
            type="info"
            message="报告绑定固定的项目、配置、运行及模板版本；查看新结果时需创建新报告版本。"
          />
        )}
        <DataTable
          className="native-report-table"
          dataSource={rows.slice((currentPage - 1) * 6, currentPage * 6)}
          pagination={false}
          tableLayout="fixed"
          scroll={{ x: 1090 }}
          tools={advanced}
          columns={[
            {
              key: "title",
              title: "报告 / 模板",
              width: "26%",
              render: (_, r) => (
                <>
                  <Button
                    type="link"
                    className="native-report-title"
                    onClick={() =>
                      navigate(
                        "/reports?report=" +
                          r.id +
                          (project ? "&project=" + project : ""),
                      )
                    }
                  >
                    {r.title}
                  </Button>
                  <small className="cell-sub">
                    <StatusTag
                      status={r.kind === "formal" ? "完整正式" : "诊断材料"}
                    />{" "}
                    · {r.template.name} / {r.template.version}
                  </small>
                  <small className="cell-sub">
                    {r.id}
                    {r.seedDemo ? " · 初始演示" : ""}
                  </small>
                </>
              ),
            },
            {
              key: "source",
              title: "来源项目与运行",
              width: "17.2%",
              render: (_, r) => (
                <>
                  {r.source.config.projectName}
                  <small className="cell-sub">{r.source.config.taskName}</small>
                  <small className="cell-sub mono">
                    {r.source.config.runId}
                  </small>
                </>
              ),
            },
            {
              key: "range",
              title: "范围与复核",
              width: "18%",
              render: (_, r) => (
                <>
                  {r.kind === "formal"
                    ? "全运行"
                    : r.source.config.cases.filter((c) =>
                        r.range.includes(c.id),
                      ).length + " 个用例 · 诊断范围"}
                  <small className="cell-sub">{reportReviewSummary(r)}</small>
                </>
              ),
            },
            {
              key: "version",
              title: "版本",
              width: "9.5%",
              render: (_, r) => (
                <>
                  v{r.version}
                  <small className="cell-sub">{r.formats.join(" / ")}</small>
                </>
              ),
            },
            {
              key: "state",
              title: "生成状态",
              width: "9.5%",
              render: (_, r) => (
                <>
                  <StatusTag status={reportStateLabel(r)} />
                  <small className="cell-sub">
                    {r.attempts.length} 次生成尝试
                  </small>
                </>
              ),
            },
            {
              key: "time",
              title: "生成时间",
              width: "9.5%",
              render: (_, r) => (
                <>
                  {formatTime(r.createdAt)}
                  <small className="cell-sub">{r.author}</small>
                </>
              ),
            },
            {
              key: "actions",
              title: "操作",
              width: "10.3%",
              render: (_, r) => (
                <Space className="native-report-row-actions" size={8}>
                  <Button
                    type="link"
                    onClick={() =>
                      navigate(
                        "/reports?report=" +
                          r.id +
                          (project ? "&project=" + project : ""),
                      )
                    }
                  >
                    {r.state === "READY" ? "预览" : "查看状态"}
                  </Button>
                  <Button type="link" onClick={() => setHistory(r)}>
                    记录
                  </Button>
                </Space>
              ),
            },
          ]}
        />
        <div className="native-table-footer native-report-pagination">
          <Button
            type="link"
            disabled={!can(role, "report.export")}
            onClick={() => setExportOpen(true)}
          >
            导出当前筛选清单 ↗
          </Button>
          <Pagination
            simple={{ readOnly: true }}
            current={currentPage}
            pageSize={6}
            total={rows.length}
            onChange={setPage}
            showSizeChanger={false}
            locale={{ prev_page: "上一页", next_page: "下一页" }}
          />
        </div>
      </section>
      <p className="list-footnote native-reports-foot">
        {data.mode === "demo" ? "本机演示报告 · " : ""}
        报告版本固定生成时的运行、结果、复核和模板。技术未通过仍可如实形成完整正式报告。
      </p>
      {create && (
        <ReportCreateDialog
          onClose={() => setCreate(false)}
          data={data}
          project={project}
        />
      )}
      <Drawer
        title="报告生成记录"
        open={!!history}
        onClose={() => setHistory(null)}
        width={700}
      >
        {history && (
          <>
            <Descriptions
              column={1}
              items={[
                { key: "report", label: "报告", children: history.id },
                {
                  key: "previous",
                  label: "上一版本",
                  children: history.previousId || "初始版本",
                },
                {
                  key: "snapshot",
                  label: "来源快照",
                  children: history.source.config.configId,
                },
              ]}
            />
            <DataTable
              dataSource={history.attempts}
              columns={[
                { title: "生成请求", dataIndex: "id" },
                { title: "状态", dataIndex: "state" },
                { title: "说明", dataIndex: "message" },
              ]}
            />
          </>
        )}
      </Drawer>
      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="导出报告清单"
        scope={rows.length + " 份报告"}
        formats={["CSV"]}
        busy={busy}
        onExport={async (values) => {
          if (
            await execute("export.list", "", project, {
              ...values,
              count: rows.length,
              scope: "报告清单",
            })
          ) {
            downloadCSV("报告清单.csv", [
              ["报告标识", "名称", "版本", "运行", "生成状态"],
              ...rows.map((r) => [
                r.id,
                r.title,
                r.version,
                r.source.config.runId,
                r.state,
              ]),
            ]);
            setExportOpen(false);
          }
        }}
      />
    </>
  );
}
export function ReportDocument({
  report,
  withLinks = true,
}: {
  report: Report;
  withLinks?: boolean;
}) {
  const s = report.source,
    p = s.config,
    scope = reportPreviewScope(report),
    execution = reportExecutionSummary(report);
  return (
    <article className="native-report-paper" id="report-paper">
      <header>
        <p className="native-report-kicker">
          REGGAUGE AI /{" "}
          {report.kind === "formal"
            ? "TECHNICAL REPORT"
            : "DIAGNOSTIC MATERIAL"}{" "}
          / {p.demo ? "DEMO" : "SNAPSHOT"}
        </p>
        <h1>{report.template.name}</h1>
        <p>{report.title}</p>
        <Space className="native-report-cover-status" size={8} wrap>
          <StatusTag
            status={
              (report.kind === "formal" ? "完整正式报告" : "诊断材料") +
              (p.demo ? "（演示）" : "")
            }
          />
          <StatusTag status={"范围内判定：" + scope.decision} />
        </Space>
        <p className="native-report-meta">
          {p.projectName} · v{report.version}
          <br />
          {report.id} ·{" "}
          <time
            dateTime={report.createdAt}
            title={
              formatTime(report.createdAt, "YYYY/MM/DD HH:mm") +
              "（" +
              userTimezone +
              "）"
            }
          >
            {formatTime(report.createdAt, "MM/DD HH:mm")}
          </time>
          （{userTimezone}）
        </p>
      </header>
      <section id="report-scope">
        <h2>
          <span>01</span>对象与范围
        </h2>
        <dl className="native-report-facts">
          <div>
            <dt>测试对象</dt>
            <dd>
              {p.modelName} / {p.modelLabel}
            </dd>
          </div>
          <div>
            <dt>所属项目</dt>
            <dd>{p.projectName}</dd>
          </div>
          <div>
            <dt>报告范围</dt>
            <dd>{scope.description}</dd>
          </div>
          <div>
            <dt>来源运行</dt>
            <dd>{p.runId}</dd>
          </div>
        </dl>
        <p>
          {report.kind === "formal"
            ? "报告覆盖全部必要用例，记录实际技术判定及人工复核。"
            : "本材料用于排查所选范围；未完成、未复核或指标缺失的内容明确保留，不作为完整测试结论。"}
        </p>
      </section>
      <section id="report-rules">
        <h2>
          <span>02</span>依据与规则
        </h2>
        <table className="native-report-body-table">
          <thead>
            <tr>
              <th>用例 / 规则版本</th>
              <th>绝对门槛</th>
              <th>退化门槛</th>
            </tr>
          </thead>
          <tbody>
            {scope.cases.map((c) => {
              const reference = reportCaseReference(c, p.demo);
              return (
                <tr key={c.id}>
                  <td>
                    {c.name}
                    <small>
                      用例 {reference.version || "版本未记录"} · {c.rule}
                    </small>
                    {withLinks && reference.href && (
                      <Link
                        className="native-report-version-link"
                        to={reference.href}
                      >
                        查阅此版本 ↗
                      </Link>
                    )}
                  </td>
                  <td>mAP ≥ {c.m.toFixed(2)}</td>
                  <td>{c.decay === null ? "不适用" : "≤ " + c.decay + "%"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          规则来自该运行已冻结的配置。法规原文、适用性及条款映射未在
          {p.demo ? "本演示" : "本报告"}中确认，不以用例规则代替法规结论。
        </p>
        {report.template.id === "TEMPLATE-DEMO-PREP" && (
          <p>
            <strong>认证准备补充：</strong>
            本模板组织技术材料和待补证据，不代表认证机构结论，不提供批准或签章。
          </p>
        )}
        {report.template.id === "TEMPLATE-DEMO-INTERNAL" && (
          <p>
            <strong>内部评估补充：</strong>
            评估用途、发布范围及风险接受意见需由责任人另行确认；当前只保留测试事实。
          </p>
        )}
      </section>
      <section id="report-input">
        <h2>
          <span>03</span>环境与输入
        </h2>
        <dl className="native-report-facts">
          <div>
            <dt>适配配置版本</dt>
            <dd>{p.adapter}</dd>
          </div>
          <div>
            <dt>运行环境</dt>
            <dd>{p.environment}</dd>
          </div>
          <div>
            <dt>输入与标注</dt>
            <dd>
              {p.data.name} / {p.data.version} · {p.data.annotation}
            </dd>
          </div>
          <div>
            <dt>样本与随机种子</dt>
            <dd>
              {p.data.selected} 张原始样本 · seed {p.seed}
            </dd>
          </div>
        </dl>
        <p>
          输入范围 {p.data.start}～{p.data.end}，排除 {p.data.excluded}{" "}
          张；重复次数 {p.repeat}
          。同一批输入在不同用例或单元中复用，样本执行次数不等于唯一图像数量。
        </p>
      </section>
      <section id="report-execution">
        <h2>
          <span>04</span>执行情况
        </h2>
        <dl className="native-report-facts">
          <div>
            <dt>运行状态</dt>
            <dd>{execution.state}</dd>
          </div>
          <div>
            <dt>范围内完成单元</dt>
            <dd>
              {execution.completed} / {execution.total}
            </dd>
          </div>
          <div>
            <dt>复核用例</dt>
            <dd>
              {execution.reviewed} / {execution.caseCount}
            </dd>
          </div>
          <div>
            <dt>结果与证据</dt>
            <dd>{execution.evidence}</dd>
          </div>
        </dl>
        <p>
          {s.complete
            ? "执行完成表示流程结束，技术结果仍需按门槛判断。"
            : "当前运行存在未完成范围；仅展示已完成单元的指标。"}
        </p>
      </section>
      <section id="report-metrics">
        <h2>
          <span>05</span>指标与鲁棒性
        </h2>
        <div className="native-report-table-scroll">
          <table className="native-report-body-table native-report-metrics-table">
            <thead>
              <tr>
                <th>用例 / 执行单元</th>
                <th>处理样本</th>
                <th>mAP@0.50</th>
                <th>相对退化</th>
                <th>自动判定</th>
              </tr>
            </thead>
            <tbody>
              {scope.units.map((u) => (
                <tr key={u.id}>
                  <td>
                    {u.label}
                    <small>
                      {u.caseName} · {u.parameterText}
                    </small>
                  </td>
                  <td>
                    {u.processed} / {u.n}
                  </td>
                  <td>{u.value === null ? "—" : u.value.toFixed(2)}</td>
                  <td>
                    {u.method === "baseline"
                      ? "不适用"
                      : u.actualDecay === null
                        ? "不可计算"
                        : u.actualDecay.toFixed(1) + "%"}
                  </td>
                  <td>
                    <StatusTag status={u.verdict} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          指标绑定具体用例、方法、强度和输入范围。未将各单元 mAP
          简单平均；缺失指标显示“—”。
        </p>
      </section>
      <section id="report-review">
        <h2>
          <span>06</span>问题与复核
        </h2>
        {scope.cases.map((c) => {
          const review = s.reviews[c.id]?.at(-1);
          return (
            <div className="native-report-review" key={c.id}>
              <div className="native-report-review-heading">
                <strong>{c.name}</strong>
                {review ? (
                  <Tag bordered={false} className="status-label green">
                    复核 r{review.revision}
                  </Tag>
                ) : (
                  <StatusTag status="待复核" />
                )}
              </div>
              {review ? (
                <p>
                  人工结论：{review.verdict} · {review.author}
                  {review.self ? " · 自复核留痕" : ""}
                  <br />
                  依据：{review.note || "认可自动判定"}
                </p>
              ) : (
                <p>尚无最终复核意见，不能以工程师说明替代最终复核。</p>
              )}
            </div>
          );
        })}
        <p>
          未通过单元：{execution.failedUnits || "当前范围未记录未通过单元"}
          。失败发现未被自动视为已关闭问题，整改闭环尚未接入。
        </p>
      </section>
      <section id="report-conclusion">
        <h2>
          <span>07</span>结论及限制
        </h2>
        <div
          className={
            "native-report-conclusion " +
            (scope.decision === "通过"
              ? "passed"
              : scope.decision === "未通过"
                ? "failed"
                : "pending")
          }
        >
          <strong>范围内自动判定：{scope.decision}</strong>
          <p>人工结论：{execution.manualConclusion || "待复核"}。</p>
        </div>
        <p>
          {report.kind === "formal"
            ? "本报告满足" +
              (p.demo ? "本机演示的" : "所记录的") +
              "完整性与复核条件；报告可出具不代表模型技术指标通过。"
            : "本材料限于诊断所选范围，不能将局部结果视为全运行结论。"}
        </p>
        <p>
          {p.demo
            ? "结果基于演示数据及固定回放，不是真实模型测试证据。未连接实际推理、报告生成或认证服务。"
            : "结果基于本报告固定的运行快照。平台技术测试不构成法定认证，缺失证据或未执行能力不能视为通过。"}
        </p>
      </section>
      <section id="report-evidence">
        <h2>
          <span>08</span>证据索引
        </h2>
        <table className="native-report-body-table">
          <thead>
            <tr>
              <th>证据类型</th>
              <th>引用 / 状态</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>配置快照</td>
              <td>
                {p.configId} · {p.demo ? "本机快照" : "固定快照"}
              </td>
            </tr>
            <tr>
              <td>结果快照</td>
              <td>
                {s.resultId} · {p.demo ? "演示标识" : "固定标识"}
              </td>
            </tr>
            <tr>
              <td>复核记录</td>
              <td>{reportReviewSummary(report) || "未提供"}</td>
            </tr>
            <tr>
              <td>原始输出 / 日志</td>
              <td>原件服务未接入，校验摘要未提供</td>
            </tr>
          </tbody>
        </table>
        <p>
          证据索引下载与原件下载分别控制权限，不将下载报告的权限自动扩展为原始证据权限。
        </p>
      </section>
      <div className="native-report-end">
        规衡 AI · {p.demo ? "本机演示预览" : "固定报告预览"} · 报告 v
        {report.version} · {report.id}
      </div>
    </article>
  );
}
function ReportPreview({ report }: { report: Report }) {
  const { data, role, execute, busy } = usePlatform(),
    [params] = useSearchParams(),
    [exportOpen, setExportOpen] = useState(false),
    [evidence, setEvidence] = useState(false),
    [history, setHistory] = useState(false),
    [pdf, setPdf] = useState(false),
    [newVersion, setNewVersion] = useState(false),
    project = params.get("project") || "",
    p = report.source.config;
  return (
    <>
      <div className="native-preview-toolbar">
        <Link to={"/reports" + (project ? "?project=" + project : "")}>
          ← 返回报告列表
        </Link>
        <span className="native-grow" />
        <Button onClick={() => setEvidence(true)}>证据索引</Button>
        {report.pdfUrl && (
          <Button onClick={() => setPdf(true)}>预览 PDF</Button>
        )}
        <Button onClick={() => setHistory(true)}>生成记录</Button>
        <Button
          disabled={!can(role, "report.export")}
          onClick={() => setNewVersion(true)}
        >
          生成新版
        </Button>
        <Button
          type="primary"
          disabled={!can(role, "report.export")}
          onClick={() => setExportOpen(true)}
        >
          下载报告
        </Button>
      </div>
      <div className="native-report-layout">
        <nav aria-label="报告章节" className="native-report-toc">
          <h3>章节目录</h3>
          {[
            ["scope", "对象与范围"],
            ["rules", "依据与规则"],
            ["input", "环境与输入"],
            ["execution", "执行情况"],
            ["metrics", "指标与鲁棒性"],
            ["review", "问题与复核"],
            ["conclusion", "结论及限制"],
            ["evidence", "证据索引"],
          ].map(([id, label], i) => (
            <a key={id} href={"#report-" + id}>
              {String(i + 1).padStart(2, "0")} {label}
            </a>
          ))}
        </nav>
        <ReportDocument report={report} />
        <aside className="native-report-source panel">
          <h3>来源与固定版本</h3>
          <dl className="native-report-source-details">
            {[
              ["项目", p.projectName],
              ["测试配置", p.taskName],
              ["运行", p.runId],
              ["结果快照", report.source.resultId],
              ["配置快照", p.configId],
              ["模型", p.modelName + " / " + p.modelLabel],
              ["适配配置版本", p.adapter],
              ["复核", reportReviewSummary(report) || "未提供"],
              ["模板", report.template.id + " / " + report.template.version],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <Link to={"/execution?run=" + p.runId}>查看来源运行 ↗</Link>
          <Button block onClick={() => setEvidence(true)}>
            查看证据索引
          </Button>
          <p>
            报告保留生成时的内容。重新生成文件沿用本版本；更新复核后需另建报告版本。
          </p>
        </aside>
      </div>
      <Drawer
        title="固定版本 PDF"
        open={pdf}
        onClose={() => setPdf(false)}
        width={1000}
        destroyOnHidden
      >
        {report.pdfUrl && <PdfPreview url={report.pdfUrl} />}
      </Drawer>
      <EvidenceViewer
        report={report}
        open={evidence}
        onClose={() => setEvidence(false)}
        downloadDisabled={
          !can(role, "report.export") || report.state !== "READY"
        }
        busy={busy}
        onDownload={async () => {
          if (!can(role, "report.export") || busy) return;
          const result = await execute(
            "report.export",
            report.id,
            p.projectId,
            {
              purpose: "下载报告证据索引",
              format: "JSON",
              redacted: true,
              scope: report.range,
            },
          );
          if (!result) return;
          downloadText(
            report.id + "-v" + report.version + "-证据索引.json",
            JSON.stringify(reportEvidenceIndex(report), null, 2),
            "application/json;charset=utf-8",
          );
        }}
      />
      <Drawer
        open={history}
        onClose={() => setHistory(false)}
        title="报告生成版本"
      >
        <VersionBadge version={"v" + report.version} />
        <p>前版：{report.previousId || "初始版本"}</p>
        <DataTable
          dataSource={report.attempts}
          columns={[
            { title: "请求", dataIndex: "id" },
            { title: "状态", dataIndex: "state" },
            { title: "说明", dataIndex: "message" },
          ]}
        />
      </Drawer>
      {data && newVersion && (
        <ReportCreateDialog
          key={report.id}
          data={data}
          project={p.projectId}
          previous={report}
          onClose={() => setNewVersion(false)}
        />
      )}
      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="下载固定报告版本"
        scope={report.id + " · v" + report.version}
        formats={["HTML", "打印 / 另存 PDF"]}
        busy={busy}
        onExport={async (values) => {
          if (!(await execute("report.export", report.id, p.projectId, values)))
            return;
          setExportOpen(false);
          if (values.format === "打印 / 另存 PDF") {
            window.print();
            return;
          }
          const { renderToStaticMarkup } = await import("react-dom/server");
          const html = renderToStaticMarkup(
            <ReportDocument report={report} withLinks={false} />,
          );
          downloadText(
            report.id + "-v" + report.version + "-演示报告.html",
            '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>规衡 AI 技术测试报告</title><style>body{font:14px/1.8 sans-serif;color:#263242;max-width:1000px;margin:40px auto;padding:24px}table{width:100%;border-collapse:collapse}th,td{padding:10px;border:1px solid #dfe4eb;text-align:left}small{display:block;color:#657080}section{margin-top:32px}dt{color:#657080}dd{margin:0}h1{font-size:28px}h2{font-size:20px}.native-report-facts{background:#f0f0f3;padding:20px}.native-report-meta{color:#657080}.ant-tag{display:inline-flex;align-items:center;gap:5px;padding:4px 8px;border-radius:6px;margin-right:8px;font-size:12px}.ant-tag svg{display:none}.ant-tag:before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor}.ant-tag.amber{color:#975200;background:#fff1d5}.ant-tag.red{color:#b52636;background:#ffedef}.ant-tag.green{color:#126e4b;background:#e0f5eb}.ant-tag.teal{color:#08627c;background:#def6fa}.ant-tag.neutral{color:#5d6572;background:#eeeef2}.ant-tag.purple{color:#7042be;background:#f1eaff}.native-report-review{border:1px solid #e0e1e4;border-radius:9px;padding:14px;margin:12px 0}.native-report-review-heading{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.native-report-conclusion{padding:12px 16px;border-left:3px solid #db7378;margin:16px 0;background:#fff2f1}.native-report-conclusion>strong{color:#b23a42}.native-report-conclusion.passed{background:#ecfaf3;border-color:#5db48b}.native-report-conclusion.passed>strong{color:#126e4b}.native-report-conclusion.pending{background:#fff8e8;border-color:#c18c35}.native-report-conclusion.pending>strong{color:#975200}.native-report-end{margin-top:28px;padding-top:18px;border-top:1px solid #e0e1e4;color:#636c78}.native-report-cover-status{display:flex;flex-wrap:wrap;gap:8px}.native-report-kicker{letter-spacing:1.7px;color:#56759c}h1{margin:22px 0 12px}.native-report-paper>header{border-bottom:2px solid #0668ff;padding-bottom:24px}.native-report-facts{display:grid;grid-template-columns:1fr 1fr;gap:16px;border-radius:9px}.native-report-facts dt{margin-bottom:5px}</style><body>' +
              html +
              "</body></html>",
            "text/html;charset=utf-8",
          );
        }}
      />
    </>
  );
}
