import type { components } from "@/api/generated/schema";
export type Schema = components["schemas"];
export type Platform = Schema["PlatformSnapshot"];
export type Project = Schema["Project"];
export type Task = Schema["Task"];
export type TaskDraft = Schema["TaskDraft"];
export type CaseConfig = Schema["CaseConfig"];
export type Run = Schema["Run"];
export type RunSnapshot = Schema["RunSnapshot"];
export type UnitResult = Schema["UnitResult"];
export type Review = Schema["Review"];
export type ResultSnapshot = Schema["ResultSnapshot"];
export type Report = Schema["Report"];
export type Model = Schema["Model"];
export type ModelVersion = Schema["ModelVersion"];
export type ModelRevision = Schema["ModelRevision"];
export type Manifest = Schema["Manifest"];
export type KnowledgeEntry = Schema["KnowledgeEntry"];
export type Command = Schema["Command"];
export type CommandResult = Schema["CommandResult"];
export type Role = "lead" | "engineer" | "reviewer" | "viewer" | "admin";
export type Permission =
  | "read"
  | "project.write"
  | "task.write"
  | "run.control"
  | "review.write"
  | "report.export"
  | "knowledge.publish"
  | "system.write";
export const roleLabels: Record<Role, string> = {
  lead: "测试负责人 A",
  engineer: "测试工程师 B",
  reviewer: "复核人员 E",
  viewer: "只读查看者 C",
  admin: "平台管理员 D",
};
export const isDemo =
  import.meta.env.VITE_DATA_MODE === "demo" ||
  (import.meta.env.DEV && !import.meta.env.VITE_DATA_MODE);
