import { describe, expect, it } from "vitest";
import {
  canTransitionPaymentSubmission,
  nextPaymentSubmissionStatus,
} from "$lib/loan-payment-submissions/state";

describe("payment submission state machine", () => {
  it("only allows mutations while pending", () => {
    expect(canTransitionPaymentSubmission("pending", "edit")).toBe(true);
    expect(canTransitionPaymentSubmission("confirmed", "edit")).toBe(false);
    expect(canTransitionPaymentSubmission("pending", "withdraw")).toBe(true);
    expect(canTransitionPaymentSubmission("rejected", "confirm")).toBe(false);
  });

  it("maps confirm and reject", () => {
    expect(nextPaymentSubmissionStatus("pending", "confirm")).toBe("confirmed");
    expect(nextPaymentSubmissionStatus("pending", "reject")).toBe("rejected");
    expect(nextPaymentSubmissionStatus("withdrawn", "confirm")).toBeNull();
  });
});
