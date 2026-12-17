import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { App, Button, Descriptions, Form, Input, Modal, Select } from "antd";
import { Plus, Diamond } from "@phosphor-icons/react";
import { usePlatform } from "@/features/platform/usePlatform";
import { can } from "@/features/platform/rules";
import { formatTime } from "@/features/platform/time";
import type { Project } from "@/features/platform/types";
import { PageState, EmptyState } from "@/components/platform/feedback";
import { StatusTag } from "@/components/platform/primitives";
import { ProjectEditor } from "./ProjectEditor";
export function ProjectsPage() {
  const { data, isLoading, error, refetch, execute, role, busy } =
      usePlatform(),
    navigate = useNavigate(),
    { message } = App.useApp();
  const [params] = useSearchParams();
  const selectedProject = params.get("expand");
  const [search, setSearch] = useState(""),
    [owner, setOwner] = useState("all"),
    [editor, setEditor] = useState<Project | "new" | null>(null),
    [expanded, setExpanded] = useState<string[]>(
      selectedProject ? [selectedProject] : [],
    ),
    [archive, setArchive] = useState<Project | null>(null),
    [form] = Form.useForm();
  useEffect(() => {
    if (!selectedProject || !data) return;
    setExpanded((ids) =>
      ids.includes(selectedProject) ? ids : [...ids, selectedProject],
    );
    document
      .getElementById("project-" + selectedProject)
      ?.scrollIntoView({ block: "start" });
  }, [selectedProject, data]);
  const projects = (data?.projects || []).filter(
    (p) =>
      p.status !== "ARCHIVED" &&
      [p.name, p.id, p.organization].join(" ").includes(search) &&
      (owner === "all" || p.owner === owner),
  );
  return (
    <main id="main" className="workspace" tabIndex={-1}>
      <PageState loading={isLoading} error={error} retry={refetch}>
        <h1 className="sr-only">项目管理</h1>
        <div className="project-filterbar">
          <Input
            aria-label="搜索项目"
            placeholder="搜索项目名称、编号或责任单位"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
          />
          <Select
            aria-label="项目负责人"
            value={owner}
            onChange={setOwner}
            options={[
              { value: "all", label: "全部负责人" },
              ...[...new Set(data?.projects.map((p) => p.owner))].map(
                (value) => ({ value, label: value }),
              ),
            ]}
          />
          <Button onClick={() => refetch()}>刷新</Button>
          <span className="project-total">
            {projects.length} / {data?.projects.length || 0} 个项目 ·{" "}
            {data?.mode === "demo" ? "本机演示" : "当前授权范围"}
          </span>
          <Button
            type="primary"
            icon={<Plus size={14} />}
            disabled={!can(role, "project.write")}
            onClick={() => setEditor("new")}
          >
            新建项目
          </Button>
        </div>
        {!projects.length && <EmptyState description="没有符合条件的项目" />}
        <div className="project-grid">
          {projects.map((p) => {
            const tasks = data!.tasks.filter((t) => t.draft.project === p.id),
              runs = tasks.flatMap((t) => t.runs),
              models = data!.models.filter((m) => m.project === p.id),
              latest = runs[0],
              pending =
                latest?.runtime.run === "SUCCEEDED"
                  ? latest.runtime.caseCount - latest.runtime.reviewed
                  : 0,
              state = pending ? "待复核" : latest?.runtime.run || "待完善配置",
              next = pending
                ? pending + " 个用例待复核"
                : latest
                  ? latest.snapshot.runId +
                    " · " +
                    (latest.runtime.run === "SUCCEEDED"
                      ? "运行已完成并复核"
                      : "运行状态已保存")
                  : tasks[0]?.draft.name || "登记模型并创建测试配置";
            return (
              <article
                className="project-card"
                id={"project-" + p.id}
                key={p.id}
              >
                <div className="project-card-top">
                  <div>
                    <div className="project-glyph">
                      <Diamond size={16} />
                    </div>
                    <span className="mono">{p.id}</span>
                    <h2>{p.name}</h2>
                    <p>
                      {p.owner} · {p.organization}
                    </p>
                  </div>
                  <StatusTag status={state} />
                </div>
                <div className="project-metrics">
                  {[
                    ["模型档案", models.length],
                    [
                      "就绪模型",
                      models.filter((m) =>
                        m.versions.some(
                          (v) =>
                            !v.disabled &&
                            v.revisions.some((r) => r.preRuns.length),
                        ),
                      ).length,
                    ],
                    [
                      "引用用例",
                      new Set(tasks.flatMap((t) => t.draft.selected)).size,
                    ],
                    ["历史运行", runs.length],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <small>{label}</small>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
                <div className="project-next">
                  <div>
                    <small>下一步</small>
                    <p>{next}</p>
                  </div>
                  <Link
                    to={
                      latest
                        ? "/execution?run=" + latest.snapshot.runId
                        : "/configuration?project=" +
                          p.id +
                          (tasks[0] ? "&task=" + tasks[0].id : "")
                    }
                  >
                    {pending
                      ? "查看待复核结果"
                      : latest
                        ? "查看执行"
                        : "继续配置"}{" "}
                    →
                  </Link>
                </div>
                <div className="project-card-links">
                  <Link to={"/tasks?project=" + p.id}>进入测试配置 ↗</Link>
                  <Link to={"/models?view=list&project=" + p.id}>契约校验</Link>
                  <Link to={"/reports?project=" + p.id}>报告</Link>
                  <Button
                    type="text"
                    danger
                    size="small"
                    disabled={!can(role, "project.write")}
                    onClick={() => {
                      form.resetFields();
                      setArchive(p);
                    }}
                  >
                    归档项目
                  </Button>
                  <Button
                    type="text"
                    className="project-expand"
                    onClick={() =>
                      setExpanded(
                        expanded.includes(p.id)
                          ? expanded.filter((id) => id !== p.id)
                          : [...expanded, p.id],
                      )
                    }
                  >
                    {expanded.includes(p.id) ? "收起档案" : "展开档案"} ⌄
                  </Button>
                </div>
                {expanded.includes(p.id) && (
                  <section className="project-expanded">
                    <h3>项目档案</h3>
                    <Descriptions
                      column={1}
                      items={[
                        {
                          key: "created",
                          label: "创建时间",
                          children: formatTime(p.createdAt, "YYYY/MM/DD HH:mm"),
                        },
                        {
                          key: "members",
                          label: "成员",
                          children: p.members.join("、"),
                        },
                        {
                          key: "description",
                          label: "说明",
                          children: p.description,
                        },
                      ]}
                    />
                    <Button
                      disabled={!can(role, "project.write")}
                      onClick={() => setEditor(p)}
                    >
                      编辑项目档案
                    </Button>
                    <h3>最近运行</h3>
                    {runs.slice(0, 5).map((r) => (
                      <div
                        className="native-history-row"
                        key={r.snapshot.runId}
                      >
                        <Link to={"/execution?run=" + r.snapshot.runId}>
                          {r.snapshot.runId}
                        </Link>
                        <StatusTag status={r.runtime.run} />
                      </div>
                    ))}
                  </section>
                )}
              </article>
            );
          })}
        </div>
      </PageState>
      <ProjectEditor
        open={!!editor}
        project={editor && editor !== "new" ? editor : undefined}
        onClose={() => setEditor(null)}
        onSaved={(id) => {
          if (editor === "new") navigate("/tasks?project=" + id);
        }}
      />
      <Modal
        title={"归档项目“" + (archive?.name || "") + "”"}
        open={!!archive}
        onCancel={() => setArchive(null)}
        okText="确认归档"
        okButtonProps={{ danger: true }}
        confirmLoading={busy}
        onOk={async () => {
          const values = await form.validateFields().catch(() => null);
          if (!values) return;
          if (
            archive &&
            (await execute("project.archive", archive.id, archive.id, values))
          ) {
            message.success("项目已归档，历史快照与证据引用保留");
            setArchive(null);
          }
        }}
      >
        <p>归档后不能新增任务；历史运行、报告和证据引用继续保留。</p>
        <Form form={form} layout="vertical">
          <Form.Item
            label="归档原因"
            name="reason"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </main>
  );
}
