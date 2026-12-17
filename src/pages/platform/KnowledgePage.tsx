import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { App, Button, Form, Input, Modal, Space, Tabs } from "antd";
import { ArrowLeft } from "@phosphor-icons/react";
import { usePlatform } from "@/features/platform/usePlatform";
import { can } from "@/features/platform/rules";
import type { Platform, KnowledgeEntry } from "@/features/platform/types";
import { PageState, EmptyState } from "@/components/platform/feedback";
import { StatusTag, TraceabilityPanel } from "@/components/platform/primitives";
import { KnowledgeCaseDetailDrawer } from "@/components/platform/KnowledgeCaseDetailDrawer";
import { KnowledgeCaseList } from "@/components/platform/KnowledgeCaseList";
import { KnowledgeMethodCards } from "@/components/platform/KnowledgeMethodCards";
import { KnowledgeReferenceCards } from "@/components/platform/KnowledgeReferenceCards";
import { RegulationWorkbook } from "@/components/platform/RegulationWorkbook";
const categories = [
  {
    id: "eu-ai-act",
    name: "EU AI Act",
    mark: "EU",
    description: "欧盟人工智能法案",
    kind: "法规",
  },
  {
    id: "iso",
    name: "ISO",
    mark: "ISO",
    description: "国际标准",
    kind: "标准",
  },
  {
    id: "ccc",
    name: "3C认证",
    mark: "CCC",
    description: "中国强制性产品认证",
    kind: "认证",
  },
  {
    id: "tuv",
    name: "TUV",
    mark: "TÜV",
    description: "检测与认证资料",
    kind: "认证",
  },
  {
    id: "gdpr",
    name: "GDPR",
    mark: "GDPR",
    description: "通用数据保护条例",
    kind: "法规",
  },
  {
    id: "custom",
    name: "自定义",
    mark: "＋",
    description: "企业要求与自定义测试资料",
    kind: "自定义",
  },
];
export function KnowledgePage() {
  const query = usePlatform(),
    [params] = useSearchParams();
  return (
    <main
      id="main"
      className={
        "workspace native-knowledge-workspace" +
        (params.has("case") || params.get("view") === "cases"
          ? " native-case-library-workspace"
          : "") +
        (params.get("regulation") === "eu-ai-act" &&
        !params.has("case") &&
        params.get("view") !== "cases"
          ? " native-regulation-workbook-workspace"
          : "")
      }
      tabIndex={-1}
    >
      <PageState
        loading={query.isLoading}
        error={query.error}
        retry={query.refetch}
      >
        {query.data &&
          (params.has("case") || params.get("view") === "cases" ? (
            <CaseLibrary data={query.data} />
          ) : (
            <RegulationLibrary data={query.data} />
          ))}
      </PageState>
    </main>
  );
}
function RegulationLibrary({ data }: { data: Platform }) {
  const [params, setParams] = useSearchParams(),
    category = params.get("regulation"),
    sheetIndex = params.get("sheet") === "1" ? 1 : 0,
    selectedCategory = categories.find((c) => c.id === category);
  if (!selectedCategory)
    return (
      <>
        <h1 className="sr-only">知识库</h1>
        <section className="reg-grid" aria-label="法规与标准分类">
          {categories.map((c, i) => (
            <Button
              key={c.id}
              className={"reg-card " + (i === 0 ? "reg-blue" : "reg-slate")}
              onClick={() => {
                setParams({ regulation: c.id });
              }}
            >
              <span className="reg-card-top">
                <span className="reg-mark">{c.mark}</span>
                <StatusTag status={i === 0 ? "待完善" : "待添加"} />
              </span>
              <span className="reg-card-name">{c.name}</span>
              <span className="reg-card-description">{c.description}</span>
              <span className="reg-card-bottom">
                <span>
                  {i === 0
                    ? data.regulations.sheets[0].rows.length +
                      " 条用例 · " +
                      data.regulations.sheets[1].rows.length +
                      " 项覆盖汇总"
                    : c.kind + "资料待添加"}
                </span>
                <span className="reg-card-action">
                  {i === 0 ? "查看表格" : "查看分类"} ↗
                </span>
              </span>
            </Button>
          ))}
        </section>
        <div className="native-knowledge-secondary">
          <Link to="/knowledge?view=cases">已发布测试用例与方法库 ↗</Link>
        </div>
      </>
    );
  if (category !== "eu-ai-act")
    return (
      <>
        <Button
          type="link"
          icon={<ArrowLeft size={16} />}
          onClick={() => setParams({})}
        >
          返回知识库
        </Button>
        <h1>{selectedCategory.name}</h1>
        <EmptyState
          description={
            selectedCategory.kind + "资料尚未添加，原型未提供对应内容"
          }
          action={<Link to="/knowledge?view=cases">查看现有测试用例</Link>}
        />
      </>
    );
  return (
    <RegulationWorkbook
      regulations={data.regulations}
      sheetIndex={sheetIndex}
      onSheetChange={(index) =>
        setParams((current) => {
          const next = new URLSearchParams(current);
          next.set("regulation", "eu-ai-act");
          next.set("sheet", String(index));
          return next;
        })
      }
      onBack={() => {
        setParams((current) => {
          const next = new URLSearchParams(current);
          next.delete("regulation");
          next.delete("sheet");
          return next;
        });
        requestAnimationFrame(() =>
          document.getElementById("main")?.focus({ preventScroll: true }),
        );
      }}
    />
  );
}

function CaseLibrary({ data }: { data: Platform }) {
  const [params, setParams] = useSearchParams(),
    [tab, setTab] = useState("cases"),
    [change, setChange] = useState<"version" | "save" | "retire" | null>(null),
    [trace, setTrace] = useState(false),
    [form] = Form.useForm(),
    { execute, role, busy } = usePlatform(),
    { message } = App.useApp();
  const entry = data.knowledge.entries.find((c) => c.id === params.get("case"));
  const opener = useRef<HTMLElement | null>(null);
  function open(entry: KnowledgeEntry) {
    opener.current = document.activeElement as HTMLElement;
    setParams({ view: "cases", case: entry.id });
  }
  async function save() {
    if (!entry || !change) return;
    const values = await form.validateFields(),
      result = await execute(
        change === "version"
          ? "knowledge.version"
          : change === "retire"
            ? "knowledge.retire"
            : "knowledge.save",
        entry.id,
        "",
        values,
      );
    if (result) {
      message.success("知识资产记录已保存");
      setChange(null);
      if (change === "version") setParams({ view: "cases", case: result.id });
    }
  }
  const traceItems = entry
    ? [
        { title: "来源要求", value: entry.basis.join("、") || "尚未映射" },
        { title: "规则版本", value: entry.rule || "未提供" },
        { title: "用例版本", value: entry.id },
        {
          title: "引用测试配置",
          value:
            data.tasks
              .filter((t) => t.draft.selected.includes(entry.caseId))
              .map((t) => t.id)
              .join("、") || "无引用",
        },
        {
          title: "执行与证据",
          value: "从运行快照中的用例版本反向追溯；原始证据服务待接入",
        },
      ]
    : [];
  return (
    <>
      <h1 className="sr-only">知识库与测试用例</h1>
      <Tabs
        className="native-section-tabs native-case-tabs"
        activeKey={tab}
        onChange={setTab}
        items={[
          { key: "cases", label: "测试用例" },
          { key: "methods", label: "测试方法" },
          { key: "rules", label: "判定规则" },
          { key: "requirements", label: "法规与要求" },
        ]}
      />
      {tab === "cases" ? (
        <KnowledgeCaseList data={data} onDetail={open} />
      ) : tab === "methods" ? (
        <KnowledgeMethodCards data={data.knowledge} />
      ) : (
        <KnowledgeReferenceCards
          key={tab}
          data={data.knowledge}
          kind={tab === "rules" ? "rule" : "basis"}
        />
      )}
      <KnowledgeCaseDetailDrawer
        data={data.knowledge}
        id={params.get("case")}
        onClose={() => setParams({ view: "cases" })}
        onVersion={(next) =>
          setParams({ view: "cases", case: next.id }, { replace: true })
        }
        onAfterClose={() => {
          const target = opener.current?.isConnected
            ? opener.current
            : document.getElementById("main");
          target?.focus({ preventScroll: true });
        }}
        onTrace={() => setTrace(true)}
        management={
          entry && can(role, "knowledge.publish") ? (
            <Space wrap className="native-dialog-actions">
              <Button
                disabled={!can(role, "knowledge.publish")}
                onClick={() => {
                  form.resetFields();
                  setChange("version");
                }}
              >
                创建新版本
              </Button>
              {["DRAFT", "REVIEW"].includes(entry.state) && (
                <Button
                  disabled={!can(role, "knowledge.publish")}
                  onClick={() => {
                    form.setFieldsValue(entry);
                    setChange("save");
                  }}
                >
                  编辑草稿
                </Button>
              )}
              {entry.state === "DRAFT" && (
                <Button
                  disabled={!can(role, "knowledge.publish")}
                  onClick={() => {
                    void execute("knowledge.save", entry.id, "", {
                      submit: true,
                    });
                  }}
                >
                  提交评审
                </Button>
              )}
              {entry.state === "REVIEW" && (
                <Button
                  type="primary"
                  disabled={!can(role, "knowledge.publish")}
                  onClick={() => {
                    void execute("knowledge.publish", entry.id, "");
                  }}
                >
                  发布版本
                </Button>
              )}
              {entry.state === "PUBLISHED" && (
                <Button
                  danger
                  disabled={!can(role, "knowledge.publish")}
                  onClick={() => {
                    form.resetFields();
                    setChange("retire");
                  }}
                >
                  停用版本
                </Button>
              )}
            </Space>
          ) : null
        }
      />
      <TraceabilityPanel
        open={trace}
        onClose={() => setTrace(false)}
        items={traceItems}
      />
      <Modal
        open={!!change}
        title={
          change === "version"
            ? "创建独立用例版本"
            : change === "retire"
              ? "停用版本并保留历史"
              : "修改草稿"
        }
        onCancel={() => setChange(null)}
        onOk={save}
        confirmLoading={busy}
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          {change === "version" ? (
            <Form.Item
              label="新版本号"
              name="version"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input placeholder="v3" />
            </Form.Item>
          ) : change === "retire" ? (
            <Form.Item
              label="停用原因"
              name="reason"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input.TextArea rows={3} />
            </Form.Item>
          ) : (
            <Form.Item
              label="用例说明"
              name="description"
              rules={[{ required: true }]}
            >
              <Input.TextArea rows={4} />
            </Form.Item>
          )}
          {change !== "retire" && (
            <Form.Item
              label="变更说明"
              name="change"
              rules={[{ required: true, whitespace: true }]}
            >
              <Input.TextArea rows={3} />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </>
  );
}
