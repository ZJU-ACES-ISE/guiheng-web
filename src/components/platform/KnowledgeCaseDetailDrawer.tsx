import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Drawer, Empty, Modal, Tag } from "antd";
import { X } from "@phosphor-icons/react";
import type { KnowledgeEntry, Platform } from "@/features/platform/types";
import { caseTypeLabel } from "@/features/platform/knowledgeList";
import {
  knowledgeDetail,
  knowledgeStateLabel,
  type KnowledgeResource,
} from "@/features/platform/knowledgeDetail";

const sections = [
  ["overview", "概览"],
  ["steps", "步骤"],
  ["methods", "方法"],
  ["rules", "规则"],
  ["evidence", "证据"],
  ["versions", "版本与来源"],
];
function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <Tag bordered={false} className={"native-knowledge-detail-badge " + tone}>
      <span aria-hidden="true" />
      {children}
    </Tag>
  );
}
export function KnowledgeCaseDetailDrawer({
  data,
  id,
  onClose,
  onVersion,
  onAfterClose,
  management,
  onTrace,
}: {
  data: Platform["knowledge"];
  id: string | null;
  onClose: () => void;
  onVersion: (entry: KnowledgeEntry) => void;
  onAfterClose: () => void;
  management?: ReactNode;
  onTrace: () => void;
}) {
  const detail = id ? knowledgeDetail(data, id) : null;
  const entry = detail?.entry,
    open = id !== null;
  const [resource, setResource] = useState<KnowledgeResource | null>(null);
  const resourceOpener = useRef<HTMLElement | null>(null);
  function showResource(value: KnowledgeResource) {
    resourceOpener.current = document.activeElement as HTMLElement;
    setResource(value);
  }
  function closeResource() {
    setResource(null);
    requestAnimationFrame(
      () =>
        resourceOpener.current?.isConnected &&
        resourceOpener.current.focus({ preventScroll: true }),
    );
  }
  const content = useRef<HTMLDivElement>(null),
    version = useRef<HTMLSelectElement>(null);
  const body = () => content.current?.closest<HTMLElement>(".ant-drawer-body");
  useEffect(() => {
    if (!open) return;
    const background = document.querySelector<HTMLElement>("[data-native-ui]");
    const previous = background?.inert;
    if (background) background.inert = true;
    return () => {
      if (background) background.inert = previous ?? false;
    };
  }, [open]);
  useEffect(() => {
    body()?.scrollTo({ top: 0 });
  }, [id]);
  function close() {
    setResource(null);
    onClose();
  }
  function goToSection(
    event: React.MouseEvent<HTMLAnchorElement>,
    section: string,
  ) {
    event.preventDefault();
    const target = content.current?.querySelector<HTMLElement>(
        `#knowledge-detail-${section}`,
      ),
      scroll = body();
    if (!target || !scroll) return;
    target.focus({ preventScroll: true });
    scroll.scrollTo({
      top:
        scroll.scrollTop +
        target.getBoundingClientRect().top -
        scroll.getBoundingClientRect().top -
        62,
      behavior: "instant",
    });
  }
  return (
    <>
      <Drawer
        rootClassName="native-knowledge-detail-drawer"
        width={960}
        keyboard={!resource}
        open={open}
        onClose={close}
        destroyOnHidden
        closeIcon={<X size={18} aria-hidden="true" />}
        title={
          <div className="native-knowledge-detail-title">
            <p>测试用例 / 固定版本</p>
            <h2>{entry?.name || "用例版本不可用"}</h2>
          </div>
        }
        afterOpenChange={(visible) => {
          if (visible) {
            const scroll = body();
            scroll?.setAttribute("tabindex", "0");
            scroll?.setAttribute("role", "region");
            scroll?.setAttribute("aria-label", "用例详情内容");
            version.current?.focus({ preventScroll: true });
          } else onAfterClose();
        }}
        footer={
          <div className="native-knowledge-detail-footer">
            <span>仅查阅 · 不自动创建测试任务</span>
            <Button onClick={close} autoInsertSpace={false}>
              关闭
            </Button>
          </div>
        }
      >
        <div ref={content}>
          {detail && entry ? (
            <>
              <div className="native-knowledge-detail-meta">
                <div>
                  <span className="native-knowledge-mono">{entry.code}</span>
                  <Badge tone={entry.state === "PUBLISHED" ? "green" : "amber"}>
                    {knowledgeStateLabel(entry.state)}
                  </Badge>
                  <Badge>{caseTypeLabel(entry.type)}</Badge>
                </div>
                <label>
                  查看版本
                  <select
                    aria-label="查看版本"
                    ref={version}
                    value={entry.id}
                    onChange={(event) => {
                      const next = detail.versions.find(
                        (item) => item.id === event.target.value,
                      );
                      if (next) onVersion(next);
                    }}
                  >
                    {detail.versions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.version} · {knowledgeStateLabel(item.state)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div
                className={
                  "native-knowledge-context" +
                  (detail.warnings.length ? " warning" : "")
                }
              >
                <strong>知识库查阅</strong>
                <p>
                  从任务配置的用例选择器可选用兼容版本；当前查阅不会创建任务。
                </p>
                {detail.warnings.length ? (
                  <ul>
                    {detail.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="native-knowledge-ready">
                    适用路径：{entry.task} · {entry.execution}
                  </p>
                )}
              </div>
              <nav
                className="native-knowledge-section-nav"
                aria-label="用例详情章节"
              >
                {sections.map(([key, name]) => (
                  <a
                    key={key}
                    href={`#knowledge-detail-${key}`}
                    onClick={(event) => goToSection(event, key)}
                  >
                    {name}
                  </a>
                ))}
              </nav>
              <section
                id="knowledge-detail-overview"
                className="native-knowledge-section"
                tabIndex={-1}
                aria-labelledby="knowledge-overview-heading"
              >
                <h3 id="knowledge-overview-heading">适用范围与输入</h3>
                <p>{entry.description}</p>
                <dl className="native-knowledge-facts">
                  {[
                    ["适用任务", entry.task],
                    ["执行方式", entry.execution],
                    ["输入与真值", entry.input],
                    ["维护责任", entry.publisher],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value || "未提供"}</dd>
                    </div>
                  ))}
                </dl>
                <p>{entry.scope}</p>
                <h4>前置条件</h4>
                {entry.prerequisites.length ? (
                  <ul>
                    {entry.prerequisites.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                ) : (
                  <p>前置条件待补充。</p>
                )}
              </section>
              <section
                id="knowledge-detail-steps"
                className="native-knowledge-section"
                tabIndex={-1}
                aria-labelledby="knowledge-steps-heading"
              >
                <h3 id="knowledge-steps-heading">测试步骤</h3>
                <ol className="native-knowledge-steps">
                  {entry.steps.map((text, index) => (
                    <li key={index}>
                      <span aria-hidden="true">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <p>{text}</p>
                    </li>
                  ))}
                </ol>
                <div className="native-knowledge-expect">
                  <strong>预期结果</strong>
                  <p>{entry.expected || "预期结果待补充。"}</p>
                </div>
              </section>
              <section
                id="knowledge-detail-methods"
                className="native-knowledge-section"
                tabIndex={-1}
                aria-labelledby="knowledge-methods-heading"
              >
                <h3 id="knowledge-methods-heading">方法与参数</h3>
                {detail.methods.length ? (
                  detail.methods.map(({ ref, record }) => (
                    <article className="native-knowledge-method" key={ref}>
                      <div>
                        <strong>{record?.name || ref}</strong>
                        {record && <Badge>{record.version}</Badge>}
                        <Button
                          type="link"
                          onClick={() =>
                            showResource({ kind: "method", id: ref })
                          }
                        >
                          查看方法 ↗
                        </Button>
                      </div>
                      <p>
                        {record?.params ||
                          "当前方法定义不可用，未替换为其他方法。"}
                      </p>
                      <small>{record?.order}</small>
                    </article>
                  ))
                ) : (
                  <p>当前没有可执行的方法定义；参数待补充，不生成演示结果。</p>
                )}
              </section>
              <section
                id="knowledge-detail-rules"
                className="native-knowledge-section"
                tabIndex={-1}
                aria-labelledby="knowledge-rules-heading"
              >
                <h3 id="knowledge-rules-heading">判定规则</h3>
                {detail.rule ? (
                  <>
                    <div className="native-knowledge-rule">
                      <div>
                        <small>mAP@0.50</small>
                        <strong>≥ {detail.rule.m.toFixed(2)}</strong>
                      </div>
                      <div>
                        <small>相对基线退化</small>
                        <strong>
                          {detail.rule.decay === null
                            ? "不适用"
                            : `≤ ${detail.rule.decay}%`}
                        </strong>
                      </div>
                      <div>
                        <Badge>
                          {detail.rule.locked
                            ? "源条件锁定"
                            : "允许指定字段覆盖"}
                        </Badge>
                        <p>{detail.rule.id}</p>
                      </div>
                    </div>
                    <p>{detail.rule.note}</p>
                    <p>
                      执行中缺少必要指标时记录“无法判定”；指标与人工复核分别保存。用例版本变化不会自动改变已提交运行。
                    </p>
                    <Button
                      type="link"
                      onClick={() =>
                        showResource({ kind: "rule", id: detail.rule!.id })
                      }
                    >
                      查看规则与权限边界 ↗
                    </Button>
                  </>
                ) : (
                  <div className="native-knowledge-context warning">
                    完整判定口径尚未接入，当前不能选入执行计划。
                    {entry.rule && <p>未找到固定规则：{entry.rule}</p>}
                  </div>
                )}
              </section>
              <section
                id="knowledge-detail-evidence"
                className="native-knowledge-section"
                tabIndex={-1}
                aria-labelledby="knowledge-evidence-heading"
              >
                <h3 id="knowledge-evidence-heading">证据要求</h3>
                <ul className="native-knowledge-evidence">
                  {entry.evidence.map((text) => (
                    <li key={text}>
                      <span aria-hidden="true">◇</span>
                      {text}
                    </li>
                  ))}
                </ul>
                <p>
                  此处定义应保留的材料；真实原件、校验摘要及授权由执行和证据服务提供。
                </p>
              </section>
              <section
                id="knowledge-detail-versions"
                className="native-knowledge-section"
                tabIndex={-1}
                aria-labelledby="knowledge-versions-heading"
              >
                <h3 id="knowledge-versions-heading">版本与来源</h3>
                <div className="native-knowledge-version-note">
                  <strong>
                    {entry.version} · {knowledgeStateLabel(entry.state)}
                  </strong>
                  <p>{entry.change}</p>
                  <small>
                    {entry.publishedAt
                      ? `演示发布日期 ${entry.publishedAt}`
                      : "尚未发布"}
                    {entry.retiredAt ? ` · 停用 ${entry.retiredAt}` : ""}
                  </small>
                </div>
                <div className="native-knowledge-sources">
                  {detail.bases.map(({ ref, record }) => (
                    <Button
                      type="link"
                      key={ref}
                      onClick={() => showResource({ kind: "basis", id: ref })}
                    >
                      {record?.name || ref} ↗
                    </Button>
                  ))}
                </div>
                <p>
                  <strong>法规原文：待补充原文。</strong>
                  当前要求、方法及阈值为演示定义；具体法规名称、条款、版本和适用性待确认。
                </p>
                <Button type="link" onClick={onTrace}>
                  查看追溯链 ↗
                </Button>
                {management && (
                  <details className="native-knowledge-management">
                    <summary>版本维护</summary>
                    {management}
                  </details>
                )}
              </section>
            </>
          ) : (
            <Empty description="用例或指定版本不存在，请关闭后重新选择。" />
          )}
        </div>
      </Drawer>
      {resource && (
        <KnowledgeResourceDialog
          data={data}
          resource={resource}
          onClose={closeResource}
        />
      )}
    </>
  );
}
export function KnowledgeResourceDialog({
  data,
  resource,
  onClose,
}: {
  data: Platform["knowledge"];
  resource: KnowledgeResource;
  onClose: () => void;
}) {
  const method =
    resource.kind === "method"
      ? data.methods.find((item) => item.id === resource.id)
      : undefined;
  const rule =
    resource.kind === "rule"
      ? data.rules.find((item) => item.id === resource.id)
      : undefined;
  const basis =
    resource.kind === "basis"
      ? data.bases.find((item) => item.id === resource.id)
      : undefined;
  const row = method || rule || basis;
  return (
    <Modal
      rootClassName="native-knowledge-resource-modal"
      open
      centered
      width={660}
      title={row?.name || "来源不可用"}
      onCancel={(event) => {
        event.stopPropagation();
        onClose();
      }}
      footer={
        <Button onClick={onClose} autoInsertSpace={false}>
          关闭
        </Button>
      }
    >
      {row ? (
        <>
          <p className="native-knowledge-mono">
            {row.id}
            {"version" in row ? ` / ${row.version}` : ""}
          </p>
          {method && (
            <>
              <p>{method.description}</p>
              <div className="native-knowledge-context">
                <strong>{method.status}</strong>
                <p>{method.params}</p>
                <p>{method.order}</p>
              </div>
            </>
          )}
          {rule && (
            <>
              <p>{rule.note}</p>
              <ul>
                <li>源版本只读，不在任务中直接改写知识库。</li>
                <li>
                  {rule.locked
                    ? "所有角色均不能覆盖该源条件。"
                    : "测试负责人可覆盖允许的 mAP 与退化门槛，需填写修改依据；工程师只读。"}
                </li>
                <li>指标口径、比较方向及方法版本锁定。</li>
              </ul>
            </>
          )}
          {basis && (
            <>
              <p>{basis.description}</p>
              <div className="native-knowledge-context warning">
                <strong>待补充原文</strong>
                <p>
                  当前为演示测试要求。法规名称、版本、条款定位及原文尚未提供；不将示例门槛作为法定值。
                </p>
              </div>
            </>
          )}
        </>
      ) : (
        <Empty description="未找到此来源，未跳转到其他版本。" />
      )}
    </Modal>
  );
}
