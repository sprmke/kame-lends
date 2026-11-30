/**
 * Zod schemas for borrower loan requests (payload jsonb + write body).
 */
import { z } from "zod";
import { INTEREST_TYPES, LOAN_TYPES } from "$lib/schemas/loan";

const numeric = z
  .union([z.string(), z.number()])
  .refine(
    (value) => value !== "" && Number.isFinite(Number(value)),
    "Must be a number",
  )
  .transform((value) => Number(value));

const positive = numeric.refine((value) => value > 0, "Must be greater than 0");

const nonNegative = numeric.refine(
  (value) => value >= 0,
  "Must be zero or greater",
);

const dateInput = z
  .union([z.string(), z.date()])
  .refine((value) => {
    const time = value instanceof Date ? value.getTime() : Date.parse(value);
    return Number.isFinite(time);
  }, "Invalid date")
  .transform((value) => (value instanceof Date ? value : new Date(value)));

const optionalText = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    const text = typeof value === "string" ? value.trim() : "";
    return text === "" ? null : text;
  });

const optionalPositiveId = z.preprocess((value) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : Number.NaN;
}, z.number().int().positive().nullable());

export const loanRequestPayloadSchema = z
  .object({
    proposedInterestPeriods: z
      .array(
        z.object({
          dueDate: z.union([z.string(), z.date()]),
          interestRate: positive,
          interestType: z.enum(INTEREST_TYPES).default("rate"),
        }),
      )
      .optional()
      .default([]),
    preferredInvestorIds: z
      .array(z.coerce.number().int().positive())
      .optional()
      .default([]),
    witnessIds: z
      .array(z.coerce.number().int().positive())
      .max(2)
      .optional()
      .default([]),
    borrowerMessage: optionalText.optional(),
  })
  .strict();

export const loanRequestWriteSchema = z
  .object({
    workspaceOwnerUserId: z.string().min(1),
    groupId: optionalPositiveId.optional().default(null),
    loanName: z.string().trim().min(1, "Loan name is required").max(200),
    type: z.enum(LOAN_TYPES),
    dueDate: dateInput,
    freeLotSqm: z.preprocess((value) => {
      if (value === null || value === undefined || value === "") return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : Number.NaN;
    }, z.number().nullable()),
    notes: optionalText.optional(),
    requestedAmount: positive,
    proposedInterestType: z.enum(INTEREST_TYPES).default("rate"),
    proposedInterestRate: nonNegative.default(0),
    payload: loanRequestPayloadSchema.optional().default(() => ({
      proposedInterestPeriods: [],
      preferredInvestorIds: [],
      witnessIds: [],
    })),
    version: z.coerce.number().int().positive().optional(),
  })
  .superRefine((data, ctx) => {
    const due = data.dueDate.getTime();
    for (const [index, period] of (
      data.payload.proposedInterestPeriods ?? []
    ).entries()) {
      const periodDue =
        period.dueDate instanceof Date
          ? period.dueDate.getTime()
          : Date.parse(String(period.dueDate));
      if (!Number.isFinite(periodDue)) {
        ctx.addIssue({
          code: "custom",
          path: ["payload", "proposedInterestPeriods", index, "dueDate"],
          message: "Invalid period due date.",
        });
        continue;
      }
      if (periodDue > due) {
        ctx.addIssue({
          code: "custom",
          path: ["payload", "proposedInterestPeriods", index, "dueDate"],
          message:
            "Interest period due date cannot be after the loan due date.",
        });
      }
    }
  });

export const loanRequestRejectSchema = z.object({
  reason: z.string().trim().min(1, "A reason is required").max(500),
  version: z.coerce.number().int().positive(),
});

export const loanRequestApproveSchema = z.object({
  version: z.coerce.number().int().positive(),
  investorData: z
    .array(
      z.object({
        investorId: z.coerce.number().int().positive(),
        amount: positive,
        interestRate: nonNegative.default(0),
        interestType: z.enum(INTEREST_TYPES).default("rate"),
        sentDate: dateInput,
        isPaid: z.boolean().optional().default(true),
        hasMultipleInterest: z.boolean().optional().default(false),
        interestPeriods: z
          .array(
            z.object({
              dueDate: dateInput,
              interestRate: positive,
              interestType: z.enum(INTEREST_TYPES).default("rate"),
            }),
          )
          .optional()
          .default([]),
        notes: optionalText.optional(),
        receipts: z.unknown().optional(),
        receiptImageUrl: z.unknown().optional(),
        receiptExtractedData: z.unknown().optional(),
      }),
    )
    .min(1, "At least one investor is required"),
  loanEdits: z
    .object({
      loanName: z.string().trim().min(1).max(200).optional(),
      type: z.enum(LOAN_TYPES).optional(),
      dueDate: dateInput.optional(),
      freeLotSqm: z.number().nullable().optional(),
      notes: optionalText.optional(),
      requestedAmount: positive.optional(),
      proposedInterestType: z.enum(INTEREST_TYPES).optional(),
      proposedInterestRate: nonNegative.optional(),
      witnessIds: z.array(z.coerce.number().int().positive()).max(2).optional(),
    })
    .optional(),
  decisionNote: optionalText.optional(),
});

export type LoanRequestWrite = z.infer<typeof loanRequestWriteSchema>;
export type LoanRequestPayload = z.infer<typeof loanRequestPayloadSchema>;
export type LoanRequestApprove = z.infer<typeof loanRequestApproveSchema>;

export function firstLoanRequestError(error: {
  issues: ReadonlyArray<{ message: string }>;
}): string {
  return error.issues[0]?.message ?? "Invalid loan request";
}
