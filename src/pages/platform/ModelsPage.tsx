import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  Alert,
  App,
  Button,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Tabs,
  Upload,
} from "antd";
import { Check, Plus, DownloadSimple } from "@phosphor-icons/react";
import { useAppDispatch, useAppSelector } from "@/app/hooks";
import { rememberDraft } from "@/features/platform/uiSlice";
import { blankDraft } from "@/features/platform/demoRepository";
import { usePlatform } from "@/features/platform/usePlatform";
import {
  can,
  clone,
  manifestSchema,
  modelBindings,
} from "@/features/platform/rules";
import { formatTime } from "@/features/platform/time";
import type {
  Platform,
  Model,
  ModelVersion,
  Manifest,
} from "@/features/platform/types";
import { PageState } from "@/components/platform/feedback";
import {
  DataTable,
  StatusTag,
  PreflightCheckPanel,
} from "@/components/platform/primitives";
import { AdapterManifestEditor } from "@/components/platform/AdapterManifestEditor";
import { useLeaveGuard } from "@/components/platform/useLeaveGuard";
import { ProjectScope } from "./NativeLayout";
import { downloadText } from "@/components/platform/exports";
export function ModelsPage() {
  const query = usePlatform(),
    [params] = useSearchParams(),
    project = params.get("project") || query.data?.projects[0]?.id || "",
    id = params.get("version") || "MODELVER-DEMO-002";
  const model = query.data?.models.find(
      (m) => m.project === project && m.versions.some((v) => v.id === id),
    ),
    version = model?.versions.find((v) => v.id === id);
  return (
    <main id="main" className="workspace native-models-workspace" tabIndex={-1}>
      <PageState
        loading={query.isLoading}
        error={query.error}
        retry={query.refetch}
      >
        <ProjectScope
          project={project}
          active="config"
          task={params.get("task") || undefined}
        />
        {query.data &&
          (params.get("view") === "list" || !model || !version ? (
            <ModelRegistry project={project} data={query.data} />
          ) : (
            <ModelEditor
              key={version.id}
              project={project}
              model={model}
              version={version}
              taskId={params.get("task") || ""}
            />
          ))}
      </PageState>
    </main>
  );
}
function ModelRegistry({ project, data }: { project: string; data: Platform }) {
  const [params] = useSearchParams(),
    [search, setSearch] = useState(""),
    [state, setState] = useState("all"),
    [create, setCreate] = useState(false),
    [newVersion, setNewVersion] = useState<Model | null>(null),
    { role } = usePlatform();
  const ready = (v: ModelVersion) =>
    !v.disabled && v.revisions.some((r) => r.checks.length && r.preRuns.length);
  const rows = data.models
    .filter((m) => m.project === project)
    .flatMap((model) =>
      model.versions.map((version) => ({ id: version.id, model, version })),
    )
    .filter(
      (r) =>
        [r.model.name, r.model.id, r.version.label]
          .join(" ")
          .includes(search) &&
        (state === "all" ||
          (state === "ready" ? ready(r.version) : !ready(r.version))),
    );
  return (
    <>
      <section className="panel model-registry-panel">
        <div className="native-filter-bar registry-toolbar">
          <Input
            aria-label="搜索模型"
            placeholder="搜索模型名称 / 模型编号 / 版本"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            className="native-search"
          />
          <Select
            aria-label="就绪状态"
            value={state}
            onChange={setState}
            options={[
              { value: "all", label: "全部就绪状态" },
              { value: "ready", label: "可用" },
              { value: "pending", label: "尚未就绪" },
            ]}
          />
          <span className="native-grow" />
          <span>
            {data.models.filter((m) => m.project === project).length} 个模型 ·{" "}
            {rows.length} 个版本
          </span>
          <Button
            type="primary"
            disabled={!can(role, "task.write")}
            icon={
              <Plus
                className="native-new-model-icon"
                size={16}
                weight="bold"
                aria-hidden="true"
              />
            }
            onClick={() => {
              setCreate(true);
            }}
          >
            新建模型
          </Button>
        </div>
        <DataTable
          dataSource={rows}
          pagination={false}
          columns={[
            {
              key: "model",
              title: "模型档案",
              render: (_, r) => (
                <>
                  <strong>{r.model.name}</strong>
                  <small className="cell-sub">{r.model.id}</small>
                </>
              ),
            },
            {
              key: "version",
              title: "模型版本",
              render: (_, r) => (
                <>
                  {r.version.label}
                  <small className="cell-sub">
                    {r.version.identityLocked ? "身份已锁定" : "待声明身份"}
                  </small>
                </>
              ),
            },
            {
              key: "type",
              title: "任务 / 接入",
              render: () => (
                <>
                  目标检测<small className="cell-sub">容器离线</small>
                </>
              ),
            },
            {
              key: "revision",
              title: "契约修订",
              render: (_, r) => (
                <>
                  {r.version.revisions.length
                    ? "r" + r.version.revisions.length
                    : "—"}
                  <small className="cell-sub">
                    {r.version.revisions.length} 个已冻结修订
                  </small>
                </>
              ),
            },
            {
              key: "ready",
              title: "就绪性",
              render: (_, r) => (
                <StatusTag
                  status={
                    r.version.disabled
                      ? "RETIRED"
                      : ready(r.version)
                        ? "READY"
                        : "DRAFT"
                  }
                />
              ),
            },
            {
              key: "time",
              title: "最近检查",
              render: (_, r) =>
                formatTime(r.version.revisions.at(-1)?.checks.at(-1)?.at),
            },
            {
              key: "actions",
              title: "操作",
              render: (_, r) => (
                <Space>
                  <Link
                    to={
                      "/models?" +
                      new URLSearchParams({
                        project,
                        version: r.id,
                        ...(params.get("task")
                          ? { task: params.get("task")! }
                          : {}),
                      }).toString()
                    }
                  >
                    {r.version.disabled ? "查看版本" : "进入适配"} ↗
                  </Link>
                  <Button
                    type="link"
                    disabled={!can(role, "task.write")}
                    onClick={() => {
                      setNewVersion(r.model);
                    }}
                  >
                    新建版本
                  </Button>
                </Space>
              ),
            },
          ]}
        />
        {data.models
          .filter((m) => m.project === project && !m.versions.length)
          .map((m) => (
            <Alert
              key={m.id}
              type="info"
              message={m.name + " · 尚无版本"}
              action={
                <Button
                  onClick={() => {
                    setNewVersion(m);
                  }}
                  disabled={!can(role, "task.write")}
                >
                  登记首个版本
                </Button>
              }
            />
          ))}
      </section>
      <div className="list-footnote">
        <span>模型版本、冻结修订与验证记录分别保留</span>
        <span>演示模式不拉取镜像、不执行容器</span>
      </div>
      {(create || newVersion) && (
        <ModelRegistrationDialog
          project={project}
          newVersion={newVersion}
          onClose={() => {
            setCreate(false);
            setNewVersion(null);
          }}
        />
      )}
    </>
  );
}
function ModelRegistrationDialog({
  project,
  newVersion,
  onClose,
  onSaved,
}: {
  project: string;
  newVersion: Model | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const [form] = Form.useForm(),
    { data, execute, busy, role } = usePlatform(),
    { message } = App.useApp();
  const projectName =
    data?.projects.find((item) => item.id === project)?.name || project;
  async function save() {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    const result = await execute(
      newVersion ? "model.version" : "model.save",
      newVersion?.id || "",
      project,
      newVersion
        ? values
        : { ...values, name: values.name.trim(), organization: "示例实验室" },
    );
    if (result) {
      message.success(newVersion ? "已创建独立模型版本" : "模型档案已创建");
      onClose();
      onSaved?.(result.id);
    }
  }
  return (
    <Modal
      open
      rootClassName={newVersion ? undefined : "native-model-registration"}
      width={newVersion ? undefined : 760}
      centered={!newVersion}
      title={
        newVersion ? (
          "登记新版本 · " + newVersion.name
        ) : (
          <div className="native-registration-heading">
            <div className="native-registration-project-name">
              {projectName}
            </div>
            <h2>新建模型档案</h2>
          </div>
        )
      }
      onCancel={onClose}
      onOk={save}
      okText={newVersion ? "保存" : "创建模型"}
      confirmLoading={busy}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark={
          newVersion
            ? true
            : (label, { required }) => (
                <>
                  {label}
                  {required && (
                    <span
                      className="native-registration-required"
                      aria-hidden="true"
                    >
                      *
                    </span>
                  )}
                </>
              )
        }
      >
        {newVersion ? (
          <>
            <Form.Item
              name="label"
              label="模型版本号"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input placeholder="v1.0" />
            </Form.Item>
            <Form.Item
              name="identity"
              label="模型制品 SHA-256"
              rules={[
                { required: true },
                {
                  pattern: /^sha256:[a-f\d]{64}$/i,
                  message: "请填写完整的 sha256 摘要",
                },
              ]}
            >
              <Input />
            </Form.Item>
          </>
        ) : (
          <>
            <p className="native-registration-description">
              模型档案保存名称与责任信息，版本和适配在后续单独登记。
            </p>
            <Form.Item
              name="name"
              label="模型名称"
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: "请填写模型名称。",
                },
              ]}
            >
              <Input placeholder="例如：道路目标检测模型" />
            </Form.Item>
            <div className="native-registration-row">
              <div className="native-registration-project">
                <span className="native-registration-field-label">
                  当前项目
                </span>
                <strong>{projectName}</strong>
                <p>新模型将归入当前项目；切换项目请返回项目列表。</p>
              </div>
              <Form.Item
                name="owner"
                label="负责人"
                initialValue={
                  role === "engineer" ? "测试工程师 B" : "测试负责人 A"
                }
              >
                <Select
                  options={["测试负责人 A", "测试工程师 B"].map((value) => ({
                    value,
                    label: value,
                  }))}
                />
              </Form.Item>
            </div>
            <Form.Item name="description" label="模型说明">
              <Input.TextArea rows={3} />
            </Form.Item>
          </>
        )}
      </Form>
    </Modal>
  );
}
function ModelEditor({
  project,
  model,
  version,
  taskId,
}: {
  project: string;
  model: Model;
  version: ModelVersion;
  taskId: string;
}) {
  const { data, execute, role, busy } = usePlatform(),
    { message } = App.useApp(),
    navigate = useNavigate(),
    [tab, setTab] = useState("identity"),
    [createVersion, setCreateVersion] = useState(false),
    [revision, setRevision] = useState(
      version.draft ? "draft" : version.revisions.at(-1)?.id || "draft",
    ),
    [config, setConfig] = useState<Manifest>(() =>
      clone(version.draft?.config || version.revisions.at(-1)!.config),
    ),
    [dirty, setDirty] = useState(false),
    [manifest, setManifest] = useState(false),
    [jsonText, setJsonText] = useState(""),
    [jsonError, setJsonError] = useState(""),
    [history, setHistory] = useState(false),
    [form] = Form.useForm<Manifest>();
  const selected = version.revisions.find((r) => r.id === revision),
    readonly =
      revision !== "draft" || version.disabled || !can(role, "task.write"),
    ready =
      !!selected &&
      selected.checks.at(-1)?.state === "SUCCEEDED" &&
      selected.preRuns.at(-1)?.state === "SUCCEEDED" &&
      selected.preRuns.at(-1)?.checkId === selected.checks.at(-1)?.id;
  const dispatch = useAppDispatch(),
    remembered = useAppSelector((s) => s.platformUI.drafts[taskId || project]),
    task = data?.tasks.find((t) => t.id === taskId);
  const guard = useLeaveGuard(dirty, save);
  const contextParams = new URLSearchParams({ project });
  if (taskId) contextParams.set("task", taskId);
  const contextQuery = contextParams.toString();
  const configurationHref = "/configuration?" + contextQuery;
  const modelHref = (id: string) =>
    "/models?" + contextQuery + "&version=" + encodeURIComponent(id);
  function useForTask() {
    if (!data || !selected || !ready) return;
    if (task?.draft.submitted) {
      message.warning("此任务已提交，请先复制配置后绑定其他模型修订");
      return;
    }
    const value = clone(
      remembered?.value || task?.draft || blankDraft(data, project),
    );
    value.modelBindings = [
      ...modelBindings(value).filter((b) => b.modelVersion !== version.id),
      { modelVersion: version.id, adapter: selected.id },
    ];
    value.model = value.modelBindings[0].modelVersion;
    value.adapter = value.modelBindings[0].adapter;
    value.modelReady = true;
    dispatch(
      rememberDraft({ id: taskId || project, value, step: 1, dirty: true }),
    );
    guard.allow();
    navigate(configurationHref);
  }

  function update(values: Partial<Manifest>) {
    setConfig((c) => ({ ...c, ...values }));
    setDirty(true);
  }
  async function save() {
    const parsed = manifestSchema.safeParse(config);
    if (!parsed.success) {
      message.error(parsed.error.issues[0].message);
      return false;
    }
    if (await execute("model.saveDraft", version.id, project, { config })) {
      setDirty(false);
      message.success("契约草稿已保存");
      return true;
    }
    return false;
  }
  async function freeze() {
    const parsed = manifestSchema.safeParse(config);
    if (!parsed.success) {
      message.error(parsed.error.issues[0].message);
      return;
    }
    const result = await execute("model.freeze", version.id, project, {
      config,
    });
    if (result) {
      setDirty(false);
      setRevision(version.adaptation + " / r" + (version.revisions.length + 1));
      message.success("新修订已冻结，历史修订未改动");
    }
  }
  function selectRevision(value: string) {
    const next =
      version.revisions.find((r) => r.id === value)?.config ||
      version.draft?.config;
    if (next) {
      setRevision(value);
      setConfig(clone(next));
      form.setFieldsValue(next);
      setDirty(false);
    }
  }
  function editNew() {
    setRevision("draft");
    setConfig(clone(selected?.config || config));
    form.setFieldsValue(selected?.config || config);
    setDirty(true);
  }
  return (
    <>
      <div className="native-model-context">
        <Link className="native-model-return" to={configurationHref}>
          ← 返回测试配置
        </Link>
        <h1>契约校验</h1>
        <span>模型版本</span>
        <Select
          aria-label="模型版本"
          value={version.id}
          onChange={(id) => navigate(modelHref(id))}
          options={model.versions.map((v) => ({
            value: v.id,
            label: v.label + " · " + (v.identityLocked ? "身份已锁定" : "草稿"),
          }))}
        />
        <span>契约修订</span>
        <Select
          aria-label="契约修订"
          value={revision}
          onChange={(value) =>
            dirty
              ? Modal.confirm({
                  title: "切换前放弃未保存修改？",
                  onOk: () => selectRevision(value),
                })
              : selectRevision(value)
          }
          options={[
            ...version.revisions.map((r) => ({
              value: r.id,
              label: "r" + r.number + " · 已冻结",
            })),
            { value: "draft", label: "草稿" },
          ]}
        />
        <span className="native-grow" />
        <small>同一模型版本可保留多个契约修订</small>
        <Button onClick={() => navigate("/models?view=list&" + contextQuery)}>
          返回模型列表
        </Button>
        <Button
          disabled={!can(role, "task.write")}
          icon={
            <Plus
              className="native-new-version-icon"
              size={16}
              weight="bold"
              aria-hidden="true"
            />
          }
          onClick={() => setCreateVersion(true)}
        >
          新建版本
        </Button>
      </div>
      <div className="native-contract-summary">
        <div className="native-contract-states">
          <span>
            模型身份{" "}
            <StatusTag status={version.identityLocked ? "LOCKED" : "待声明"} />
          </span>
          <span>
            契约修订{" "}
            <StatusTag
              status={selected ? "FROZEN" : "DRAFT"}
              detail={selected ? "r" + selected.number : undefined}
            />
          </span>
          <span>
            验证状态 <StatusTag status={ready ? "READY" : "待检查"} />
          </span>
        </div>
        <p>
          用于确认模型调用、输入输出与资源可调通；不代表准确性或鲁棒性结论。
        </p>
        <Button type="link" onClick={() => setHistory(true)}>
          查看说明与记录 →
        </Button>
      </div>
      <div className="native-wizard-layout">
        <section className="panel model-panel">
          <Tabs
            className="native-model-tabs"
            activeKey={tab}
            onChange={setTab}
            items={[
              { key: "identity", label: "01 接入信息" },
              { key: "io", label: "02 输入输出与资源" },
              { key: "checks", label: "03 检查与预运行" },
            ]}
          />
          <header className="panel-header">
            <div>
              <h2>
                {tab === "identity"
                  ? "接入信息"
                  : tab === "io"
                    ? "输入输出与运行资源"
                    : "检查与预运行"}
              </h2>
              <p>绑定模型身份与容器调用契约</p>
            </div>
            <Space wrap className="native-contract-actions">
              <Button
                size="small"
                icon={<DownloadSimple size={14} />}
                onClick={() =>
                  downloadText(
                    "模型契约模板.json",
                    JSON.stringify(
                      {
                        image: "registry.example.invalid/model:replace-me",
                        imageDigest: "sha256:<填写真实镜像摘要>",
                        args: '["python", "infer.py"]',
                        environment: "<选择运行环境>",
                        cpu: 2,
                        memory: 4,
                        gpu: 0,
                        timeout: 300,
                        inputName: "images",
                        shape: "1,3,640,640",
                        outputParser: "<选择已发布的解析器>",
                        mapping: {
                          boxes: "boxes",
                          scores: "scores",
                          labels: "labels",
                        },
                      },
                      null,
                      2,
                    ),
                    "application/json",
                  )
                }
              >
                下载 JSON 模板
              </Button>
              {revision !== "draft" ? (
                <>
                  <span className="muted">当前修订已冻结</span>
                  <Button
                    size="small"
                    type="primary"
                    disabled={!can(role, "task.write") || version.disabled}
                    onClick={editNew}
                  >
                    新建契约修订后上传
                  </Button>
                </>
              ) : (
                <Upload
                  accept=".json,application/json"
                  showUploadList={false}
                  beforeUpload={async (file) => {
                    if (file.size > 1024 * 1024) {
                      message.error("清单不能超过 1 MB");
                      return false;
                    }
                    try {
                      const value = JSON.parse(await file.text()),
                        parsed = manifestSchema.safeParse(value);
                      if (!parsed.success)
                        throw new Error(parsed.error.issues[0].message);
                      update(parsed.data as Manifest);
                      form.setFieldsValue(parsed.data);
                    } catch (error) {
                      message.error(
                        error instanceof Error ? error.message : "清单解析失败",
                      );
                    }
                    return false;
                  }}
                  disabled={readonly}
                >
                  <Button size="small" disabled={readonly}>
                    上传清单
                  </Button>
                </Upload>
              )}
              <Button
                type="link"
                onClick={() => {
                  setJsonText(JSON.stringify(config, null, 2));
                  setManifest(true);
                }}
              >
                查看配置清单 ↗
              </Button>
            </Space>
          </header>
          <div className="native-config-content">
            <div className="native-model-scope">
              <strong>
                {model.name} · {version.label}
              </strong>
              <p>
                {version.framework} / {version.format} · 目标检测 ·{" "}
                {model.owner}
              </p>
            </div>
            <Form
              form={form}
              layout="vertical"
              requiredMark={(label, { required }) => (
                <>
                  {label}
                  {required && (
                    <span className="native-required-mark" aria-hidden="true">
                      *
                    </span>
                  )}
                </>
              )}
              initialValues={config}
              disabled={readonly}
              onValuesChange={(values) => update(values)}
            >
              {tab === "identity" && (
                <>
                  <Form.Item
                    label="模型身份摘要声明"
                    required
                    extra={
                      version.identityLocked
                        ? "此身份已锁定，模型内容改变需新建版本。"
                        : undefined
                    }
                  >
                    <Input
                      aria-label="模型身份摘要声明"
                      aria-required="true"
                      value={version.identity}
                      readOnly
                    />
                  </Form.Item>
                  <Form.Item
                    name="image"
                    label="容器镜像引用"
                    rules={[{ required: true }]}
                    extra="受控镜像引用；演示模式不会连接仓库或拉取镜像。"
                  >
                    <Input />
                  </Form.Item>
                  <Form.Item
                    name="imageDigest"
                    label="镜像不可变摘要声明"
                    rules={[{ required: true }]}
                  >
                    <Input />
                  </Form.Item>
                  <Form.Item
                    name="args"
                    label="容器启动入口"
                    className="native-container-entry"
                    rules={[{ required: true }]}
                    extra="以字符串数组声明入口和参数；在容器内使用，不拼接宿主机命令。"
                  >
                    <Input.TextArea rows={3} />
                  </Form.Item>
                  <p className="native-model-entry-note">
                    容器接入主路径。上传仅填入当前草稿，仍需保存、检查与预运行。API
                    专用字段与 YAML 导入留待后续图纸。
                  </p>
                </>
              )}
              {tab === "io" && (
                <>
                  <div className="native-form-grid">
                    {[
                      ["inputName", "输入名称"],
                      ["shape", "输入形状"],
                      ["layout", "张量布局"],
                      ["color", "颜色空间"],
                      ["normalization", "归一化"],
                      ["outputParser", "输出解析器"],
                      ["boxes", "检测框字段"],
                      ["scores", "分数字段"],
                      ["labels", "类别字段"],
                      ["environment", "执行环境"],
                    ].map(([name, label]) => (
                      <Form.Item
                        key={name}
                        name={name}
                        label={label}
                        rules={[{ required: true }]}
                      >
                        <Input />
                      </Form.Item>
                    ))}
                    {[
                      ["cpu", "CPU 核数"],
                      ["memory", "内存（GB）"],
                      ["gpu", "GPU 数量"],
                      ["timeout", "超时（秒）"],
                    ].map(([name, label]) => (
                      <Form.Item
                        key={name}
                        name={name}
                        label={label}
                        rules={[{ required: true }]}
                      >
                        <InputNumber min={name === "gpu" ? 0 : 1} />
                      </Form.Item>
                    ))}
                  </div>
                  <Form.Item label="类别映射">
                    <AdapterManifestEditor
                      value={JSON.stringify(config.mapping, null, 2)}
                      readOnly={readonly}
                      onChange={(text) => {
                        try {
                          const mapping = JSON.parse(text);
                          update({ mapping });
                        } catch {
                          /* Partial JSON is retained by the editor until valid. */
                        }
                      }}
                    />
                  </Form.Item>
                </>
              )}
            </Form>
            {tab === "checks" && (
              <>
                <PreflightCheckPanel
                  items={
                    selected?.checks.at(-1)?.items || [
                      {
                        name: "契约检查",
                        state: "PENDING",
                        detail: "冻结修订后可进行清单校验",
                      },
                    ]
                  }
                  onRetry={() => {
                    void execute("model.check", version.id, project, {
                      config,
                    });
                  }}
                />
                <PreflightCheckPanel
                  items={
                    selected?.preRuns.at(-1)?.items || [
                      {
                        name: "样例预运行",
                        state: "UNKNOWN",
                        detail: "真实容器执行服务未接入；不生成模拟通过结果",
                      },
                    ]
                  }
                />
                <Alert
                  type="info"
                  showIcon
                  message="前端 Schema 校验与真实模型预运行分别记录，不能互相替代。"
                />
              </>
            )}
          </div>
          <footer className="native-wizard-actions">
            <Button disabled={readonly} loading={busy} onClick={save}>
              保存草稿
            </Button>
            <Space>
              {!readonly && (
                <Button loading={busy} onClick={freeze}>
                  冻结为新修订
                </Button>
              )}
              <Button
                type="primary"
                onClick={() => setTab(tab === "identity" ? "io" : "checks")}
              >
                下一步 →
              </Button>
            </Space>
          </footer>
        </section>
        <aside className="panel native-model-status">
          <h3>契约校验状态</h3>
          <StatusTag status={ready ? "READY" : "待检查"} />
          <p>必要检查与样例链路通过后方可用于测试；不代表模型指标达标。</p>
          <ul className="native-checklist">
            {[
              {
                done: version.identityLocked,
                label: "模型身份已锁定",
                pending: "模型身份待锁定",
              },
              {
                done: !!selected,
                label: "契约修订已冻结",
                pending: "契约修订待冻结",
              },
              {
                done: selected?.checks.at(-1)?.state === "SUCCEEDED",
                label: "必要检查通过",
                pending:
                  selected?.checks.at(-1)?.state === "FAILED"
                    ? "必要检查未通过"
                    : "必要检查待通过",
              },
              {
                done: ready,
                label: "当前上下文预运行通过",
                pending:
                  selected?.preRuns.at(-1)?.state === "FAILED"
                    ? "当前上下文预运行未通过"
                    : "当前上下文预运行待通过",
              },
            ].map((item, index) => (
              <li key={item.label}>
                <span
                  className={
                    "native-check-indicator" + (item.done ? " is-done" : "")
                  }
                  aria-hidden="true"
                >
                  {item.done ? <Check size={12} weight="bold" /> : index + 1}
                </span>
                <span>{item.done ? item.label : item.pending}</span>
              </li>
            ))}
          </ul>
          <Button
            type="primary"
            block
            disabled={!ready || !!task?.draft.submitted}
            onClick={useForTask}
          >
            使用此契约修订并返回测试配置
          </Button>
          <Descriptions
            column={1}
            size="small"
            items={[
              {
                key: "environment",
                label: "环境",
                children: config.environment,
              },
              {
                key: "revision",
                label: "配置修订",
                children: selected ? "r" + selected.number : "草稿",
              },
              {
                key: "check",
                label: "检查批次",
                children: selected?.checks.at(-1)?.id || "未提供",
              },
              {
                key: "pre",
                label: "预运行批次",
                children: selected?.preRuns.at(-1)?.id || "未提供",
              },
            ]}
          />
        </aside>
      </div>
      {createVersion && (
        <ModelRegistrationDialog
          project={project}
          newVersion={model}
          onClose={() => setCreateVersion(false)}
          onSaved={(id) => navigate(modelHref(id))}
        />
      )}
      {guard.dialog}
      <Drawer
        title="模型适配清单"
        open={manifest}
        onClose={() => setManifest(false)}
        width={740}
        extra={
          <Button
            disabled={readonly}
            onClick={() => {
              try {
                const next = JSON.parse(jsonText),
                  parsed = manifestSchema.safeParse(next);
                if (!parsed.success)
                  throw new Error(parsed.error.issues[0].message);
                update(parsed.data as Manifest);
                form.setFieldsValue(parsed.data);
                setJsonError("");
                setManifest(false);
              } catch (e) {
                setJsonError(e instanceof Error ? e.message : "JSON 格式错误");
              }
            }}
          >
            应用清单
          </Button>
        }
      >
        <AdapterManifestEditor
          value={jsonText}
          onChange={setJsonText}
          readOnly={readonly}
        />
        {jsonError && <Alert type="error" message={jsonError} />}
      </Drawer>
      <Drawer
        title="历史契约修订与验证记录"
        open={history}
        onClose={() => setHistory(false)}
        width={720}
      >
        <DataTable
          dataSource={version.revisions}
          rowKey="id"
          columns={[
            { title: "修订", dataIndex: "id" },
            {
              title: "冻结时间",
              render: (_, r) => formatTime(r.at, "YYYY/MM/DD HH:mm"),
            },
            { title: "检查", render: (_, r) => r.checks.length + " 批次" },
            { title: "预运行", render: (_, r) => r.preRuns.length + " 批次" },
          ]}
        />
      </Drawer>
    </>
  );
}
