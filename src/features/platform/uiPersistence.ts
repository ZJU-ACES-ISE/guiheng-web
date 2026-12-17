import { z } from "zod";
const key = "reggauge-ui-drafts-v1";
// Drafts are application configuration only; credentials and model output are never persisted.
const draft = z
  .object({
    taskId: z.string(),
    draftId: z.string(),
    project: z.string(),
    name: z.string(),
    selected: z.array(z.string()),
    caseConfigs: z.record(z.unknown()),
    submitted: z.null(),
    model: z.string(),
    adapter: z.string(),
  })
  .passthrough();
const saved = z.object({
  drafts: z.record(
    z.object({
      value: draft,
      step: z.number().int().min(0).max(4),
      savedAt: z.string(),
      dirty: z.boolean(),
    }),
  ),
  filterViews: z.record(z.record(z.string())),
  recentProjects: z.array(z.string()),
});
export function restoreUI() {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const result = saved.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
export function persistUI(value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
