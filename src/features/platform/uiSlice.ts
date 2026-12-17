import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { Role, TaskDraft } from "./types";
import { restoreUI } from "./uiPersistence";
interface PlatformUI {
  role: Role;
  project: string;
  drafts: Record<
    string,
    { value: TaskDraft; step: number; savedAt: string; dirty: boolean }
  >;
  filterViews: Record<string, Record<string, string>>;
  recentProjects: string[];
  notificationCount: number;
}
const restored = restoreUI();
const initialState: PlatformUI = {
  role: "lead",
  project: "",
  drafts: (restored?.drafts as PlatformUI["drafts"]) || {},
  filterViews: restored?.filterViews || {},
  recentProjects: restored?.recentProjects || [],
  notificationCount: 0,
};
const slice = createSlice({
  name: "platformUI",
  initialState,
  reducers: {
    setRole(s, a: PayloadAction<Role>) {
      s.role = a.payload;
    },
    setProject(s, a: PayloadAction<string>) {
      s.project = a.payload;
      s.recentProjects = [
        a.payload,
        ...s.recentProjects.filter((id) => id !== a.payload),
      ].slice(0, 5);
    },
    rememberDraft(
      s,
      a: PayloadAction<{
        id: string;
        value: TaskDraft;
        step: number;
        dirty: boolean;
      }>,
    ) {
      s.drafts[a.payload.id] = {
        value: a.payload.value,
        step: a.payload.step,
        dirty: a.payload.dirty,
        savedAt: new Date().toISOString(),
      };
    },
    forgetDraft(s, a: PayloadAction<string>) {
      delete s.drafts[a.payload];
    },
    saveFilter(
      s,
      a: PayloadAction<{ key: string; value: Record<string, string> }>,
    ) {
      s.filterViews[a.payload.key] = a.payload.value;
    },
  },
});
export const { setRole, setProject, rememberDraft, forgetDraft, saveFilter } =
  slice.actions;
export default slice.reducer;
