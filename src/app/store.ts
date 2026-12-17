import { configureStore } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";
import authReducer from "@/features/auth/authSlice";
import projectsReducer from "@/features/projects/projectsSlice";
import projectDetailReducer from "@/features/projectDetail/projectDetailSlice";
import knowledgeReducer from "@/features/knowledge/knowledgeSlice";
import notificationsReducer from "@/features/notifications/notificationsSlice";
import { persistUI } from "@/features/platform/uiPersistence";
import platformUIReducer from "@/features/platform/uiSlice";
import { platformApi } from "@/features/platform/platformApi";
import { authApi } from "@/features/auth/authApi";

export const store = configureStore({
  reducer: {
    auth: authReducer,
    platformUI: platformUIReducer,
    [platformApi.reducerPath]: platformApi.reducer,
    projects: projectsReducer,
    projectDetail: projectDetailReducer,
    knowledge: knowledgeReducer,
    notifications: notificationsReducer,
    [authApi.reducerPath]: authApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(authApi.middleware, platformApi.middleware),
});

setupListeners(store.dispatch);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

window.addEventListener("storage", (event) => {
  if (event.key?.startsWith("reggauge-native-"))
    store.dispatch(platformApi.util.invalidateTags(["Workspace"]));
});

let previousUI = store.getState().platformUI;
store.subscribe(() => {
  const value = store.getState().platformUI;
  if (value === previousUI) return;
  previousUI = value;
  const drafts = Object.fromEntries(
    Object.entries(value.drafts).filter(([, draft]) => !draft.value.submitted),
  );
  if (
    !persistUI({
      drafts,
      filterViews: value.filterViews,
      recentProjects: value.recentProjects,
    })
  )
    window.dispatchEvent(new Event("reggauge-storage-error"));
});
