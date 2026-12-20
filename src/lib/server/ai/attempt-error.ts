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

/** One failed HTTP attempt against one provider. Never leaves `transport.ts`. */
export class AttemptError extends Error {
  constructor(
    readonly kind: FailureKind,
    readonly status: number | null = null,
    readonly retryAfter: string | null = null,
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
