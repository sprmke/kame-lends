export function toNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export type FailureKind =
  | "auth"
  | "credits"
  | "bad_request"
  | "rate_limited"
  | "timeout"
  | "network"
  | "server"
  | "empty";

export interface AttemptUsage {
  inputTokens: number;
  outputTokens: number;
}

/**
 * One failed HTTP attempt against one provider. Never leaves `transport.ts`.
 * `usage` is set when the provider answered (and billed) but the reply was
 * unusable, so the spend can still be metered.
 */
export class AttemptError extends Error {
  constructor(
    readonly kind: FailureKind,
    readonly status: number | null = null,
    readonly retryAfter: string | null = null,
    readonly usage: AttemptUsage | null = null,
  ) {
    super(kind);
  }

  get retryable(): boolean {
    return (
      this.kind === "rate_limited" ||
      this.kind === "timeout" ||
      this.kind === "network" ||
      this.kind === "server"
    );
  }
}
