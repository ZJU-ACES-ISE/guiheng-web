import { useRef, useState } from "react";
import { Button, Empty } from "antd";
import { Command } from "@phosphor-icons/react";
import type { Platform } from "@/features/platform/types";
import { KnowledgeResourceDialog } from "./KnowledgeCaseDetailDrawer";

export function KnowledgeMethodCards({
  data,
}: {
  data: Platform["knowledge"];
}) {
  const [methodId, setMethodId] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  return (
    <>
      <section className="native-method-grid" aria-label="测试方法">
        {data.methods.map((method) => (
          <article className="native-method-card" key={method.id}>
            <span className="native-method-icon" aria-hidden="true">
              <Command size={16} />
            </span>
            <h2>{method.name}</h2>
            <p className="native-method-version">
              {method.id} / {method.version}
            </p>
            <span
              className={
                "native-method-status" +
                (method.status === "可配置" ? " configurable" : "")
              }
            >
              <span aria-hidden="true" />
              {method.status}
            </span>
            <p className="native-method-description">{method.description}</p>
            <Button
              onClick={(event) => {
                opener.current = event.currentTarget;
                setMethodId(method.id);
              }}
            >
              查看方法参数 ↗
            </Button>
          </article>
        ))}
        {!data.methods.length && <Empty description="暂无测试方法" />}
      </section>
      <p className="native-method-footnote">
        当前为任务流程演示内容，与 EU AI Act 分类中的待完善表格分别展示。
        已发布版本保持只读，任务、运行及报告按所选版本留存。
      </p>
      {methodId && (
        <KnowledgeResourceDialog
          data={data}
          resource={{ kind: "method", id: methodId }}
          onClose={() => {
            setMethodId(null);
            requestAnimationFrame(() =>
              opener.current?.focus({ preventScroll: true }),
            );
          }}
        />
      )}
    </>
  );
}
