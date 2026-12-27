/**
 * Every API operation an agent token may use. Anything not listed here is
 * refused, even when the user could do it in the browser.
 *
 * Before adding one: the handler or a guard must limit it to records the user
 * owns, and money, deletes and anything another person sees are high risk.
 */
import { z } from "zod";
import type { AgentScopes } from "$lib/agent-access";
import {
  debtPaymentSchema,
  debtPeriodStatusSchema,
  debtWriteSchema,
} from "$lib/schemas/debt";
import { loanWriteSchema } from "$lib/schemas/loan";
import {
  loanRequestApproveSchema,
  loanRequestRejectSchema,
} from "$lib/schemas/loan-request";
import {
  consolidatePaymentSchema,
  disbursementSchema,
  loanStatusSchema,
  payTransactionSchema,
  periodPaymentSchema,
  receivedPaymentCreateSchema,
  receivedPaymentPatchSchema,
} from "$lib/schemas/payment";
import {
  paymentSubmissionConfirmSchema,
  paymentSubmissionRejectSchema,
} from "$lib/schemas/payment-submission";
import {
  ownsDebt,
  ownsDebtInvestor,
  ownsDebtPayment,
  ownsDebtPeriod,
  ownsInterestPeriod,
  ownsLoan,
  ownsLoanRequest,
  ownsPaymentSubmission,
  ownsReceivedPayment,
  withoutContractDetails,
  type AgentGuard,
} from "./ownership";
import {
  contactsQuery,
  duesQuery,
  loanRequestsQuery,
  loansQuery,
  submissionsQuery,
} from "./reads";

type JsonSchema = Record<string, unknown>;

export interface AgentOperation {
  id: string;
  title: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** SvelteKit route id. */
  route: string;
  access: "read" | "write";
  risk: "low" | "high";
  /** A lower limit than the token's own, for calls that store something. */
  perMinute?: number;
  guards?: AgentGuard[];
  note?: string;
  params?: Record<string, string>;
  query?: z.ZodType;
  body?: z.ZodType;
}

type OperationDetails = Pick<
  AgentOperation,
  "guards" | "note" | "params" | "query" | "body"
>;

const read = (
  id: string,
  title: string,
  route: string,
  details: OperationDetails = {},
): AgentOperation => ({
  id,
  title,
  method: "GET",
  route,
  access: "read",
  risk: "low",
  ...details,
});

const highRiskWrite = (
  id: string,
  title: string,
  method: AgentOperation["method"],
  route: string,
  details: OperationDetails = {},
): AgentOperation => ({
  id,
  title,
  method,
  route,
  access: "write",
  risk: "high",
  ...details,
});

const RECEIPT_NOTE =
  "Needs a receipt: receiptImageUrl or receipts[].imageUrl, as a storage ref from storage.upload or a data:image/ URL.";
const FULL_LOAN_NOTE =
  "Replaces the whole loan. Read loans.get first and send back every investor, period and payment with its id. A row you leave out is removed; when it has payments, that needs confirmRemovals: true.";
const VERSION_NOTE = "Send the version you last read.";

const acceptBody = z.object({ version: z.number().int().positive() });
const loanParam = { id: "Loan id" };
const periodParam = { id: "Interest period id, from loans.get" };
const paymentParam = { id: "Received payment id, from loans.get" };
const requestParam = { id: "Loan request id" };
const submissionParam = { id: "Payment submission id" };
const debtParam = { id: "Bank loan id" };
const debtPeriodParam = { id: "Bank loan period id, from debts.get" };
const debtPaymentParam = { id: "Bank loan payment id, from debts.get" };

export const AGENT_OPERATIONS: readonly AgentOperation[] = [
  read("manifest.get", "List operations", "/api/agent/manifest"),
  read("summary.get", "Get key numbers", "/api/agent/summary"),
  read("portfolio.get", "Get portfolio totals", "/api/agent/portfolio"),
  read("dues.list", "List upcoming or overdue dues", "/api/agent/dues", {
    query: duesQuery,
  }),
  read("loans.list", "List loans", "/api/agent/loans", { query: loansQuery }),
  read("loans.get", "Get a loan", "/api/loans/[id]", {
    guards: [ownsLoan],
    params: loanParam,
  }),
  read(
    "contacts.list",
    "List investors, borrowers or witnesses",
    "/api/agent/contacts",
    { query: contactsQuery },
  ),
  read("groups.list", "List loan groups", "/api/agent/groups"),
  read("debts.list", "List bank loans", "/api/agent/debts"),
  read("debts.get", "Get a bank loan", "/api/agent/debts/[id]", {
    guards: [ownsDebt],
    params: debtParam,
  }),
  read("loan_requests.list", "List loan requests", "/api/agent/loan-requests", {
    query: loanRequestsQuery,
  }),
  read(
    "payment_submissions.list",
    "List payments borrowers sent for review",
    "/api/agent/payment-submissions",
    { query: submissionsQuery },
  ),
  read(
    "payment_submissions.split",
    "Preview how a submitted payment splits",
    "/api/payment-submissions/[id]/split",
    { guards: [ownsPaymentSubmission], params: submissionParam },
  ),

  highRiskWrite("loans.create", "Create a loan", "POST", "/api/loans", {
    guards: [withoutContractDetails],
    note: `${RECEIPT_NOTE} One per investor whose money was sent.`,
    body: loanWriteSchema,
  }),
  highRiskWrite("loans.update", "Replace a loan", "PUT", "/api/loans/[id]", {
    guards: [ownsLoan, withoutContractDetails],
    note: FULL_LOAN_NOTE,
    params: loanParam,
    body: loanWriteSchema,
  }),
  highRiskWrite("loans.delete", "Delete a loan", "DELETE", "/api/loans/[id]", {
    guards: [ownsLoan],
    params: loanParam,
  }),
  highRiskWrite(
    "loans.set_status",
    "Complete or reopen a loan",
    "PATCH",
    "/api/loans/[id]/status",
    { guards: [ownsLoan], params: loanParam, body: loanStatusSchema },
  ),
  highRiskWrite(
    "disbursements.create",
    "Add money sent by an investor",
    "POST",
    "/api/loans/[id]/payments",
    {
      guards: [ownsLoan],
      note: RECEIPT_NOTE,
      params: loanParam,
      body: disbursementSchema,
    },
  ),
  highRiskWrite(
    "disbursements.mark_sent",
    "Mark an investor's money as sent",
    "POST",
    "/api/loans/[id]/pay-transaction",
    { guards: [ownsLoan], params: loanParam, body: payTransactionSchema },
  ),
  highRiskWrite(
    "payments.record",
    "Record a received payment",
    "POST",
    "/api/loans/[id]/received-payments",
    {
      guards: [ownsLoan],
      note: RECEIPT_NOTE,
      params: loanParam,
      body: receivedPaymentCreateSchema,
    },
  ),
  highRiskWrite(
    "payments.update",
    "Edit a received payment",
    "PATCH",
    "/api/received-payments/[id]",
    {
      guards: [ownsReceivedPayment],
      note: RECEIPT_NOTE,
      params: paymentParam,
      body: receivedPaymentPatchSchema,
    },
  ),
  highRiskWrite(
    "payments.delete",
    "Delete a received payment",
    "DELETE",
    "/api/received-payments/[id]",
    { guards: [ownsReceivedPayment], params: paymentParam },
  ),
  highRiskWrite(
    "interest_periods.set",
    "Set an interest period's status",
    "PATCH",
    "/api/interest-periods/[id]",
    {
      guards: [ownsInterestPeriod],
      note: `Completed records a payment. ${RECEIPT_NOTE}`,
      params: periodParam,
      body: periodPaymentSchema,
    },
  ),
  highRiskWrite(
    "interest_periods.consolidate",
    "Record one payment from an interest period on",
    "POST",
    "/api/interest-periods/[id]/consolidate-payment",
    {
      guards: [ownsInterestPeriod],
      note: RECEIPT_NOTE,
      params: periodParam,
      body: consolidatePaymentSchema,
    },
  ),
  highRiskWrite(
    "payment_submissions.confirm",
    "Confirm a borrower's payment",
    "POST",
    "/api/payment-submissions/[id]/confirm",
    {
      guards: [ownsPaymentSubmission],
      note: `Records the payment and tells the borrower. ${VERSION_NOTE}`,
      params: submissionParam,
      body: paymentSubmissionConfirmSchema,
    },
  ),
  highRiskWrite(
    "payment_submissions.reject",
    "Reject a borrower's payment",
    "POST",
    "/api/payment-submissions/[id]/reject",
    {
      guards: [ownsPaymentSubmission],
      note: `The borrower sees the reason. ${VERSION_NOTE}`,
      params: submissionParam,
      body: paymentSubmissionRejectSchema,
    },
  ),
  highRiskWrite(
    "loan_requests.accept",
    "Accept a loan request",
    "POST",
    "/api/loan-requests/[id]/accept",
    {
      guards: [ownsLoanRequest],
      note: `Tells the requester. ${VERSION_NOTE}`,
      params: requestParam,
      body: acceptBody,
    },
  ),
  highRiskWrite(
    "loan_requests.approve",
    "Approve a loan request and create the loan",
    "POST",
    "/api/loan-requests/[id]/approve",
    {
      guards: [ownsLoanRequest],
      note: `${RECEIPT_NOTE} ${VERSION_NOTE}`,
      params: requestParam,
      body: loanRequestApproveSchema,
    },
  ),
  highRiskWrite(
    "loan_requests.reject",
    "Reject a loan request",
    "POST",
    "/api/loan-requests/[id]/reject",
    {
      guards: [ownsLoanRequest],
      note: `The requester sees the reason. ${VERSION_NOTE}`,
      params: requestParam,
      body: loanRequestRejectSchema,
    },
  ),
  highRiskWrite("debts.create", "Create a bank loan", "POST", "/api/debts", {
    guards: [ownsDebtInvestor],
    body: debtWriteSchema,
  }),
  highRiskWrite(
    "debts.update",
    "Replace a bank loan",
    "PUT",
    "/api/debts/[id]",
    {
      guards: [ownsDebt, ownsDebtInvestor],
      params: debtParam,
      body: debtWriteSchema,
    },
  ),
  highRiskWrite(
    "debts.delete",
    "Delete a bank loan",
    "DELETE",
    "/api/debts/[id]",
    { guards: [ownsDebt], params: debtParam },
  ),
  highRiskWrite(
    "debt_periods.set",
    "Set a bank loan period's status",
    "PATCH",
    "/api/debt-interest-periods/[id]",
    {
      guards: [ownsDebtPeriod],
      note: "Completed records a payment.",
      params: debtPeriodParam,
      body: debtPeriodStatusSchema,
    },
  ),
  highRiskWrite(
    "debt_periods.consolidate",
    "Record one payment from a bank loan period on",
    "POST",
    "/api/debt-interest-periods/[id]/consolidate-payment",
    {
      guards: [ownsDebtPeriod],
      params: debtPeriodParam,
      body: debtPaymentSchema,
    },
  ),
  highRiskWrite(
    "debt_payments.update",
    "Edit a bank loan payment",
    "PATCH",
    "/api/debt-received-payments/[id]",
    {
      guards: [ownsDebtPayment],
      params: debtPaymentParam,
      body: debtPaymentSchema,
    },
  ),
  highRiskWrite(
    "debt_payments.delete",
    "Delete a bank loan payment",
    "DELETE",
    "/api/debt-received-payments/[id]",
    { guards: [ownsDebtPayment], params: debtPaymentParam },
  ),
  {
    id: "storage.upload",
    title: "Upload a receipt image",
    method: "POST",
    route: "/api/storage/upload",
    access: "write",
    risk: "low",
    perMinute: 10,
    note: "Send the raw JPEG, PNG or WebP bytes, at most 2 MB, with that Content-Type. 10 a minute. Returns storageRef.",
  },
];

const operationsByRoute = new Map(
  AGENT_OPERATIONS.map((operation) => [
    `${operation.method} ${operation.route}`,
    operation,
  ]),
);

export function findAgentOperation(
  method: string,
  routeId: string | null,
): AgentOperation | undefined {
  return operationsByRoute.get(`${method} ${routeId}`);
}

function jsonSchemaOf(schema: z.ZodType): JsonSchema {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
    override: ({ zodSchema, jsonSchema }) => {
      if (zodSchema._zod.def.type === "date") {
        Object.assign(jsonSchema, { type: "string", format: "date" });
      }
    },
  });
  if (rest.properties) delete rest.properties.contractCustomization;
  return rest;
}

const manifestOperations = AGENT_OPERATIONS.map(
  ({ id, title, method, route, access, risk, note, params, query, body }) => ({
    id,
    title,
    method,
    path: route.replace(/\[(\w+)\]/g, "{$1}"),
    access,
    risk,
    input: {
      ...(note ? { description: note } : {}),
      ...(params ? { params } : {}),
      ...(query ? { query: jsonSchemaOf(query) } : {}),
      ...(body ? { body: jsonSchemaOf(body) } : {}),
    },
  }),
);

export function agentManifest(
  account: { id: string; label: string },
  scopes: AgentScopes,
) {
  return {
    app: "kame-lends",
    version: 1,
    account,
    scopes,
    operations: manifestOperations,
  };
}
