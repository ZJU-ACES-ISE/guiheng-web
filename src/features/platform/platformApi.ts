import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";
import { getWorkspaceRequest, executeCommandRequest } from "@/api/client";
import { readDemo, executeDemo, DomainError } from "./demoRepository";
import {
  isDemo,
  type Platform,
  type Command,
  type CommandResult,
  type Role,
} from "./types";
const serviceQuery = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_API_BASE_URL || "/api/v1",
  credentials: "include",
  timeout: 15000,
});
const baseQuery: BaseQueryFn<
  FetchArgs & { demoRole?: Role },
  unknown,
  FetchBaseQueryError
> = async (args, api, extra) => {
  if (!isDemo) return serviceQuery(args, api, extra);
  if (api.signal.aborted)
    return { error: { status: "CUSTOM_ERROR", error: "请求已取消" } };
  try {
    return {
      data:
        args.method === "POST"
          ? executeDemo(args.body as Command, args.demoRole || "viewer")
          : readDemo(),
    };
  } catch (error) {
    return {
      error: {
        status: error instanceof DomainError ? error.code : 500,
        data: {
          code: String(error instanceof DomainError ? error.code : 500),
          message: error instanceof Error ? error.message : "读取失败",
          details: [],
          trace_id: crypto.randomUUID(),
        },
      },
    };
  }
};
export const platformApi = createApi({
  reducerPath: "platformApi",
  baseQuery,
  tagTypes: ["Workspace"],
  endpoints: (builder) => ({
    getWorkspace: builder.query<Platform, { role: Role; project?: string }>({
      query: ({ role, project }) => ({
        ...getWorkspaceRequest(project),
        demoRole: role,
      }),
      providesTags: ["Workspace"],
      keepUnusedDataFor: 60,
    }),
    executeCommand: builder.mutation<CommandResult, Command & { role: Role }>({
      query: ({ role, ...body }) => ({
        ...executeCommandRequest(body),
        demoRole: role,
      }),
      invalidatesTags: (_result, error) => (error ? [] : ["Workspace"]),
    }),
  }),
});
export const { useGetWorkspaceQuery, useExecuteCommandMutation } = platformApi;
