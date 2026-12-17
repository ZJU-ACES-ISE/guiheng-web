import type {
  Artifact,
  Bootstrap,
  CaseConfig,
  Draft,
  History,
  InputCheck,
  MetricDefinitions,
  ParameterSchema,
  Preflight,
  Receipt,
  Run,
  StartBody,
} from "./types";
import { artifactPath } from "./types";

export class GatewayError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public traceId?: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
  headers?: Record<string, string>,
): Promise<T> {
  const timeout = AbortSignal.timeout(45_000);
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: "include",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new GatewayError(
      0,
      "CONNECTION_UNKNOWN",
      "连接中断或请求超时，提交结果尚未确认。请先核对服务器记录，再重试原请求。",
    );
  }
  const raw = await response.text();
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : undefined;
  } catch {
    throw new GatewayError(
      response.status,
      "INVALID_RESPONSE",
      "服务返回了无法解析的响应，请检查联调代理。",
    );
  }
  if (!response.ok) {
    const error = data as
      | {
          code?: string;
          message?: string;
          traceId?: string;
          details?: unknown;
          detail?: unknown;
        }
      | undefined;
    throw new GatewayError(
      response.status,
      error?.code || `HTTP_${response.status}`,
      error?.message || `请求失败（${response.status}）`,
      error?.traceId,
      error?.details ?? error?.detail,
    );
  }
  return data as T;
}

export async function fetchArtifact(
  runId: string,
  artifact: Artifact,
): Promise<Blob> {
  const path = artifactPath(runId, artifact);
  if (!path) throw new Error("该文件不属于当前运行。");
  const response = await fetch(path, {
    credentials: "include",
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as {
      code?: string;
      message?: string;
      traceId?: string;
    };
    throw new GatewayError(
      response.status,
      error.code || `HTTP_${response.status}`,
      error.message || "诊断文件下载失败。",
      error.traceId,
    );
  }
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (
    bytes.byteLength !== artifact.sizeBytes ||
    sha256 !== artifact.sha256.toLowerCase()
  )
    throw new Error(
      "下载文件的大小或 SHA-256 与本次运行记录不一致，请重新读取运行后核对。",
    );
  return new Blob([bytes], { type: artifact.mimeType });
}
const draftPath = (id: string) => `/api/v1/drafts/${encodeURIComponent(id)}`;
export const gateway = {
  bootstrap: () => request<Bootstrap>("/integration/bootstrap"),
  session: (accessKey: string, profile: "owner" | "viewer") =>
    request<unknown>("/integration/session", "POST", { accessKey, profile }),
  logout: () => request<void>("/integration/session", "DELETE"),
  draft: (id: string) => request<Draft>(draftPath(id)),
  // Only explicitly edited fields are writable. Never send a cached whole Draft.
  save: (
    id: string,
    expectedRevision: number,
    values: { name: string; notes: string },
  ) => request<Draft>(draftPath(id), "PATCH", { expectedRevision, ...values }),
  saveCase: (
    id: string,
    caseId: string,
    expectedRevision: number,
    config: CaseConfig,
  ) =>
    request<Draft>(
      `${draftPath(id)}/cases/${encodeURIComponent(caseId)}`,
      "PUT",
      {
        expectedRevision,
        fields: config.fields,
        selectedMetrics: config.selectedMetrics,
        thresholds: config.thresholds,
        decisionMode: config.decisionMode,
        metricVersion: config.metricVersion,
        templateVersion: config.templateVersion,
        ...(config.overrides ? { overrides: config.overrides } : {}),
        ...(config.ruleRef ? { ruleRef: config.ruleRef } : {}),
        ...(config.levels ? { levels: config.levels } : {}),
        ...(config.note === undefined ? {} : { note: config.note }),
      },
    ),
  inputCheck: (id: string, expectedRevision: number) =>
    request<InputCheck>(`${draftPath(id)}/input-checks`, "POST", {
      expectedRevision,
    }),
  latestInput: (id: string) =>
    request<InputCheck>(`${draftPath(id)}/input-checks/latest`),
  parameters: (
    caseId: string,
    taskType = "detection2d",
    executionMode = "dataset",
  ) =>
    request<ParameterSchema>(
      `/api/v1/case-catalog/${encodeURIComponent(caseId)}/parameter-schema?${new URLSearchParams({ taskType, executionMode })}`,
    ),
  metrics: (caseId: string, taskType = "detection2d") =>
    request<MetricDefinitions>(
      `/api/v1/metric-definitions?${new URLSearchParams({ taskType, caseId })}`,
    ),
  preflight: (id: string, expectedRevision: number) =>
    request<Preflight>(`${draftPath(id)}/preflight`, "POST", {
      expectedRevision,
    }),
  start: (id: string, body: StartBody) =>
    request<Receipt>(`${draftPath(id)}/runs`, "POST", body),
  receipt: (requestId: string) =>
    request<Receipt>(`/api/v1/commands/${encodeURIComponent(requestId)}`),
  run: (id: string, signal?: AbortSignal) =>
    request<Run>(
      `/api/v1/runs/${encodeURIComponent(id)}`,
      "GET",
      undefined,
      signal,
    ),
  history: (id: string) => request<History>(`${draftPath(id)}/runs`),
};

export function errorMessage(error: unknown) {
  if (!(error instanceof GatewayError))
    return error instanceof Error ? error.message : String(error);
  const details = error.details ? ` · ${JSON.stringify(error.details)}` : "";
  return `${error.message}（${error.code}${error.traceId ? ` · traceId: ${error.traceId}` : ""}）${details}`;
}
