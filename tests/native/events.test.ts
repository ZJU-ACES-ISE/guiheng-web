import { it, expect } from "vitest";
import { eventBuffer } from "../../src/features/platform/events";
const event = (sequence: number, id = "evt-" + sequence) => ({
  event_id: id,
  task_id: "TASK",
  run_id: "RUN",
  attempt_id: "ATTEMPT",
  sequence,
  event_type: "node.progress",
  occurred_at: "2026-09-23T10:00:00Z",
  payload: {},
  schema_version: "1.0",
});
it("补拉和实时事件交界处去重，不回退游标、不串入其他运行", () => {
  const b = eventBuffer("RUN");
  expect(b.accept(event(1))).not.toBeNull();
  expect(b.accept(event(1))).toBeNull();
  expect(b.accept({ ...event(2), run_id: "OTHER" })).toBeNull();
  expect(b.accept(event(3))).not.toBeNull();
  expect(b.accept(event(2))).toBeNull();
  expect(b.cursor).toBe(3);
});
it("格式错误或不支持的事件版本不覆盖有效状态", () => {
  const b = eventBuffer("RUN");
  expect(b.accept({ ...event(1), progress: 2 })).toBeNull();
  expect(b.accept({ ...event(1), schema_version: "2.0" })).toBeNull();
  expect(b.cursor).toBe(0);
});
