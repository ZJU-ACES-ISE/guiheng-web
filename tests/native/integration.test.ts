import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash, webcrypto } from "node:crypto";
import {
  GatewayError,
  gateway,
  request,
  fetchArtifact,
} from "@/features/integration/api";
import { RunLauncher } from "@/features/integration/launcher";
import {
  artifactPath,
  metricLabel,
  metricValue,
  terminal,
} from "@/features/integration/types";
import type {
  Metric,
  MetricDefinitions,
  Receipt,
  StartBody,
} from "@/features/integration/types";

const fingerprint = "a".repeat(64);
const receipt = {
  requestId: "request-1",
  runId: "run-1",
  status: "accepted",
} as Receipt;
function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("engineering launch intent", () => {
  it("shares one promise and one request when launch is double-clicked", async () => {
    let finish!: (value: Receipt) => void;
    const start = vi.fn(
      () =>
        new Promise<Receipt>((resolve) => {
          finish = resolve;
        }),
    );
    const coordinator = new RunLauncher(
      { start, receipt: vi.fn() },
      memory(),
      () => "request-1",
    );
    const first = coordinator.launch("draft-1", 7, fingerprint);
    const second = coordinator.launch("draft-1", 7, fingerprint);
    expect(first).toBe(second);
    expect(start).toHaveBeenCalledTimes(1);
    expect(coordinator.pending("draft-1")?.body).toEqual({
      requestId: "request-1",
      expectedRevision: 7,
      preflightFingerprint: fingerprint,
    });
    finish(receipt);
    expect(await first).toBe(receipt);
    expect(coordinator.pending("draft-1")).toBeNull();
  });
  it("keeps the original body through timeout, 404 race, refresh and a changed draft revision", async () => {
    const storage = memory();
    const start = vi
      .fn()
      .mockRejectedValueOnce(
        new GatewayError(0, "CONNECTION_UNKNOWN", "timeout"),
      )
      .mockResolvedValueOnce(receipt);
    const getReceipt = vi
      .fn()
      .mockRejectedValue(new GatewayError(404, "NOT_FOUND", "not found"));
    const firstPage = new RunLauncher(
      { start, receipt: getReceipt },
      storage,
      () => "request-1",
    );
    await expect(firstPage.launch("draft-1", 7, fingerprint)).rejects.toThrow(
      "timeout",
    );
    expect(firstPage.pending("draft-1")).not.toBeNull();
    const refreshedPage = new RunLauncher(
      { start, receipt: getReceipt },
      storage,
      () => "must-not-be-used",
    );
    await refreshedPage.launch("draft-1", 99, "b".repeat(64));
    expect(start.mock.calls[1]).toEqual(start.mock.calls[0]);
    expect(start.mock.calls[1][1]).toEqual({
      requestId: "request-1",
      expectedRevision: 7,
      preflightFingerprint: fingerprint,
    });
  });
  it("recovers an already accepted intent without submitting another run", async () => {
    const storage = memory();
    storage.setItem(
      "guiheng.integration.pending.draft-1",
      JSON.stringify({
        draftId: "draft-1",
        body: {
          requestId: "request-1",
          expectedRevision: 7,
          preflightFingerprint: fingerprint,
        },
      }),
    );
    const start = vi.fn();
    const coordinator = new RunLauncher(
      { start, receipt: vi.fn().mockResolvedValue(receipt) },
      storage,
    );
    expect(await coordinator.launch("draft-1")).toEqual(receipt);
    expect(start).not.toHaveBeenCalled();
  });
  it("will not send anything if durable browser intent storage fails", async () => {
    const start = vi.fn();
    const storage = {
      ...memory(),
      setItem: () => {
        throw new Error("Storage disabled");
      },
    };
    const coordinator = new RunLauncher({ start, receipt: vi.fn() }, storage);
    await expect(coordinator.launch("draft-1", 7, fingerprint)).rejects.toThrow(
      "Storage disabled",
    );
    expect(start).not.toHaveBeenCalled();
  });
  it.each([400, 401, 403, 412, 422])(
    "allows correction after a definitive %s rejection",
    async (status) => {
      const coordinator = new RunLauncher(
        {
          start: vi
            .fn()
            .mockRejectedValue(
              new GatewayError(status, "REJECTED", "rejected"),
            ),
          receipt: vi.fn(),
        },
        memory(),
      );
      await expect(
        coordinator.launch("draft-1", 7, fingerprint),
      ).rejects.toThrow();
      expect(coordinator.pending("draft-1")).toBeNull();
    },
  );
  it("rejects missing preflight and corrupt saved requests without replacing their identity", async () => {
    const storage = memory(),
      start = vi.fn();
    const coordinator = new RunLauncher({ start, receipt: vi.fn() }, storage);
    await expect(coordinator.launch("draft-1")).rejects.toThrow("预检查");
    storage.setItem(
      "guiheng.integration.pending.draft-1",
      '{"draftId":"draft-1","body":{}}',
    );
    await expect(coordinator.launch("draft-1", 7, fingerprint)).rejects.toThrow(
      "无法读取",
    );
    expect(start).not.toHaveBeenCalled();
  });
});

describe("gateway field and error adaptation", () => {
  it("uses Cookie credentials, preserves the complete Draft response, and sends only editable metadata", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ draftId: "draft-1", revision: 8, caseConfigs: {} }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetcher);
    expect(
      await gateway.save("draft-1", 7, { name: "new name", notes: "new note" }),
    ).toMatchObject({ revision: 8 });
    const options = fetcher.mock.calls[0][1];
    expect(options.credentials).toBe("include");
    expect(JSON.parse(options.body)).toEqual({
      expectedRevision: 7,
      name: "new name",
      notes: "new note",
    });
  });
  it("does not interpret HTTP 200 valid=false as a successful preflight", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            valid: false,
            errors: [{ step: 3, code: "INPUT_REQUIRED" }],
          }),
          { status: 200 },
        ),
      ),
    );
    expect((await gateway.preflight("draft-1", 7)).valid).toBe(false);
  });
  it("retains 412 code, details and traceId for conflict review", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: "REVISION_CONFLICT",
            message: "conflict",
            traceId: "trace-1",
            details: { currentRevision: 8 },
          }),
          { status: 412 },
        ),
      ),
    );
    await expect(request("/api/v1/drafts/draft-1")).rejects.toMatchObject({
      status: 412,
      code: "REVISION_CONFLICT",
      traceId: "trace-1",
      details: { currentRevision: 8 },
    });
  });
  it("keeps start IDs and revisions as returned rather than generating a numeric unit identity", async () => {
    const body: StartBody = {
      requestId: "request-1",
      expectedRevision: 7,
      preflightFingerprint: fingerprint,
    };
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(receipt), { status: 202 }),
      );
    vi.stubGlobal("fetch", fetcher);
    expect((await gateway.start("draft-1", body)).runId).toBe("run-1");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual(body);
  });
});

describe("real result presentation", () => {
  it("verifies downloaded bytes against the Run size and SHA-256 before exposing a file", async () => {
    const data = '{"real":"bytes"}';
    const artifact = {
      role: "json_report",
      fileName: "report.json",
      mimeType: "application/json",
      sizeBytes: Buffer.byteLength(data),
      sha256: createHash("sha256").update(data).digest("hex"),
      downloadUrl: "/api/v1/runs/run-1/artifacts/json_report",
    };
    // jsdom and Node fetch use different ArrayBuffer realms; keep the real digest after a Buffer conversion.
    vi.stubGlobal("crypto", {
      subtle: {
        digest: (algorithm: string, bytes: ArrayBuffer) =>
          webcrypto.subtle.digest(
            algorithm,
            Buffer.from(new Uint8Array(bytes)),
          ),
      },
    });
    const fetcher = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response(data)));
    vi.stubGlobal("fetch", fetcher);
    expect((await fetchArtifact("run-1", artifact)).size).toBe(
      artifact.sizeBytes,
    );
    expect(fetcher.mock.calls[0][1].credentials).toBe("include");
    await expect(
      fetchArtifact("run-1", { ...artifact, sha256: "0".repeat(64) }),
    ).rejects.toThrow("SHA-256");
  });
  it("reports session failure during a download without creating an error JSON file", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: "SESSION_REQUIRED",
            message: "session expired",
            traceId: "download-trace",
          }),
          { status: 401 },
        ),
      ),
    );
    await expect(
      fetchArtifact("run-1", {
        downloadUrl: "/api/v1/runs/run-1/artifacts/json_report",
      } as Parameters<typeof fetchArtifact>[1]),
    ).rejects.toMatchObject({
      status: 401,
      code: "SESSION_REQUIRED",
      traceId: "download-trace",
    });
  });
  const metric: Metric = {
    id: "precision",
    value: 0.8,
    unit: "ratio",
    status: "recorded",
    metadata: { version: "v1", comparison: "gte" },
  };
  const definitions = {
    version: "v2",
    items: [{ id: "precision", version: "v2", name: "new name" }],
  } as MetricDefinitions;
  it("converts ratio for display only and keeps missing values missing", () => {
    expect(metricValue(metric)).toBe("80%");
    expect(metric.value).toBe(0.8);
    expect(metricValue({ ...metric, value: null })).toBe("未提供");
    expect(metricValue({ ...metric, value: 0 })).toBe("0%");
  });
  it("uses a metric name only from the identical definition version", () => {
    expect(metricLabel(metric, definitions)).toBe("precision");
    expect(
      metricLabel(metric, {
        ...definitions,
        version: "v1",
        items: [{ ...definitions.items[0], version: "v1" }],
      }),
    ).toBe("new name");
  });
  it("only considers server terminal states complete", () => {
    expect(terminal({ status: "running" })).toBe(false);
    expect(terminal({ status: "queued" })).toBe(false);
    expect(terminal({ status: "succeeded" })).toBe(true);
    expect(terminal({ status: "failed" })).toBe(true);
  });
  it("downloads only an artifact belonging to the displayed Run", () => {
    const artifact = {
      downloadUrl: "/api/v1/runs/run-1/artifacts/json_report",
    } as Parameters<typeof artifactPath>[1];
    expect(artifactPath("run-1", artifact)).toBe(artifact.downloadUrl);
    expect(artifactPath("run-2", artifact)).toBeNull();
    expect(
      artifactPath("run-1", {
        ...artifact,
        downloadUrl: "https://elsewhere.example/file",
      }),
    ).toBeNull();
  });
});
