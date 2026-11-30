/**
 * Zod schemas for borrower payment submissions.
 */
import { z } from "zod";
import { firstSchemaError } from "$lib/schemas/payment";

const numeric = z
  .union([z.string(), z.number()])
  .refine(
    (value) => value !== "" && Number.isFinite(Number(value)),
    "Must be a number",
  )
  .transform((value) => Number(value));

const positive = numeric.refine((value) => value > 0, "Must be greater than 0");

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

const optionalId = z.preprocess((value) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : Number.NaN;
}, z.number().int().positive().nullable());

export const paymentSubmissionPurposeSchema = z.enum([
  "next_due",
  "interest_period",
  "payoff",
  "other",
]);

const receiptRowSchema = z
  .object({
    imageUrl: z.string().trim().min(1, "Receipt image is required."),
    extractedData: z.unknown().optional(),
  })
  .passthrough();

const receiptsMinOne = z
  .array(receiptRowSchema)
  .min(1, "Upload at least one receipt.");

export const paymentSubmissionWriteSchema = z.object({
  amount: positive,
  paidDate: dateInput,
  purpose: paymentSubmissionPurposeSchema.default("next_due"),
  interestPeriodId: optionalId.optional().default(null),
  paidToPaymentMethodId: optionalId.optional().default(null),
  referenceNumber: optionalText.optional(),
  notes: optionalText.optional(),
  receipts: receiptsMinOne,
  receiptImageUrl: z.unknown().optional(),
  receiptExtractedData: z.unknown().optional().nullable(),
  version: z.coerce.number().int().positive().optional(),
});

export const paymentSubmissionPatchSchema = paymentSubmissionWriteSchema.extend(
  {
    version: z.coerce.number().int().positive(),
  },
);

export const paymentSubmissionWithdrawSchema = z.object({
  version: z.coerce.number().int().positive(),
});

export const paymentSubmissionSplitRowSchema = z.object({
  loanInvestorId: z.coerce.number().int().positive(),
  interestPeriodId: optionalId,
  amount: positive,
});

export const paymentSubmissionConfirmSchema = z.object({
  version: z.coerce.number().int().positive(),
  confirmedAmount: positive.optional(),
  split: z.array(paymentSubmissionSplitRowSchema).min(1).optional(),
  decisionNote: optionalText.optional(),
});

export const paymentSubmissionRejectSchema = z.object({
  version: z.coerce.number().int().positive(),
  reason: z.string().trim().min(1, "A reason is required").max(500),
});

export type PaymentSubmissionWrite = z.infer<
  typeof paymentSubmissionWriteSchema
>;
export type PaymentSubmissionConfirm = z.infer<
  typeof paymentSubmissionConfirmSchema
>;

export function firstPaymentSubmissionError(
  error: Parameters<typeof firstSchemaError>[0],
): string {
  return firstSchemaError(error);
}
