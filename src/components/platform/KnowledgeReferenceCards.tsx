import { useRef, useState } from "react";
import { Button, Empty } from "antd";
import { Article } from "@phosphor-icons/react";
import type { Platform } from "@/features/platform/types";
import type { KnowledgeResource } from "@/features/platform/knowledgeDetail";
import { KnowledgeResourceDialog } from "./KnowledgeCaseDetailDrawer";

export function KnowledgeReferenceCards({
  data,
  kind,
}: {
  data: Platform["knowledge"];
  kind: "rule" | "basis";
}) {
  const [resource, setResource] = useState<KnowledgeResource | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  function open(id: string, button: HTMLElement) {
    opener.current = button;
    setResource({ kind, id });
  }
  return (
    <>
      {kind === "rule" ? (
        <section className="native-rule-list" aria-label="判定规则">
          {data.rules.map((rule) => (
            <article className="native-rule-card" key={rule.id}>
              <div className="native-rule-identity">
                <h2>{rule.name}</h2>
                <p>
                  {rule.id} / {rule.version}
                </p>
              </div>
              <div className="native-rule-summary">
                <p>{rule.note}</p>
                <small>
                  {rule.locked
                    ? "源条件锁定"
                    : "允许项可由负责人在任务中覆盖，必须记录依据"}
                </small>
              </div>
              <Button onClick={(event) => open(rule.id, event.currentTarget)}>
                规则详情 ↗
              </Button>
            </article>
          ))}
          {!data.rules.length && <Empty description="暂无判定规则" />}
        </section>
      ) : (
        <section
          className="native-method-grid native-requirement-grid"
          aria-label="法规与要求"
        >
          {data.bases.map((basis) => (
            <article
              className="native-method-card native-requirement-card"
              key={basis.id}
            >
              <span className="native-method-icon" aria-hidden="true">
                <Article size={16} />
              </span>
              <h2>{basis.name}</h2>
              <p className="native-method-version">{basis.id}</p>
              <span className="native-method-status">
                <span aria-hidden="true" />
                待补充原文
              </span>
              <p className="native-method-description">{basis.description}</p>
              <Button onClick={(event) => open(basis.id, event.currentTarget)}>
                查看来源要求 ↗
              </Button>
            </article>
          ))}
          {!data.bases.length && <Empty description="暂无法规与要求" />}
        </section>
      )}
      <p className="native-method-footnote">
        当前为任务流程演示内容，与 EU AI Act 分类中的待完善表格分别展示。
        已发布版本保持只读，任务、运行及报告按所选版本留存。
      </p>
      {resource && (
        <KnowledgeResourceDialog
          data={data}
          resource={resource}
          onClose={() => {
            setResource(null);
            requestAnimationFrame(() =>
              opener.current?.focus({ preventScroll: true }),
            );
          }}
        />
      )}
    </>
  );
}
