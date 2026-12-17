/** Current engineering gateway contract; deliberately separate from the target platform API. */
export type Json =
  null | boolean | number | string | Json[] | { [key: string]: Json };
export interface Bootstrap {
  profile: string;
  engineeringRunExample: { projectId: string; draftId: string };
  executionEnabled: boolean;
  formalExecutionEnabled: boolean;
}
export interface CaseConfig {
  fields: Record<string, string | number | boolean | null>;
  selectedMetrics: string[];
  thresholds: Record<string, number | null>;
  decisionMode: "result-only" | "approved" | "draft";
  metricVersion: string | null;
  templateVersion: string | null;
  overrides?: Record<string, boolean>;
  ruleRef?: string | null;
  levels?: number[];
  note?: string;
}
export interface Draft {
  draftId: string;
  project: string;
  taskId: string | null;
  name: string;
  notes: string;
  revision: number;
  status: "draft" | "archived";
  workflow: string;
  executionMode: string;
  executionPurpose: string;
  model: string | null;
  adapter: string | null;
  selected: string[];
  caseConfigs: Record<string, CaseConfig>;
  dataset: {
    id: string | null;
    mapping?: Record<string, string>;
    [key: string]: Json | undefined;
  } | null;
  repeat: number;
  seed: number;
  step: number;
  updatedAt: string | null;
}
export interface FieldError {
  step: number;
  field: string;
  code: string;
  message: string;
}
export interface InputCheck {
  inputCheckId: string;
  draftId: string;
  revision: number;
  valid: boolean;
  errors: FieldError[];
  fingerprint: string;
  facts: {
    sampleCount?: number;
    groundTruthCount?: number;
    [key: string]: Json | undefined;
  };
  at: string;
}
export interface Preflight {
  valid: boolean;
  fingerprint: string;
  errors: FieldError[];
  plan: Record<string, Json>;
  at: string;
}
export interface ParameterSchema {
  version: string;
  caseId: string;
  taskType: string;
  executionMode: string;
  fields: {
    id: string;
    name: string;
    type: string;
    unit?: string;
    minExclusive?: number;
    min?: number;
    max?: number;
    required?: boolean;
    default?: Json;
  }[];
  blockers: Json[];
  executionSupported: boolean;
}
export interface MetricDefinition {
  id: string;
  name: string;
  unit: string;
  direction: "higher" | "lower";
  comparison: "gte" | "lte";
  range: { min: number; max: number };
  version: string;
  executionSupported: boolean;
  approvedThreshold: number | null;
  description?: string;
}
export interface MetricDefinitions {
  version: string;
  items: MetricDefinition[];
  blockers: Json[];
}
export interface StartBody {
  requestId: string;
  expectedRevision: number;
  preflightFingerprint: string;
}
export interface Receipt {
  requestId: string;
  draftId: string;
  runId: string;
  snapshotId: string;
  snapshotSha256: string;
  draftRevision: number;
  nextDraftRevision: number;
  status: "accepted";
  executionPurpose: "engineering-validation";
  formalAcceptance: false;
}
export interface Metric {
  id: string;
  value: number | null;
  unit: string;
  status: string;
  metadata: {
    version?: string;
    comparison?: string;
    [key: string]: Json | undefined;
  };
}
export interface Artifact {
  role: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  downloadUrl: string;
}
export interface Run {
  runId: string;
  projectId: string;
  draftId: string;
  runNo: number;
  snapshotId: string;
  snapshotSha256: string;
  status: "queued" | "running" | "succeeded" | "failed";
  progress: number;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  executionPurpose: string;
  formalAcceptance: boolean;
  sampleCount: number | null;
  metrics: Metric[];
  artifacts: Artifact[];
  resultSummary: Record<string, Json> | null;
  snapshot: { configuration: Record<string, Json>; [key: string]: Json };
}
export interface History {
  draftId: string;
  items: Run[];
}
export const terminal = (run: Pick<Run, "status">) =>
  run.status === "succeeded" || run.status === "failed";
export const statusLabels: Record<Run["status"], string> = {
  queued: "排队中",
  running: "执行中",
  succeeded: "执行成功",
  failed: "执行失败",
};
export function metricLabel(
  metric: Metric,
  definitions: MetricDefinitions | null,
) {
  return definitions && definitions.version === metric.metadata.version
    ? definitions.items.find(
        (item) =>
          item.id === metric.id && item.version === metric.metadata.version,
      )?.name || metric.id
    : metric.id;
}
export function metricValue(metric: Metric) {
  if (metric.value === null || !Number.isFinite(metric.value)) return "未提供";
  return metric.unit === "ratio"
    ? new Intl.NumberFormat("zh-CN", {
        style: "percent",
        maximumFractionDigits: 2,
      }).format(metric.value)
    : String(metric.value) + (metric.unit ? ` ${metric.unit}` : "");
}
export function artifactPath(runId: string, artifact: Artifact) {
  const prefix = `/api/v1/runs/${encodeURIComponent(runId)}/artifacts/`;
  return artifact.downloadUrl.startsWith(prefix) &&
    !artifact.downloadUrl.includes("..")
    ? artifact.downloadUrl
    : null;
}
