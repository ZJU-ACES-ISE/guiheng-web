import { afterEach, describe, expect, it, vi } from 'vitest';
import { webcrypto, createHash } from 'node:crypto';
import { allPages, createIntent, fileDigest, listEnvelope, uploadFile, verifiedFile } from '@/features/gateway/api';
import { File as NodeFile } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { rebaseDraft, runPercent } from '@/features/gateway/drafts';
import type { S } from '@/features/gateway/api';

afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });
describe('verified gateway list compatibility', () => {
  it('preserves pagination, totals and server records for the four legacy envelopes', () => {
    const envelope = { items: [{ id: 'record' }], total: 87, page: 2, pageSize: 20 };
    expect(listEnvelope(envelope)).toBe(envelope);
    expect(listEnvelope(envelope.items)).toEqual({ items: envelope.items, total: 1, page: 1, pageSize: 1 });
    expect(listEnvelope([])).toEqual({ items: [], total: 0, page: 1, pageSize: 1 });
  });
  it.each([{ items: [], total: -1, page: 1, pageSize: 20 }, { items: [1], total: 0, page: 1, pageSize: 20 }, { items: [], total: 0, page: 0, pageSize: 20 }, { items: null, total: 0, page: 1, pageSize: 20 }])('rejects malformed lists rather than inventing data', value => {
    expect(() => listEnvelope(value as never)).toThrow('分页');
  });
});
describe('reusable write intents', () => {
  it('persists before dispatch, keeps the same request after timeout, and blocks changed payloads until resolved', async () => {
    const requests: string[] = [];
    const fetcher = vi.fn((_url, options) => {
      const body = JSON.parse(options.body); requests.push(body.requestId);
      expect(sessionStorage.getItem('guiheng.gateway.intent.test')).toContain(body.requestId);
      return fetcher.mock.calls.length === 1 ? Promise.reject(new TypeError('disconnected')) : Promise.resolve(new Response('{"id":"accepted"}', { status: 201 }));
    });
    vi.stubGlobal('fetch', fetcher);
    await expect(createIntent('test', '/api/v1/records', { name: 'first' })).rejects.toThrow();
    await expect(createIntent('test', '/api/v1/records', { name: 'different' })).rejects.toThrow('尚未确认');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await createIntent('test', '/api/v1/records', { name: 'first' })).toEqual({ id: 'accepted' });
    expect(requests[0]).toEqual(requests[1]); expect(sessionStorage.length).toBe(0);
  });
  it('retains an unknown server result, but clears a definitive stale revision rejection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{"code":"SERVER_ERROR","message":"unknown"}', { status: 503 })).mockResolvedValueOnce(new Response('{"code":"REVISION_CONFLICT","message":"stale"}', { status: 412 })));
    await expect(createIntent('header', '/api/v1/copies', { expectedRevision: 1 }, 'header')).rejects.toThrow('unknown'); expect(sessionStorage.length).toBe(1);
    await expect(createIntent('header', '/api/v1/copies', { expectedRevision: 1 }, 'header')).rejects.toThrow('stale'); expect(sessionStorage.length).toBe(0);
  });
});
describe('original document hosting', () => {
  it('keeps the original project form, native controls and controller together', () => {
    const html = readFileSync(resolve('public/prototypes/workspace.html'), 'utf8');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelector('main #taskRows')).toBeTruthy();
    expect(doc.querySelector('#newProjectDialog #newProjectForm #newProjectName')).toBeTruthy();
    expect(doc.querySelector('script[data-page-src*="05-tasks/tasks.js"]')).toBeTruthy();
    expect(doc.querySelector('script[src*="load-page"]')).toBeTruthy();
  });
});
describe('download integrity', () => {
  it('verifies the frozen SHA and rejects altered content, wrong sizes and external addresses', async () => {
    // Node's digest and jsdom Response have different ArrayBuffer realms.
    vi.stubGlobal('crypto', { subtle: { digest: (algorithm: string, data: ArrayBuffer) => webcrypto.subtle.digest(algorithm, Buffer.from(data)) } });
    const bytes = 'fixed report'; const sha = createHash('sha256').update(bytes).digest('hex');
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(bytes, { headers: { etag: '"' + sha + '"' } })));
    expect((await verifiedFile('/api/v1/reports/r/download', sha, bytes.length)).size).toBe(bytes.length);
    await expect(verifiedFile('/api/v1/reports/r/download', 'f'.repeat(64))).rejects.toThrow('不一致');
    await expect(verifiedFile('/api/v1/reports/r/download', sha, 1)).rejects.toThrow('不一致');
    await expect(verifiedFile('https://another.example/report')).rejects.toThrow('当前服务');
    await expect(verifiedFile('/api/v1/reports/../private')).rejects.toThrow('当前服务');
  });
});
describe('conflict recovery and presentation', () => {
  it('retains edited fields and merges concurrent changes to untouched metadata and case fields', () => {
    const baseline = { name: 'original', notes: 'old', caseConfigs: { 'TC-ACC-02': { fields: { iou_threshold: 0.5 }, selectedMetrics: ['precision'], note: '', decisionMode: 'result-only' } } } as S<'DraftValues'>;
    const local = structuredClone(baseline); local.name = 'my input'; local.caseConfigs!['TC-ACC-02'].fields!.iou_threshold = 0.6;
    const remote = structuredClone(baseline); remote.notes = 'concurrent note'; remote.caseConfigs!['TC-ACC-02'].selectedMetrics = ['recall'];
    const merged = rebaseDraft(remote, baseline, local);
    expect(merged.name).toBe('my input'); expect(merged.notes).toBe('concurrent note');
    expect(merged.caseConfigs!['TC-ACC-02'].fields!.iou_threshold).toBe(0.6);
    expect(merged.caseConfigs!['TC-ACC-02'].selectedMetrics).toEqual(['recall']);
  });
  it('displays ratio progress as percent, including terminal progress', () => {
    expect([0, 0.25, 1].map(runPercent)).toEqual([0, 25, 100]);
  });
});

describe('real file transfer safeguards', () => {
  it('rejects changed bytes before sending and uploads the exact original binary with the session cookie', async () => {
    vi.stubGlobal('crypto', { subtle: { digest: (algorithm: string, data: ArrayBuffer) => webcrypto.subtle.digest(algorithm, Buffer.from(data)) } });
    const file = new NodeFile(['real binary content'], 'model.onnx') as unknown as File;
    const record = { assetId: 'asset', status: 'awaiting_content', sizeBytes: file.size, sha256: await fileDigest(file) } as S<'FileAssetRecord'>;
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...record, status: 'stored' })));
    vi.stubGlobal('fetch', fetcher);
    await expect(uploadFile(record, new NodeFile(['different content!!'], 'model.onnx') as unknown as File)).rejects.toThrow('不一致');
    expect(fetcher).not.toHaveBeenCalled();
    expect((await uploadFile(record, file)).status).toBe('stored');
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'PUT', credentials: 'include', body: file, headers: { 'Content-Type': 'application/octet-stream' } });
  });
  it('preserves the pending asset when a binary upload disconnects', async () => {
    vi.stubGlobal('crypto', { subtle: { digest: (algorithm: string, data: ArrayBuffer) => webcrypto.subtle.digest(algorithm, Buffer.from(data)) } });
    const file = new NodeFile(['same bytes'], 'file.json') as unknown as File;
    const record = { assetId: 'pending', status: 'awaiting_content', sizeBytes: file.size, sha256: await fileDigest(file) } as S<'FileAssetRecord'>;
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('disconnected')));
    await expect(uploadFile(record, file)).rejects.toThrow('先刷新文件记录');
    expect(record.status).toBe('awaiting_content');
  });
  it('loads all server pages and rejects inconsistent pagination', async () => {
    expect(await allPages(async page => ({ items: [page], total: 2, page, pageSize: 1 }))).toEqual([1, 2]);
    await expect(allPages(async () => ({ items: [], total: 2, page: 1, pageSize: 1 }))).rejects.toThrow('分页记录发生变化');
  });
});
