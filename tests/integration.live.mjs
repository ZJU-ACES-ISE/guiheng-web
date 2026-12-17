// Live gateway acceptance: creates one isolated draft and two real internal Runs.
// Supply GUIHENG_ACCESS_KEY_FILE; credentials and Cookies are never written to the report.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { resolve } from "node:path";

const base = process.env.BASE_URL || "http://127.0.0.1:18741";
const output = process.env.QA_OUTPUT || "/tmp/guiheng-integration-live";
if (!process.env.GUIHENG_ACCESS_KEY_FILE)
  throw new Error(
    "Set GUIHENG_ACCESS_KEY_FILE to the separately configured development key file.",
  );
const accessKey = (
  await readFile(process.env.GUIHENG_ACCESS_KEY_FILE, "utf8")
).trim();
if (!accessKey) throw new Error("Development access key file is empty.");
await mkdir(output, { recursive: true });
const report = {
  mode: "live-gateway-real-inference",
  at: new Date().toISOString(),
  checks: [],
  runs: [],
};
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const check = (name, detail = {}) => {
  report.checks.push({ name, ...detail });
  console.log("PASS", name);
};

function client() {
  const cookies = new Map();
  return async (
    path,
    method = "GET",
    body,
    headers = {},
    expected = [200],
    binary = false,
  ) => {
    assert(path.startsWith("/") && !path.startsWith("//"));
    const response = await fetch(new URL(path, base), {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(90_000),
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(cookies.size
          ? {
              Cookie: [...cookies]
                .map(([key, value]) => `${key}=${value}`)
                .join("; "),
            }
          : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const entry of response.headers.getSetCookie()) {
      const pair = entry.split(";")[0],
        index = pair.indexOf("=");
      if (index > 0) cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    let value;
    if (!binary && bytes.length) {
      try {
        value = JSON.parse(bytes.toString("utf8"));
      } catch {
        throw new Error(
          `Invalid gateway JSON: ${method} ${path} (${response.status})`,
        );
      }
    }
    if (!expected.includes(response.status))
      throw new Error(
        `${method} ${path}: HTTP ${response.status} ${value?.code || ""} ${value?.message || ""} ${value?.traceId || ""}`,
      );
    return { status: response.status, value, bytes, headers: response.headers };
  };
}
const owner = client(),
  viewer = client();
const writableKeys = [
  "name",
  "notes",
  "workflow",
  "executionMode",
  "executionPurpose",
  "model",
  "adapter",
  "selected",
  "caseConfigs",
  "dataset",
  "simulation",
  "ood",
  "repeat",
  "seed",
  "step",
];
let draft;
try {
  await owner("/integration/session", "POST", { accessKey, profile: "owner" });
  const { value: bootstrap } = await owner("/integration/bootstrap");
  const { value: original } = await owner(
    `/api/v1/drafts/${bootstrap.engineeringRunExample.draftId}`,
  );
  assert.equal(original.executionPurpose, "engineering-validation");
  assert.equal(original.executionMode, "dataset");
  assert.deepEqual(original.selected, ["TC-ACC-02"]);
  const values = Object.fromEntries(
    writableKeys
      .filter((key) => key in original)
      .map((key) => [key, original[key]]),
  );
  values.name = `首批基础测试验收 ${new Date().toISOString()}`;
  ({ value: draft } = await owner(
    `/api/v1/projects/${bootstrap.engineeringRunExample.projectId}/drafts`,
    "POST",
    values,
    { "Idempotency-Key": randomUUID() },
    [200, 201],
  ));
  report.draftId = draft.draftId;
  check("isolated-draft-created-from-registered-versions", {
    draftId: draft.draftId,
  });
  const draftPath = `/api/v1/drafts/${draft.draftId}`;
  const { value: parameters } = await owner(
    "/api/v1/case-catalog/TC-ACC-02/parameter-schema?taskType=detection2d&executionMode=dataset",
  );
  const { value: definitions } = await owner(
    "/api/v1/metric-definitions?taskType=detection2d&caseId=TC-ACC-02",
  );
  const selectedMetrics = ["precision", "recall", "ap50"];
  for (const id of selectedMetrics)
    assert(
      definitions.items.some(
        (item) => item.id === id && item.executionSupported,
      ),
    );
  assert(parameters.executionSupported);
  for (const iou of [0.5, 0.7]) {
    ({ value: draft } = await owner(`${draftPath}/cases/TC-ACC-02`, "PUT", {
      expectedRevision: draft.revision,
      fields: { iou_threshold: iou },
      selectedMetrics,
      thresholds: {},
      decisionMode: "result-only",
      metricVersion: definitions.version,
      templateVersion: parameters.version,
    }));
    const { value: restored } = await owner(draftPath);
    assert.equal(restored.revision, draft.revision);
    assert.equal(restored.caseConfigs["TC-ACC-02"].fields.iou_threshold, iou);
    check("save-and-restore", { revision: draft.revision, iou });
    const { value: input } = await owner(`${draftPath}/input-checks`, "POST", {
      expectedRevision: draft.revision,
    });
    assert.equal(input.valid, true, JSON.stringify(input.errors));
    assert.equal(input.facts.sampleCount, 12);
    assert.equal(input.facts.groundTruthCount, 55);
    check("actual-input-12-images-55-ground-truth-boxes", {
      revision: draft.revision,
    });
    const { value: preflight } = await owner(`${draftPath}/preflight`, "POST", {
      expectedRevision: draft.revision,
    });
    assert.equal(preflight.valid, true, JSON.stringify(preflight.errors));
    assert.match(preflight.fingerprint, /^[a-f0-9]{64}$/);
    const request = {
      requestId: randomUUID(),
      expectedRevision: draft.revision,
      preflightFingerprint: preflight.fingerprint,
    };
    // The exact immutable request is retained before any network write.
    await writeFile(
      resolve(output, "pending-start.json"),
      JSON.stringify({ draftId: draft.draftId, request }, null, 2),
      { mode: 0o600 },
    );
    const [first, duplicate] = await Promise.all([
      owner(`${draftPath}/runs`, "POST", request, {}, [202]),
      owner(`${draftPath}/runs`, "POST", request, {}, [202]),
    ]);
    assert.equal(first.value.runId, duplicate.value.runId);
    const { value: receipt } = await owner(
      `/api/v1/commands/${request.requestId}`,
    );
    assert.equal(receipt.status, "accepted");
    assert.equal(receipt.runId, first.value.runId);
    check("same-start-request-produces-one-run", {
      requestId: request.requestId,
      runId: receipt.runId,
    });
    await owner(
      draftPath,
      "PATCH",
      {
        expectedRevision: request.expectedRevision,
        name: "must not overwrite",
      },
      {},
      [412],
    );
    check("stale-revision-rejected-412");
    let run;
    const deadline = Date.now() + 180_000;
    do {
      ({ value: run } = await owner(`/api/v1/runs/${receipt.runId}`));
      if (["succeeded", "failed"].includes(run.status)) break;
      assert(
        Date.now() < deadline,
        "Real execution timed out; original runId retained in pending-start.json",
      );
      await new Promise((resolve) => setTimeout(resolve, 2000));
    } while (true);
    assert.equal(
      run.status,
      "succeeded",
      `${run.failureCode || ""}: ${run.failureMessage || ""}`,
    );
    assert.equal(run.formalAcceptance, false);
    assert.equal(run.executionPurpose, "engineering-validation");
    assert.equal(run.sampleCount, 12);
    assert.equal(run.resultSummary.realModelInference, true);
    assert.equal(
      run.snapshot.configuration.caseConfigs["TC-ACC-02"].fields.iou_threshold,
      iou,
    );
    for (const id of selectedMetrics)
      assert(
        run.metrics.some(
          (item) =>
            item.id === id &&
            typeof item.value === "number" &&
            item.metadata.version === definitions.version,
        ),
      );
    for (const artifact of run.artifacts) {
      assert(
        artifact.downloadUrl.startsWith(`/api/v1/runs/${run.runId}/artifacts/`),
      );
      const { bytes } = await owner(
        artifact.downloadUrl,
        "GET",
        undefined,
        {},
        [200],
        true,
      );
      assert.equal(bytes.length, artifact.sizeBytes);
      assert.equal(sha(bytes), artifact.sha256);
    }
    report.runs.push({
      runId: run.runId,
      snapshotId: run.snapshotId,
      snapshotSha256: run.snapshotSha256,
      iou,
      sampleCount: run.sampleCount,
      metrics: run.metrics,
      artifacts: run.artifacts,
    });
    check("real-inference-metrics-and-artifact-hashes", { runId: run.runId });
    ({ value: draft } = await owner(draftPath));
  }
  const { value: history } = await owner(`${draftPath}/runs`);
  assert.equal(history.items.length, 2);
  assert.notEqual(history.items[0].runId, history.items[1].runId);
  for (const record of report.runs) {
    const { value: old } = await owner(`/api/v1/runs/${record.runId}`);
    assert.equal(old.snapshotSha256, record.snapshotSha256);
    assert.equal(
      old.snapshot.configuration.caseConfigs["TC-ACC-02"].fields.iou_threshold,
      record.iou,
    );
  }
  check("two-independent-runs-with-unchanged-old-snapshots");
  await viewer("/integration/session", "POST", {
    accessKey,
    profile: "viewer",
  });
  await viewer(`/api/v1/runs/${report.runs[0].runId}`);
  await viewer(
    draftPath,
    "PATCH",
    { expectedRevision: draft.revision, name: "must not overwrite" },
    {},
    [403],
  );
  assert.equal((await owner(draftPath)).value.revision, draft.revision);
  check("viewer-can-read-but-cannot-write");
} catch (error) {
  report.error = error.message;
  throw error;
} finally {
  await Promise.allSettled([
    owner("/integration/session", "DELETE", undefined, {}, [204]),
    viewer("/integration/session", "DELETE", undefined, {}, [204]),
  ]);
  await writeFile(
    resolve(output, "report.json"),
    JSON.stringify(report, null, 2),
  );
}
