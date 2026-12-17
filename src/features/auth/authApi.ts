import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { AuthUser } from "./authSlice";
export interface LoginRequest {
  email: string;
  password: string;
  remember?: boolean;
}
export interface RegisterRequest extends LoginRequest {
  name: string;
}
export interface AuthResponse {
  user: AuthUser;
}
export interface AccountSession {
  authenticated: boolean;
  user: AuthUser | null;
  permissions: string[];
  activeProjectId: string | null;
  projectCreateDefaults: Record<string, string> | null;
}
export const authApi = createApi({
  reducerPath: "authApi",
  tagTypes: ["Session"],
  baseQuery: fetchBaseQuery({
    baseUrl: import.meta.env.VITE_API_BASE_URL || "/api/v1",
    credentials: "include",
    timeout: 15000,
  }),
  endpoints: (builder) => ({
    login: builder.mutation<AuthResponse, LoginRequest>({
      query: (body) => ({ url: "auth/login", method: "POST", body }),
      invalidatesTags: (_result, error) => error ? [] : ["Session"],
    }),
    register: builder.mutation<AuthResponse, RegisterRequest>({
      query: (body) => ({ url: "auth/register", method: "POST", body }),
      invalidatesTags: (_result, error) => error ? [] : ["Session"],
    }),
    session: builder.query<AccountSession, void>({
      query: () => "auth/session",
      providesTags: ["Session"],
      keepUnusedDataFor: 0,
    }),
    logout: builder.mutation<void, void>({
      query: () => ({ url: "auth/logout", method: "POST" }),
      invalidatesTags: (_result, error) => error ? [] : ["Session"],
    }),
  }),
});
export const { useLoginMutation, useRegisterMutation, useSessionQuery, useLogoutMutation } = authApi;
