import { GatewayError } from "./api";
import type { Receipt, StartBody } from "./types";

interface Pending {
  draftId: string;
  body: StartBody;
}
type LaunchAPI = {
  start: (draftId: string, body: StartBody) => Promise<Receipt>;
  receipt: (requestId: string) => Promise<Receipt>;
};

/** Persist the exact request BEFORE sending. An unknown result is never a new intent. */
export class RunLauncher {
  private flights = new Map<string, Promise<Receipt>>();
  constructor(
    private api: LaunchAPI,
    private storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
    private uuid: () => string = () => crypto.randomUUID(),
    private scope = "",
  ) {}
  private key(draftId: string) {
    return `guiheng.integration.pending.${this.scope ? this.scope + "." : ""}${draftId}`;
  }
  pending(draftId: string): Pending | null {
    const raw = this.storage.getItem(this.key(draftId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Pending;
    if (
      value.draftId !== draftId ||
      typeof value.body?.requestId !== "string" ||
      !Number.isInteger(value.body.expectedRevision) ||
      !/^[a-f0-9]{64}$/i.test(value.body.preflightFingerprint)
    ) {
      throw new Error(
        "已保存的启动请求无法读取，请保留该记录并联系联调人员核对；未发送新请求。",
      );
    }
    return value;
  }
  launch(
    draftId: string,
    revision?: number,
    fingerprint?: string,
  ): Promise<Receipt> {
    const flight = this.flights.get(draftId);
    if (flight) return flight;
    const next = this.perform(draftId, revision, fingerprint).finally(() =>
      this.flights.delete(draftId),
    );
    this.flights.set(draftId, next);
    return next;
  }
  private async perform(
    draftId: string,
    revision?: number,
    fingerprint?: string,
  ) {
    const existing = this.pending(draftId);
    if (existing) {
      try {
        const receipt = await this.api.receipt(existing.body.requestId);
        this.storage.removeItem(this.key(draftId));
        return receipt;
      } catch (error) {
        if (!(error instanceof GatewayError && error.status === 404))
          throw error;
        // A 404 can race acceptance. Retry only the IDENTICAL body below.
      }
    } else if (
      !Number.isInteger(revision) ||
      !fingerprint ||
      !/^[a-f0-9]{64}$/i.test(fingerprint)
    ) {
      throw new Error("请先完成当前配置的有效预检查。");
    }
    const intent = existing || {
      draftId,
      body: {
        requestId: this.uuid(),
        expectedRevision: revision!,
        preflightFingerprint: fingerprint!,
      },
    };
    this.storage.setItem(this.key(draftId), JSON.stringify(intent));
    try {
      const receipt = await this.api.start(draftId, intent.body);
      this.storage.removeItem(this.key(draftId));
      return receipt;
    } catch (error) {
      // Definitive rejections can be corrected. Ambiguous transport/server failures keep the original request.
      if (
        error instanceof GatewayError &&
        ([400, 401, 403, 412, 422].includes(error.status) ||
          (error.status === 409 &&
            ["PREFLIGHT_REQUIRED", "PREFLIGHT_STALE"].includes(error.code)))
      ) {
        this.storage.removeItem(this.key(draftId));
      } else {
        try {
          const receipt = await this.api.receipt(intent.body.requestId);
          this.storage.removeItem(this.key(draftId));
          return receipt;
        } catch {
          /* Preserve both the intent and the original error for an explicit retry. */
        }
      }
      throw error;
    }
  }
}
