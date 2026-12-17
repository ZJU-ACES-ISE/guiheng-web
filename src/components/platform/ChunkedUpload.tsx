import { useEffect, useRef, useState } from "react";
import { Alert, Button, Progress, Space, Upload } from "antd";
import type { UploadProps } from "antd";
import { UploadSimple } from "@phosphor-icons/react";
export interface UploadSession {
  uploadId: string;
  partSize: number;
  completed: { part: number; etag: string }[];
}
export interface UploadArtifact {
  objectKey: string;
  sha256: string;
  size: number;
  version: string;
}
export interface MultipartTransport {
  begin(
    file: { name: string; size: number; type: string; lastModified: number },
    signal: AbortSignal,
  ): Promise<UploadSession>;
  signedPart(
    uploadId: string,
    part: number,
    sha256: string,
    signal: AbortSignal,
  ): Promise<string>;
  complete(
    uploadId: string,
    parts: { part: number; etag: string }[],
    signal: AbortSignal,
  ): Promise<UploadArtifact>;
}
export async function uploadParts(
  file: File,
  transport: MultipartTransport,
  signal: AbortSignal,
  onProgress: (value: number) => void,
) {
  const session = await transport.begin(
    {
      name: file.name,
      size: file.size,
      type: file.type,
      lastModified: file.lastModified,
    },
    signal,
  );
  if (session.partSize <= 0) throw new Error("上传服务返回的分片大小无效");
  const parts = [...session.completed],
    count = Math.ceil(file.size / session.partSize);
  for (let index = 0; index < count; index++) {
    if (signal.aborted) throw new DOMException("已暂停", "AbortError");
    if (!parts.some((p) => p.part === index + 1)) {
      const chunk = file.slice(
          index * session.partSize,
          Math.min(file.size, (index + 1) * session.partSize),
        ),
        bytes = await chunk.arrayBuffer(),
        digest = await crypto.subtle.digest("SHA-256", bytes),
        sha256 = Array.from(new Uint8Array(digest), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join("");
      const url = await transport.signedPart(
        session.uploadId,
        index + 1,
        sha256,
        signal,
      );
      // The object store receives one bounded part; credentials are never forwarded.
      const response = await fetch(url, {
        method: "PUT",
        body: chunk,
        signal,
        credentials: "omit",
      });
      if (!response.ok)
        throw new Error(
          "分片 " + (index + 1) + " 上传失败（" + response.status + "）",
        );
      const etag = response.headers.get("ETag");
      if (!etag)
        throw new Error("对象存储未返回分片 ETag，请检查 CORS 暴露配置");
      parts.push({ part: index + 1, etag });
    }
    onProgress(Math.round(((index + 1) / count) * 99));
  }
  const artifact = await transport.complete(
    session.uploadId,
    parts.sort((a, b) => a.part - b.part),
    signal,
  );
  if (!/^[a-f\d]{64}$/i.test(artifact.sha256) || artifact.size !== file.size)
    throw new Error("完整文件摘要或大小尚未通过服务端校验");
  onProgress(100);
  return artifact;
}
/** The transport's begin operation must resume by authenticated file identity; signed URLs are never persisted. */
export function ChunkedUpload({
  transport,
  onComplete,
  disabled = false,
}: {
  transport?: MultipartTransport;
  onComplete: (artifact: UploadArtifact) => void;
  disabled?: boolean;
}) {
  const [file, setFile] = useState<File | null>(null),
    [progress, setProgress] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const start = async (candidate: File) => {
    if (!transport) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setFile(candidate);
    setBusy(true);
    setError("");
    try {
      onComplete(
        await uploadParts(candidate, transport, controller.signal, setProgress),
      );
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === "AbortError"
          ? "已暂停；继续时按服务端分片记录恢复。"
          : e instanceof Error
            ? e.message
            : "上传失败",
      );
    } finally {
      setBusy(false);
    }
  };
  const beforeUpload: UploadProps["beforeUpload"] = (candidate) => {
    if (!candidate.size) {
      setError("不支持空文件");
      return Upload.LIST_IGNORE;
    }
    void start(candidate);
    return false;
  };
  return (
    <section>
      <Space>
        <Upload
          beforeUpload={beforeUpload}
          showUploadList={false}
          disabled={disabled || !transport || busy}
        >
          <Button
            disabled={disabled || !transport || busy}
            icon={<UploadSimple size={16} />}
          >
            上传版本文件
          </Button>
        </Upload>
        {busy ? (
          <Button onClick={() => abort.current?.abort()}>暂停上传</Button>
        ) : (
          file &&
          progress < 100 && (
            <Button disabled={!transport} onClick={() => void start(file)}>
              继续上传
            </Button>
          )
        )}
      </Space>
      {file && (
        <>
          <p>
            {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB
          </p>
          <Progress aria-label="文件上传进度" percent={progress} />
        </>
      )}
      {error && <Alert type="warning" message={error} />}
    </section>
  );
}
