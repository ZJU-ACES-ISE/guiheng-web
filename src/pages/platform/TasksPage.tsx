import { useMemo, useState } from "react";
import { useAppDispatch, useAppSelector } from "@/app/hooks";
import { saveFilter } from "@/features/platform/uiSlice";

import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Alert, App, Button, Dropdown, Input, Modal, Select, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Plus, ArrowClockwise } from "@phosphor-icons/react";
import { usePlatform } from "@/features/platform/usePlatform";
import { can, runState } from "@/features/platform/rules";
import { formatTime } from "@/features/platform/time";
import type { Task } from "@/features/platform/types";
import { PageState, EmptyState } from "@/components/platform/feedback";
import { DataTable, StatusTag } from "@/components/platform/primitives";
import { ProjectScope } from "./NativeLayout";
import { WorkspaceProjectCreateDialog } from "@/components/platform/WorkspaceProjectCreateDialog";
import { WorkspaceProjectManagerDialog } from "@/components/platform/WorkspaceProjectManagerDialog";
import { ProjectCasesPanel } from "./ProjectCasesPanel";
const typeLabels: Record<string, string> = {
  combined: "准确性 + 鲁棒性",
  accuracy: "准确性",
  robustness: "鲁棒性",
};
const bucketOf = (task: Task, bucket: string) => {
  const run = task.runs[0];
  return (
    bucket === "all" ||
    (bucket === "draft" && !run) ||
    (bucket === "active" &&
      ["RUNNING", "PAUSED", "QUEUED"].includes(runState(run))) ||
    (bucket === "review" &&
      run?.runtime.run === "SUCCEEDED" &&
      run.runtime.reviewed < run.runtime.caseCount) ||
    (bucket === "done" &&
      ["SUCCEEDED", "TERMINATED", "FAILED"].includes(runState(run)))
  );
};
export function TasksPage() {
  const { data, isLoading, error, refetch, execute, role, busy } =
      usePlatform(),
    location = useLocation(),
    navigate = useNavigate(),
    [params, setParams] = useSearchParams(),
    { message } = App.useApp();
  const hall = location.pathname === "/workspace",
    project = params.get("project") || data?.projects[0]?.id || "",
    casesView = params.get("view") === "cases";
  const dispatch = useAppDispatch(),
    savedView = useAppSelector(
      (s) => s.platformUI.filterViews[location.pathname + ":" + project],
    );
  const [bucket, setBucket] = useState(
      params.get("bucket") || savedView?.bucket || "all",
    ),
    [search, setSearch] = useState(savedView?.search || ""),
    [type, setType] = useState(savedView?.type || "all"),
    [owner, setOwner] = useState(savedView?.owner || "all"),
    [sort, setSort] = useState(savedView?.sort || "updated"),
    [advanced, setAdvanced] = useState(false),
    [status, setStatus] = useState(savedView?.status || "all"),
    [newProject, setNewProject] = useState(false),
    [manageProjects, setManageProjects] = useState(false),
    [history, setHistory] = useState<Task | null>(null);
  const tasks = useMemo(
    () => data?.tasks.filter((t) => hall || t.draft.project === project) || [],
    [data, hall, project],
  );
  const rows = tasks
    .filter(
      (t) =>
        bucketOf(t, bucket) &&
        [t.draft.name, t.id, ...t.runs.map((r) => r.snapshot.runId)]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (type === "all" || t.draft.type === type) &&
        (owner === "all" || t.draft.owner === owner) &&
        (status === "all" || runState(t.runs[0]) === status),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.draft.name.localeCompare(b.draft.name, "zh-CN")
        : sort === "runtime"
          ? (b.runs[0]?.snapshot.createdAt || "").localeCompare(
              a.runs[0]?.snapshot.createdAt || "",
            )
          : b.updatedAt.localeCompare(a.updatedAt),
    );
  const buckets = [
    ["all", "全部任务", "全部项目的任务"],
    ["draft", "待配置", "继续完善配置"],
    ["active", "运行中", "含排队与暂停"],
    ["review", "待复核", "执行已结束"],
    ["done", "已结束", "历史快照"],
  ];
  const count = (key: string) => tasks.filter((t) => bucketOf(t, key)).length;
  const configure = (task: Task) =>
    navigate(
      "/configuration?task=" + task.id + "&project=" + task.draft.project,
    );
  const open = (task: Task) =>
    task.runs[0]
      ? navigate(
          "/execution?run=" +
            task.runs[0].snapshot.runId +
            "&from=tasks&view=stages",
        )
      : configure(task);
  async function copy(task: Task) {
    const result = await execute("task.copy", task.id, task.draft.project);
    if (result) {
      message.success("已创建独立配置副本");
      navigate(
        "/configuration?task=" + result.id + "&project=" + task.draft.project,
      );
    }
  }
  const columns: ColumnsType<Task> = [
    {
      key: "name",
      title: "测试配置名称",
      width: "21.6%",
      render: (_, t) => (
        <>
          <Button
            type="text"
            className="task-name"
            onClick={() => configure(t)}
          >
            {t.draft.name || "未命名测试配置"}
          </Button>
          <div className="task-meta">
            <span className="mono">{t.id}</span>
            {t.runs.length > 1 && <span>{t.runs.length} 次运行</span>}
          </div>
        </>
      ),
    },
    {
      key: "model",
      title: "模型版本",
      width: "9%",
      render: (_, t) => (
        <>
          <strong>
            {data?.models
              .flatMap((m) => m.versions)
              .find((v) => v.id === t.draft.model)?.label || "未选择"}
          </strong>
          <span className="cell-sub">
            目标检测 · {t.draft.adapter.split("/").at(-1)?.trim() || "未校验"}
          </span>
        </>
      ),
    },
    {
      key: "type",
      title: "类型 / 方式",
      width: "10%",
      render: (_, t) => (
        <>
          {typeLabels[t.draft.type]}
          <span className="cell-sub">容器离线</span>
        </>
      ),
    },
    {
      key: "owner",
      title: "负责人",
      width: "12.2%",
      render: (_, t) => (
        <div className="owner">
          <span className="mini-avatar has-image">
            <img
              src={
                "/prototypes/assets/05-tasks/figma-workbench/" +
                (t.id === "TASK-DEMO-001"
                  ? "owner-a-run.png"
                  : t.id === "TASK-DEMO-002"
                    ? "owner-b-run.png"
                    : t.draft.owner.includes(" A")
                      ? "owner-a.png"
                      : t.draft.owner.includes(" B")
                        ? "owner-b.png"
                        : t.draft.owner.includes(" C")
                          ? "owner-c.png"
                          : "owner-d.png")
              }
              alt=""
            />
          </span>
          <span>{t.draft.owner.replace("测试", "")}</span>
        </div>
      ),
    },
    {
      key: "state",
      title: "执行状态",
      width: "10.1%",
      render: (_, t) => (
        <>
          <StatusTag
            status={
              t.runs[0]?.runtime.run ||
              ["待选用例", "配置中", "规则配置", "待完善配置", "待执行"][
                t.step - 1
              ] ||
              "DRAFT"
            }
          />
          <span className="cell-sub">
            {t.runs.length
              ? t.runs[0].runtime.run === "SUCCEEDED"
                ? "全部单元已完成"
                : "运行快照已固定"
              : "步骤 " + t.step + " / 5"}
          </span>
        </>
      ),
    },
    {
      key: "technical",
      title: "技术判定",
      width: "9%",
      render: (_, t) => (
        <>
          {t.runs[0] ? (
            <StatusTag status={t.runs[0].runtime.technical} />
          ) : (
            <span>—</span>
          )}
          <span className="cell-sub">
            {t.runs.length ? "按用例规则判定" : "继续完善配置"}
          </span>
        </>
      ),
    },
    {
      key: "review",
      title: "复核状态",
      width: "9%",
      render: (_, t) => {
        const r = t.runs[0];
        return (
          <>
            {r?.runtime.run === "SUCCEEDED" ? (
              <StatusTag
                status={
                  r.runtime.reviewed === r.runtime.caseCount
                    ? "已复核"
                    : "待复核"
                }
              />
            ) : (
              <>—</>
            )}
            <span className="cell-sub">
              {r?.runtime.run === "SUCCEEDED"
                ? r.runtime.reviewed + " / " + r.runtime.caseCount + " 用例"
                : "结果未就绪"}
            </span>
          </>
        );
      },
    },
    {
      key: "runtime",
      title: "最近运行",
      width: "10%",
      render: (_, t) => (
        <>
          {formatTime(t.runs[0]?.snapshot.createdAt)}
          <span className="cell-sub">
            {t.runs[0]?.snapshot.runId.replace("DEMO-", "") || "未运行"}
          </span>
        </>
      ),
    },
    {
      key: "actions",
      title: "操作",
      width: 110,
      render: (_, t) => (
        <div className="row-actions">
          <Button type="link" onClick={() => open(t)}>
            {t.runs[0]
              ? bucketOf(t, "review")
                ? "进入复核 ↗"
                : "查看用例 ↗"
              : "继续配置 ↗"}
          </Button>
          <Dropdown
            menu={{
              items: [
                { key: "config", label: "查看配置" },
                { key: "history", label: "运行历史" },
                {
                  key: "copy",
                  label: "复制为新配置",
                  disabled: !can(role, "task.write"),
                },
              ],
              onClick: ({ key }) =>
                key === "config"
                  ? configure(t)
                  : key === "history"
                    ? setHistory(t)
                    : void copy(t),
            }}
          >
            <Button type="text" className="more-action">
              更多 ···
            </Button>
          </Dropdown>
        </div>
      ),
    },
  ];
  return (
    <main
      id="main"
      className={
        "workspace tasks-workspace" +
        (casesView ? " native-project-cases-workspace" : "")
      }
      tabIndex={-1}
    >
      <PageState loading={isLoading} error={error} retry={refetch}>
        {!hall && (
          <ProjectScope project={project} active="tasks" task={tasks[0]?.id} />
        )}
        <h1 className="sr-only">
          {hall ? "工作台" : casesView ? "项目用例" : "项目测试配置"}
        </h1>
        {role === "viewer" && (
          <Alert
            className="native-permission-note"
            type="info"
            showIcon
            message="当前只读：可以查看配置、运行与复核记录。"
          />
        )}
        {!casesView && (
          <section className="task-summary" aria-label="测试配置摘要">
            {buckets.slice(0, 4).map(([key, label, description]) => (
              <Button
                key={key}
                className="summary-item"
                data-bucket={key}
                aria-pressed={bucket === key}
                onClick={() => setBucket(key)}
              >
                <span>
                  {label}
                  <small>{description}</small>
                </span>
                <strong>{count(key)}</strong>
              </Button>
            ))}
          </section>
        )}
        {casesView ? (
          data && (
            <ProjectCasesPanel
              data={data}
              tasks={tasks}
              projectId={project}
              role={role}
            />
          )
        ) : (
          <section className="panel task-panel">
            <div className="task-panel-top">
              <Button onClick={() => setManageProjects(true)}>项目管理</Button>
              <Button
                type="primary"
                id="newTask"
                icon={<Plus size={14} />}
                disabled={!can(role, "task.write")}
                onClick={() =>
                  hall
                    ? setNewProject(true)
                    : navigate("/configuration?project=" + project)
                }
              >
                新建测试配置
              </Button>
              <Button
                icon={<ArrowClockwise size={14} />}
                onClick={() => refetch()}
              >
                刷新
              </Button>
            </div>
            <Tabs
              className="native-task-tabs task-tabs"
              activeKey={bucket}
              onChange={(key) => {
                setBucket(key);
              }}
              items={buckets.map(([key, label]) => ({
                key,
                label: (
                  <>
                    {label} <em>{count(key)}</em>
                  </>
                ),
              }))}
            />
            <div className="task-filter-bar">
              <Input
                allowClear
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索测试配置名称 / 任务、运行编号"
                aria-label="搜索测试配置"
                className="native-search"
              />
              <Select
                aria-label="测试类型"
                value={type}
                onChange={setType}
                options={[
                  { value: "all", label: "全部测试类型" },
                  ...Object.entries(typeLabels).map(([value, label]) => ({
                    value,
                    label,
                  })),
                ]}
              />
              <Select
                aria-label="负责人"
                value={owner}
                onChange={setOwner}
                options={[
                  { value: "all", label: "全部负责人" },
                  ...[...new Set(tasks.map((t) => t.draft.owner))].map(
                    (value) => ({ value, label: value }),
                  ),
                ]}
              />
              <Button onClick={() => setAdvanced(!advanced)}>更多筛选 ⌄</Button>
              <Button
                type="link"
                onClick={() => {
                  setSearch("");
                  setType("all");
                  setOwner("all");
                  setStatus("all");
                  setBucket("all");
                }}
              >
                重置
              </Button>
              <Select
                className="sort-field"
                aria-label="排序"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "updated", label: "最近更新优先" },
                  { value: "runtime", label: "最近运行优先" },
                  { value: "name", label: "测试配置名称排序" },
                ]}
              />
            </div>
            {advanced && (
              <div className="advanced-filters">
                <Select
                  aria-label="执行状态"
                  value={status}
                  onChange={setStatus}
                  options={[
                    "all",
                    "DRAFT",
                    "QUEUED",
                    "RUNNING",
                    "PAUSED",
                    "SUCCEEDED",
                    "TERMINATED",
                  ].map((value) => ({
                    value,
                    label:
                      value === "all" ? (
                        "全部执行状态"
                      ) : (
                        <StatusTag status={value} />
                      ),
                  }))}
                />
                <Button
                  onClick={() => {
                    dispatch(
                      saveFilter({
                        key: location.pathname + ":" + project,
                        value: { bucket, search, type, owner, sort, status },
                      }),
                    );
                    params.set("bucket", bucket);
                    setParams(params);
                    message.success("筛选视图已保存");
                  }}
                >
                  保存当前视图
                </Button>
              </div>
            )}
            <DataTable
              className="task-table"
              tools={advanced}
              dataSource={rows}
              columns={columns}
              pageSize={6}
              loading={busy}
            />
          </section>
        )}
        <div className="list-footnote">
          <span>执行完成表示流程结束；是否达到门槛以技术判定为准。</span>
          <span>
            {casesView
              ? "当前项目已引用用例 · 运行快照独立保留"
              : `${hall ? "跨项目范围" : "当前项目范围"} · 容器离线测试`}
          </span>
        </div>
      </PageState>
      {newProject && (
        <WorkspaceProjectCreateDialog
          onClose={() => setNewProject(false)}
          onSaved={(id) => navigate("/configuration?project=" + id)}
        />
      )}
      {manageProjects && (
        <WorkspaceProjectManagerDialog
          onClose={() => setManageProjects(false)}
          onView={(id) =>
            navigate("/projects?expand=" + encodeURIComponent(id))
          }
          onDeleted={(id) => {
            if (!hall && project === id) navigate("/workspace");
          }}
        />
      )}
      <Modal
        title="运行历史 · 固定快照"
        open={!!history}
        onCancel={() => setHistory(null)}
        footer={null}
        width={800}
      >
        {history?.runs.length ? (
          <DataTable
            dataSource={history.runs}
            rowKey={(r) => r.snapshot.runId}
            pagination={false}
            columns={[
              {
                title: "运行",
                render: (_, r) => (
                  <Link to={"/execution?run=" + r.snapshot.runId}>
                    {r.snapshot.runId}
                  </Link>
                ),
              },
              {
                title: "状态",
                render: (_, r) => <StatusTag status={r.runtime.run} />,
              },
              {
                title: "技术判定",
                render: (_, r) => <StatusTag status={r.runtime.technical} />,
              },
              {
                title: "创建时间",
                render: (_, r) =>
                  formatTime(r.snapshot.createdAt, "YYYY/MM/DD HH:mm"),
              },
            ]}
          />
        ) : (
          <EmptyState description="尚无运行历史" />
        )}
      </Modal>
    </main>
  );
}
