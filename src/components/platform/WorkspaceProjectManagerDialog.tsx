import { useEffect, useRef, useState } from "react";
import { Alert, App, Button, Modal, Table, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { X } from "@phosphor-icons/react";
import { usePlatform } from "@/features/platform/usePlatform";
import { can, clone } from "@/features/platform/rules";
import { formatTime } from "@/features/platform/time";
import type { Project } from "@/features/platform/types";
import { PageState } from "./feedback";

export function WorkspaceProjectManagerDialog({
  onClose,
  onView,
  onDeleted,
}: {
  onClose: () => void;
  onView: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const { data, isLoading, error, refetch, execute, role, busy } =
    usePlatform();
  const { message } = App.useApp();
  const [removing, setRemoving] = useState<Project | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const submitting = useRef(false);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const locked = saving || busy;
  const demo = data?.mode === "demo";
  const projects = (data?.projects || []).filter(
    (p) => p.status !== "ARCHIVED",
  );
  useEffect(() => {
    const background = document.querySelector<HTMLElement>("[data-native-ui]");
    if (!background) return;
    const previous = background.inert;
    background.inert = true;
    return () => {
      background.inert = previous;
    };
  }, []);
  function close() {
    if (submitting.current) return;
    onClose();
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    });
  }
  function cancelRemoval() {
    setRemoving(null);
    setSaveError("");
  }
  async function remove() {
    if (
      !removing ||
      !demo ||
      locked ||
      submitting.current ||
      !can(role, "project.write")
    )
      return;
    submitting.current = true;
    setSaving(true);
    setSaveError("");
    const project = clone(removing);
    try {
      const result = await execute("project.delete", project.id, project.id);
      if (!result) {
        setSaveError("项目未删除，原记录已保留，请根据提示重试。");
        return;
      }
      message.success("项目已删除");
      cancelRemoval();
      onDeleted(project.id);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  const columns: ColumnsType<Project> = [
    {
      title: "测试项目",
      key: "project",
      width: "23%",
      render: (_, p) => (
        <>
          <strong>{p.name}</strong>
          <span className="native-project-manager-sub mono">{p.id}</span>
        </>
      ),
    },
    {
      title: "负责人 / 成员",
      key: "members",
      width: "31%",
      render: (_, p) => (
        <>
          {p.owner}
          <span className="native-project-manager-sub">
            {p.members.join("、") || "—"}
          </span>
        </>
      ),
    },
    {
      title: "创建时间",
      key: "created",
      width: "23%",
      render: (_, p) => formatTime(p.createdAt, "YYYY/MM/DD HH:mm:ss"),
    },
    {
      title: "操作",
      key: "actions",
      width: "23%",
      render: (_, p) => (
        <div className="native-project-manager-actions">
          <Button
            type="link"
            size="small"
            onClick={() => {
              onClose();
              onView(p.id);
            }}
          >
            查看项目
          </Button>
          <Tooltip title={!demo ? "当前服务未提供项目删除功能" : undefined}>
            <Button
              danger
              size="small"
              disabled={!demo || !can(role, "project.write") || locked}
              onClick={() => {
                setSaveError("");
                setRemoving(p);
              }}
            >
              删除项目
            </Button>
          </Tooltip>
        </div>
      ),
    },
  ];
  const tasks =
    data?.tasks.filter((t) => t.draft.project === removing?.id) || [];
  return (
    <Modal
      open
      centered
      width={840}
      rootClassName="native-workspace-create-dialog native-project-manager-dialog"
      title={
        <div>
          <p>测试配置详情</p>
          <h2>{removing ? "确认删除项目" : "项目管理"}</h2>
        </div>
      }
      closeIcon={<X size={18} aria-hidden="true" />}
      closable={!locked}
      maskClosable={!locked}
      keyboard={!locked}
      onCancel={close}
      footer={
        removing ? (
          <>
            <Button
              autoInsertSpace={false}
              disabled={locked}
              onClick={cancelRemoval}
            >
              取消
            </Button>
            <Button
              danger
              loading={locked}
              disabled={!demo || !can(role, "project.write")}
              onClick={() => void remove()}
            >
              确认删除项目
            </Button>
          </>
        ) : (
          <Button autoInsertSpace={false} onClick={close}>
            关闭
          </Button>
        )
      }
    >
      <PageState loading={isLoading} error={error} retry={refetch}>
        {removing ? (
          <>
            <p>
              确定删除“<strong>{removing.name}</strong>”吗？
            </p>
            <div className="native-project-removal-summary">
              <span>
                模型档案{" "}
                <strong>
                  {data?.models.filter((m) => m.project === removing.id)
                    .length || 0}
                </strong>
              </span>
              <span>
                测试配置 <strong>{tasks.length}</strong>
              </span>
              <span>
                运行记录{" "}
                <strong>
                  {tasks.reduce((sum, t) => sum + t.runs.length, 0)}
                </strong>
              </span>
            </div>
            <p className="native-project-manager-description">
              上述本机演示数据和关联报告会同时删除，且不可恢复。
            </p>
            {saveError && <Alert type="error" showIcon message={saveError} />}
          </>
        ) : (
          <>
            <p className="native-project-manager-description">
              项目用于归集模型契约、测试配置和运行记录。
              {demo && "删除项目会清理本机演示数据，不能恢复。"}
            </p>
            <Table<Project>
              className="native-project-manager-table"
              dataSource={projects}
              columns={columns}
              rowKey="id"
              pagination={false}
              scroll={{ x: 760 }}
              locale={{
                emptyText: "暂无项目，可在工作台新建测试配置时创建项目。",
              }}
            />
          </>
        )}
      </PageState>
    </Modal>
  );
}
