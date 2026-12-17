import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { redact } from "./rules";
export const eventSchema = z.object({
  event_id: z.string(),
  task_id: z.string(),
  run_id: z.string(),
  attempt_id: z.string(),
  sequence: z.number().int().nonnegative(),
  event_type: z.string(),
  occurred_at: z.string().datetime({ offset: true }),
  node_id: z.string().optional(),
  level: z.string().default("info"),
  progress: z.number().min(0).max(1).optional(),
  payload: z.record(z.unknown()),
  schema_version: z.literal("1.0"),
});
export type ExecutionEvent = z.infer<typeof eventSchema>;
/** Cursor ordering and event IDs are scoped to one run, including after reconnect. */
export function eventBuffer(runId: string) {
  let cursor = 0;
  const seen = new Set<string>();
  return {
    get cursor() {
      return cursor;
    },
    accept(value: unknown) {
      const parsed = eventSchema.safeParse(value);
      if (
        !parsed.success ||
        parsed.data.run_id !== runId ||
        seen.has(parsed.data.event_id) ||
        parsed.data.sequence <= cursor
      )
        return null;
      cursor = parsed.data.sequence;
      seen.add(parsed.data.event_id);
      if (seen.size > 5000) seen.delete(seen.values().next().value!);
      return parsed.data;
    },
  };
}
export function useExecutionEvents(
  runId: string,
  enabled: boolean,
  onChange: () => unknown,
) {
  const [records, setRecords] = useState<ExecutionEvent[]>([]),
    [state, setState] = useState("未连接"),
    [cursor, setCursor] = useState(0),
    [retry, setRetry] = useState(0),
    callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    setRecords([]);
    setCursor(0);
    if (!enabled) {
      setState("演示记录");
      return;
    }
    let stopped = false,
      socket: WebSocket | undefined,
      timer: ReturnType<typeof setTimeout> | undefined,
      refresh: ReturnType<typeof setTimeout> | undefined,
      attempt = 0;
    const abort = new AbortController(),
      buffer = eventBuffer(runId),
      base = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(
        /\/$/,
        "",
      );
    const receive = (value: unknown) => {
      const event = buffer.accept(value);
      if (!event) return;
      setCursor(buffer.cursor);
      setRecords((old) => [...old, event].slice(-1000));
      if (!refresh)
        refresh = setTimeout(() => {
          refresh = undefined;
          callback.current();
        }, 750);
    };
    const connect = async () => {
      if (stopped) return;
      setState(attempt ? "正在重连并补拉" : "正在连接");
      try {
        // Backfill is authoritative and ordered before subscribing from the latest cursor.
        let more = true;
        while (more && !stopped) {
          const url = new URL(
            base + "/runs/" + encodeURIComponent(runId) + "/events",
            location.origin,
          );
          url.searchParams.set("after", String(buffer.cursor));
          url.searchParams.set("page_size", "500");
          const response = await fetch(url, {
            credentials: "include",
            signal: abort.signal,
          });
          if (!response.ok) throw new Error("事件接口 " + response.status);
          const body = (await response.json()) as {
            items: unknown[];
            has_more?: boolean;
          };
          if (!Array.isArray(body.items)) throw new Error("事件响应格式错误");
          const before = buffer.cursor;
          for (const value of body.items) receive(value);
          more = !!body.has_more && buffer.cursor > before;
        }
        if (stopped) return;
        const url = new URL(
          base + "/ws/runs/" + encodeURIComponent(runId) + "/events",
          location.origin,
        );
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        url.searchParams.set("after", String(buffer.cursor));
        socket = new WebSocket(url);
        socket.onopen = () => {
          attempt = 0;
          setState("已连接");
        };
        socket.onmessage = (event) => {
          try {
            receive(JSON.parse(event.data));
          } catch {
            setState("事件格式异常");
          }
        };
        socket.onerror = () => setState("连接中断");
        socket.onclose = () => schedule();
      } catch (error) {
        if (!stopped) {
          setState(error instanceof Error ? error.message : "事件连接失败");
          schedule();
        }
      }
    };
    const schedule = () => {
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(
        connect,
        Math.min(30000, 1000 * 2 ** Math.min(attempt++, 5)),
      );
    };
    void connect();
    return () => {
      stopped = true;
      abort.abort();
      socket?.close();
      clearTimeout(timer);
      clearTimeout(refresh);
    };
  }, [runId, enabled, retry]);
  const reconnect = useCallback(() => setRetry((value) => value + 1), []);
  return {
    state,
    cursor,
    reconnect,
    records: records.map((e) => ({
      id: e.event_id,
      at: e.occurred_at,
      level: e.level.toUpperCase(),
      message: redact(
        typeof e.payload.message === "string"
          ? e.payload.message
          : e.event_type,
      ),
    })),
  };
}
