import { createBrowserRouter, Navigate, Outlet, useLocation } from "react-router";
import { AuthPage } from "@/pages/auth/AuthPage";
import { prototypePages } from "@/pages/prototype/routes";
import { useSessionQuery } from "@/features/auth/authApi";

/** 登录态路由守卫：未登录访问业务页一律回登录页 */
function RequireAuth() {
  const { data, error, isLoading, refetch } = useSessionQuery();
  const location = useLocation();
  if (isLoading) return <p role="status">正在读取会话…</p>;
  if (error && !("status" in error && error.status === 401)) {
    return <div role="alert">暂时无法读取会话。 <button onClick={refetch}>重试</button></div>;
  }
  if (error || !data?.authenticated || !data.user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search + location.hash }}
      />
    );
  }
  return <Outlet context={data} />;
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Navigate to="/workspace" replace />,
  },
  {
    path: "/login",
    element: <AuthPage />,
  },
  {
    element: <RequireAuth />,
    children: [
      {
        lazy: async () => ({ Component: (await import("@/pages/prototype/ServicePage")).ServicePage }),
        children: Object.keys(prototypePages).map((path) => ({ path, element: null })),
      },
      {
        path: "/workspace/:projectId",
        lazy: async () => ({ Component: (await import("@/pages/project/ProjectDetailPage")).ProjectDetailPage }),
        children: [
          { index: true, element: <Navigate to="basic" replace /> },
          { path: "basic", lazy: async () => ({ Component: (await import("@/pages/project/sections/BasicInfoSection")).BasicInfoSection }) },
          { path: "models", lazy: async () => ({ Component: (await import("@/pages/project/sections/ModelsSection")).ModelsSection }) },
          { path: "execution", lazy: async () => ({ Component: (await import("@/pages/project/sections/ExecutionSection")).ExecutionSection }) },
          { path: "reports", lazy: async () => ({ Component: (await import("@/pages/project/sections/ReportsSection")).ReportsSection }) },
        ],
      },
      {
        path: "/workspace/:projectId/execution/:taskId/case/:caseId",
        lazy: async () => ({ Component: (await import("@/pages/case/CaseDetailPage")).CaseDetailPage }),
        children: [
          { index: true, element: <Navigate to="content" replace /> },
          { path: "content", lazy: async () => ({ Component: (await import("@/pages/case/sections/ContentSection")).ContentSection }) },
          { path: "inference", lazy: async () => ({ Component: (await import("@/pages/case/sections/InferenceSection")).InferenceSection }) },
          { path: "simulation", lazy: async () => ({ Component: (await import("@/pages/case/sections/SimulationSection")).SimulationSection }) },
        ],
      },
      { path: "/knowledge/:libId", lazy: async () => ({ Component: (await import("@/pages/knowledge/KnowledgeLibPage")).KnowledgeLibPage }) },
    ],
  },
  {
    path: "*",
    element: <Navigate to="/workspace" replace />,
  },
]);
