import { Alert, Button, Empty, Result, Skeleton } from "antd";
import { useEffect, useState, type ReactNode } from "react";
import { errorMessage } from "@/features/platform/usePlatform";
export function EmptyState({
  description = "暂无数据",
  action,
}: {
  description?: string;
  action?: ReactNode;
}) {
  return (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={description}>
      {action}
    </Empty>
  );
}
export function ErrorState({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const code =
    typeof error === "object" && error && "status" in error
      ? String(error.status)
      : "";
  return (
    <Result
      status={code === "403" ? "403" : "error"}
      title={code === "403" ? "当前账号没有访问权限" : "页面加载失败"}
      subTitle={errorMessage(error)}
      extra={
        <Button type="primary" onClick={onRetry}>
          重新加载
        </Button>
      }
    />
  );
}
export function PageState({
  loading,
  error,
  retry,
  children,
}: {
  loading: boolean;
  error?: unknown;
  retry: () => void;
  children: ReactNode;
}) {
  return loading ? (
    <section
      className="panel native-loading"
      role="status"
      aria-label="正在加载页面"
    >
      <Skeleton active paragraph={{ rows: 8 }} />
    </section>
  ) : error ? (
    <ErrorState error={error} onRetry={retry} />
  ) : (
    <>{children}</>
  );
}
export function OfflineNotice() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline ? (
    <Alert
      type="warning"
      showIcon
      message="当前处于离线状态"
      description="已加载内容可继续查看；服务端操作须连接恢复后重试。"
    />
  ) : null;
}

export function StorageNotice() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const fail = () => setFailed(true);
    window.addEventListener("reggauge-storage-error", fail);
    return () => window.removeEventListener("reggauge-storage-error", fail);
  }, []);
  return failed ? (
    <Alert
      type="warning"
      message="浏览器无法保存跨页草稿，请使用“保存草稿”并确认成功后离开。"
    />
  ) : null;
}
