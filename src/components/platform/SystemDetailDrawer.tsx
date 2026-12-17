import { Fragment } from "react";
import { Button, Drawer, Empty, Tag } from "antd";
import { X } from "@phosphor-icons/react";
import type { SystemDetail } from "@/features/platform/systemDetails";

export function SystemDetailDrawer({
  open,
  detail,
  onClose,
  onAfterClose,
}: {
  open: boolean;
  detail: SystemDetail | null;
  onClose: () => void;
  onAfterClose?: () => void;
}) {
  return (
    <Drawer
      rootClassName="native-system-detail-drawer"
      width={650}
      open={open}
      onClose={onClose}
      afterOpenChange={(visible) => {
        if (visible) {
          // Ant Drawer owns this scroll container and does not expose body HTML props.
          const body = document.querySelector<HTMLElement>(
            ".native-system-detail-drawer .ant-drawer-body",
          );
          body?.setAttribute("tabindex", "0");
          body?.setAttribute("role", "region");
          body?.setAttribute("aria-label", "详情内容");
        } else onAfterClose?.();
      }}
      destroyOnHidden
      closeIcon={<X size={18} aria-hidden="true" />}
      title={
        <div className="native-system-detail-title">
          <small>{detail?.hint || "系统管理"}</small>
          <h2>{detail?.title || "详情不可用"}</h2>
        </div>
      }
      footer={
        <div className="native-system-detail-footer">
          <span>只读详情</span>
          <Button autoInsertSpace={false} onClick={onClose}>
            关闭
          </Button>
        </div>
      }
    >
      {detail ? (
        <>
          <div className="native-system-detail-status">
            <Tag
              bordered={false}
              className={"native-system-detail-badge " + detail.status.tone}
            >
              <span aria-hidden="true" />
              {detail.status.label}
            </Tag>
            <p>{detail.description}</p>
          </div>
          {detail.sections.map((section) => (
            <section className="native-system-detail-block" key={section.title}>
              <h3>{section.title}</h3>
              <dl
                className={
                  section.comparison
                    ? "native-system-detail-comparison"
                    : "native-system-detail-list"
                }
              >
                {section.entries.map(([label, value]) =>
                  section.comparison ? (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ) : (
                    <Fragment key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </Fragment>
                  ),
                )}
              </dl>
            </section>
          ))}
          <p className="native-system-detail-note">{detail.note}</p>
        </>
      ) : (
        <Empty description="当前记录已不可用，请关闭后刷新列表。" />
      )}
    </Drawer>
  );
}
