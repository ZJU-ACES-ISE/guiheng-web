import { App } from "antd";
import { useAppSelector } from "@/app/hooks";
import { useGetWorkspaceQuery, useExecuteCommandMutation } from "./platformApi";
import { isDemo, roleLabels, type Role } from "./types";
import type { CommandResult } from "./types";
export function errorMessage(error: unknown): string {
  if (typeof error === "object" && error) {
    if (
      "data" in error &&
      typeof error.data === "object" &&
      error.data &&
      "message" in error.data
    )
      return String(error.data.message);
    if ("error" in error) return String(error.error);
    if ("message" in error) return String(error.message);
  }
  return "请求失败，请重试";
}
export function usePlatform() {
  const role = useAppSelector((s) =>
    isDemo
      ? s.platformUI.role
      : s.auth.user?.role && Object.hasOwn(roleLabels, s.auth.user.role)
        ? (s.auth.user.role as Role)
        : "viewer",
  );
  const query = useGetWorkspaceQuery(
    { role },
    { refetchOnFocus: true, refetchOnReconnect: true },
  );
  const [send, status] = useExecuteCommandMutation();
  const { message } = App.useApp();
  async function execute(
    type: string,
    entityId: string,
    project: string,
    payload: Record<string, unknown> = {},
  ): Promise<CommandResult | null> {
    if (!query.data) {
      message.error("数据尚未加载");
      return null;
    }
    try {
      return await send({
        type,
        entityId,
        project,
        payload,
        role,
        expectedRevision: query.data.revision,
        idempotencyKey: crypto.randomUUID(),
      }).unwrap();
    } catch (error) {
      message.error(errorMessage(error));
      return null;
    }
  }
  return { ...query, role, execute, busy: status.isLoading };
}
