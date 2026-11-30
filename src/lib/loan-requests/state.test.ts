import { describe, expect, it } from "vitest";
import {
  canTransition,
  isStaleRequest,
  nextStatus,
} from "$lib/loan-requests/state";

describe("loan request state machine", () => {
  it("allows borrower edit and withdraw only while pending", () => {
    expect(canTransition("pending", "edit")).toBe(true);
    expect(canTransition("accepted", "edit")).toBe(false);
    expect(canTransition("pending", "withdraw")).toBe(true);
    expect(canTransition("accepted", "withdraw")).toBe(true);
    expect(canTransition("approved", "withdraw")).toBe(false);
  });

  it("maps accept / approve / reject correctly", () => {
    expect(nextStatus("pending", "accept")).toBe("accepted");
    expect(nextStatus("pending", "approve")).toBe("approved");
    expect(nextStatus("accepted", "approve")).toBe("approved");
    expect(nextStatus("accepted", "reject")).toBe("rejected");
    expect(nextStatus("approved", "reject")).toBeNull();
  });

  it("flags requests older than 7 days", () => {
    const now = new Date("2026-12-01T00:00:00.000Z");
    expect(isStaleRequest("2026-11-20T00:00:00.000Z", now)).toBe(true);
    expect(isStaleRequest("2026-11-28T00:00:00.000Z", now)).toBe(false);
  });

  it("keeps fund acknowledgement on approved only", () => {
    expect(canTransition("approved", "acknowledge_funds")).toBe(true);
    expect(canTransition("pending", "acknowledge_funds")).toBe(false);
    expect(nextStatus("approved", "acknowledge_funds")).toBe("approved");
    expect(nextStatus("approved", "dispute_funds")).toBe("approved");
  });
});
