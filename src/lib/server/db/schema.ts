import {
  pgTable,
  text,
  serial,
  integer,
  bigint,
  decimal,
  timestamp,
  boolean,
  jsonb,
  pgEnum,
  primaryKey,
  index,
  unique,
  uniqueIndex,
  uuid,
  smallint,
  check,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import type { AdapterAccount } from "@auth/core/adapters";
import type { ReceiptExtractedData } from "$lib/receipt-extraction-types";
import type { PaymentReceipt } from "$lib/payment-receipts";
import type { AgentScopes } from "$lib/agent-access";

// Enums
export const userRoleEnum = pgEnum("user_role", [
  "admin",
  "investor",
  "borrower",
  "witness",
]);
export const loanTypeEnum = pgEnum("loan_type", [
  "Lot Title",
  "OR/CR",
  "Agent",
]);
export const loanStatusEnum = pgEnum("loan_status", [
  "Partially Funded",
  "Fully Funded",
  "Overdue",
  "Completed",
]);
export const transactionTypeEnum = pgEnum("transaction_type", ["Investment"]);
export const transactionDirectionEnum = pgEnum("transaction_direction", [
  "In",
  "Out",
]);
export const interestTypeEnum = pgEnum("interest_type", ["rate", "fixed"]);
export const interestPeriodStatusEnum = pgEnum("interest_period_status", [
  "Pending",
  "Incomplete",
  "Completed",
  "Overdue",
]);
export const debtInterestIntervalEnum = pgEnum("debt_interest_interval", [
  "Daily",
  "Weekly",
  "Monthly",
  "Annually",
]);
export const signingPartyRoleEnum = pgEnum("signing_party_role", [
  "borrower",
  "lender",
  "witness_1",
  "witness_2",
]);
export const groupRulePartyTypeEnum = pgEnum("group_rule_party_type", [
  "investor",
  "borrower",
]);
export const groupCalendarStatusEnum = pgEnum("group_calendar_status", [
  "provisioning",
  "active",
  "error",
]);
export const groupTelegramStatusEnum = pgEnum("group_telegram_status", [
  "disconnected",
  "connected",
  "bot_removed",
]);
export const groupNotificationStatusEnum = pgEnum("group_notification_status", [
  "claimed",
  "sent",
  "failed",
]);
export const integrationJobStatusEnum = pgEnum("integration_job_status", [
  "pending",
  "running",
  "done",
  "failed",
]);
export const loanRequestStatusEnum = pgEnum("loan_request_status", [
  "pending",
  "accepted",
  "approved",
  "rejected",
  "withdrawn",
]);
export const paymentSubmissionStatusEnum = pgEnum("payment_submission_status", [
  "pending",
  "confirmed",
  "rejected",
  "withdrawn",
]);

// Investors Table
export const investors = pgTable(
  "investors",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    investorUserId: text("investor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    contactNumber: text("contact_number"),
    address: text("address"),
    validIdUrl: text("valid_id_url"),
    eSignatureUrl: text("e_signature_url"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("investors_user_id_idx").on(table.userId),
    investorUserIdIdx: index("investors_investor_user_id_idx").on(
      table.investorUserId,
    ),
    workspacePartyUnique: uniqueIndex("investors_workspace_party_user_uidx")
      .on(table.userId, table.investorUserId)
      .where(sql`${table.investorUserId} IS NOT NULL`),
    workspaceNameUnique: uniqueIndex("investors_workspace_name_uidx").on(
      table.userId,
      sql`lower(regexp_replace(btrim(${table.name}), '[[:space:]]+', ' ', 'g'))`,
    ),
  }),
);

// Borrowers Table
export const borrowers = pgTable(
  "borrowers",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    borrowerUserId: text("borrower_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    contactNumber: text("contact_number"),
    email: text("email"),
    address: text("address"),
    notes: text("notes"),
    validIdUrl: text("valid_id_url"),
    eSignatureUrl: text("e_signature_url"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("borrowers_user_id_idx").on(table.userId),
    borrowerUserIdIdx: index("borrowers_borrower_user_id_idx").on(
      table.borrowerUserId,
    ),
    workspacePartyUnique: uniqueIndex("borrowers_workspace_party_user_uidx")
      .on(table.userId, table.borrowerUserId)
      .where(sql`${table.borrowerUserId} IS NOT NULL`),
    workspaceNameUnique: uniqueIndex("borrowers_workspace_name_uidx").on(
      table.userId,
      sql`lower(regexp_replace(btrim(${table.name}), '[[:space:]]+', ' ', 'g'))`,
    ),
  }),
);

// Reusable contract witnesses
export const witnesses = pgTable(
  "witnesses",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    witnessUserId: text("witness_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    email: text("email"),
    contactNumber: text("contact_number"),
    address: text("address"),
    validIdUrl: text("valid_id_url"),
    eSignatureUrl: text("e_signature_url"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("witnesses_user_id_idx").on(table.userId),
    witnessUserIdIdx: index("witnesses_witness_user_id_idx").on(
      table.witnessUserId,
    ),
    userNameIdx: index("witnesses_user_name_idx").on(table.userId, table.name),
    workspacePartyUnique: uniqueIndex("witnesses_workspace_party_user_uidx")
      .on(table.userId, table.witnessUserId)
      .where(sql`${table.witnessUserId} IS NOT NULL`),
    workspaceNameUnique: uniqueIndex("witnesses_workspace_name_uidx").on(
      table.userId,
      sql`lower(regexp_replace(btrim(${table.name}), '[[:space:]]+', ' ', 'g'))`,
    ),
  }),
);

// Loans Table
export const loans = pgTable(
  "loans",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    borrowerId: integer("borrower_id").references(() => borrowers.id, {
      onDelete: "restrict",
    }),
    loanName: text("loan_name").notNull(),
    type: loanTypeEnum("type").notNull(),
    status: loanStatusEnum("status").notNull().default("Fully Funded"),
    dueDate: timestamp("due_date").notNull(),
    freeLotSqm: integer("free_lot_sqm"),
    notes: text("notes"),
    profitType: interestTypeEnum("profit_type").notNull().default("rate"),
    profitValue: decimal("profit_value", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    /** Soft delete (D-8). Reads must filter `deleted_at IS NULL`. */
    deletedAt: timestamp("deleted_at"),
    /** Real completion date for capital reporting (RPT-02). */
    completedAt: timestamp("completed_at"),
    /** Manual override, currently only "Completed" with a reason (D-7). */
    statusOverride: text("status_override"),
    statusReason: text("status_reason"),
    waivedAmount: decimal("waived_amount", { precision: 15, scale: 2 }),
  },
  (table) => ({
    userIdIdx: index("loans_user_id_idx").on(table.userId),
    borrowerIdIdx: index("loans_borrower_id_idx").on(table.borrowerId),
    dueDateIdx: index("loans_due_date_idx").on(table.dueDate),
  }),
);

// Loan Contracts (persisted customization for signing)
export const loanContracts = pgTable("loan_contracts", {
  id: serial("id").primaryKey(),
  loanId: integer("loan_id")
    .references(() => loans.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  customization: jsonb("customization").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Loan Signing Invitations (shareable e-signature links per party)
export const loanSigningInvitations = pgTable(
  "loan_signing_invitations",
  {
    id: serial("id").primaryKey(),
    loanId: integer("loan_id")
      .references(() => loans.id, { onDelete: "cascade" })
      .notNull(),
    contractId: integer("contract_id")
      .references(() => loanContracts.id, { onDelete: "cascade" })
      .notNull(),
    token: text("token").unique(),
    partyRole: signingPartyRoleEnum("party_role").notNull(),
    investorId: integer("investor_id").references(() => investors.id, {
      onDelete: "set null",
    }),
    witnessId: integer("witness_id").references(() => witnesses.id, {
      onDelete: "set null",
    }),
    partyName: text("party_name").notNull(),
    partyEmail: text("party_email"),
    signatureDataUrl: text("signature_data_url"),
    signedAt: timestamp("signed_at"),
    consentedAt: timestamp("consented_at"),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    loanIdIdx: index("loan_signing_invitations_loan_id_idx").on(table.loanId),
    witnessIdIdx: index("loan_signing_invitations_witness_id_idx").on(
      table.witnessId,
    ),
  }),
);

// Loan Investors (Junction Table)
export const loanInvestors = pgTable(
  "loan_investors",
  {
    id: serial("id").primaryKey(),
    loanId: integer("loan_id")
      .references(() => loans.id, { onDelete: "cascade" })
      .notNull(),
    investorId: integer("investor_id")
      .references(() => investors.id, { onDelete: "cascade" })
      .notNull(),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    interestRate: decimal("interest_rate", {
      precision: 15,
      scale: 2,
    }).notNull(),
    interestType: interestTypeEnum("interest_type").notNull().default("rate"),
    sentDate: timestamp("sent_date").notNull(),
    isPaid: boolean("is_paid").notNull().default(true),
    hasMultipleInterest: boolean("has_multiple_interest")
      .notNull()
      .default(false),
    profitType: interestTypeEnum("profit_type").notNull().default("rate"),
    profitValue: decimal("profit_value", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    /** Evidence of the investor's fund transfer (`data:` URL legacy or `storage:` R2 ref). */
    receiptImageUrl: text("receipt_image_url"),
    /** AI-extracted snapshot from receiptImageUrl at upload time; kept for audit even if fields are later hand-edited. */
    receiptExtractedData: jsonb(
      "receipt_extracted_data",
    ).$type<ReceiptExtractedData | null>(),
    /** Soft delete (D-8). */
    deletedAt: timestamp("deleted_at"),
    /** All fund-transfer receipts for this disbursement. First item mirrors the legacy columns. */
    receipts: jsonb("receipts")
      .$type<PaymentReceipt[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    loanIdIdx: index("loan_investors_loan_id_idx").on(table.loanId),
    investorIdIdx: index("loan_investors_investor_id_idx").on(table.investorId),
  }),
);

// Per-user commission on a loan (private to the user who set it).
export const loanUserCommissions = pgTable(
  "loan_user_commissions",
  {
    id: serial("id").primaryKey(),
    loanId: integer("loan_id")
      .references(() => loans.id, { onDelete: "cascade" })
      .notNull(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    profitType: interestTypeEnum("profit_type").notNull().default("rate"),
    profitValue: decimal("profit_value", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    loanUserUnique: unique("loan_user_commissions_loan_user_unique").on(
      table.loanId,
      table.userId,
    ),
    userIdIdx: index("loan_user_commissions_user_id_idx").on(table.userId),
    loanIdIdx: index("loan_user_commissions_loan_id_idx").on(table.loanId),
  }),
);

// Loan Witnesses (Junction Table — witness profit per loan)
export const loanWitnesses = pgTable(
  "loan_witnesses",
  {
    id: serial("id").primaryKey(),
    loanId: integer("loan_id")
      .references(() => loans.id, { onDelete: "cascade" })
      .notNull(),
    witnessId: integer("witness_id")
      .references(() => witnesses.id, { onDelete: "cascade" })
      .notNull(),
    profitType: interestTypeEnum("profit_type").notNull().default("rate"),
    profitValue: decimal("profit_value", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    loanIdIdx: index("loan_witnesses_loan_id_idx").on(table.loanId),
    witnessIdIdx: index("loan_witnesses_witness_id_idx").on(table.witnessId),
    loanWitnessUnique: unique("loan_witnesses_loan_witness_unique").on(
      table.loanId,
      table.witnessId,
    ),
  }),
);

// Loan Groups (shared loan sets with derived membership, calendar, Telegram)
export const loanGroups = pgTable(
  "loan_groups",
  {
    id: serial("id").primaryKey(),
    creatorUserId: text("creator_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** UI label: Description */
    notes: text("notes"),
    color: text("color").notNull().default("orange"),
    /** Interest stat card for owners. Creator always sees it. */
    showInterestToOwners: boolean("show_interest_to_owners")
      .notNull()
      .default(true),
    /** Interest stat card for investors. Creator always sees it. */
    showInterestToInvestors: boolean("show_interest_to_investors")
      .notNull()
      .default(true),
    /** Interest stat card for borrowers. Creator always sees it. */
    showInterestToBorrowers: boolean("show_interest_to_borrowers")
      .notNull()
      .default(true),
    /** Interest stat card for witnesses. Creator always sees it. */
    showInterestToWitnesses: boolean("show_interest_to_witnesses")
      .notNull()
      .default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    creatorUserIdIdx: index("loan_groups_creator_user_id_idx").on(
      table.creatorUserId,
    ),
    creatorNameIdx: index("loan_groups_creator_user_id_name_idx").on(
      table.creatorUserId,
      table.name,
    ),
  }),
);

// Loan Group Loans (Junction Table)
export const loanGroupLoans = pgTable(
  "loan_group_loans",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .references(() => loanGroups.id, { onDelete: "cascade" })
      .notNull(),
    loanId: integer("loan_id")
      .references(() => loans.id, { onDelete: "cascade" })
      .notNull(),
    addedByUserId: text("added_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** 'manual' | 'rule' */
    source: text("source").notNull().default("manual"),
    addedAt: timestamp("added_at").defaultNow().notNull(),
  },
  (table) => ({
    groupIdIdx: index("loan_group_loans_group_id_idx").on(table.groupId),
    loanIdIdx: index("loan_group_loans_loan_id_idx").on(table.loanId),
    groupLoanUnique: unique("loan_group_loans_group_loan_unique").on(
      table.groupId,
      table.loanId,
    ),
  }),
);

/** Derived membership cache: rewritten only by recomputeGroupMembers. */
export const loanGroupMembers = pgTable(
  "loan_group_members",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .references(() => loanGroups.id, { onDelete: "cascade" })
      .notNull(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    partyRoles: text("party_roles")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    syncedAt: timestamp("synced_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    groupIdIdx: index("loan_group_members_group_id_idx").on(table.groupId),
    userIdIdx: index("loan_group_members_user_id_idx").on(table.userId),
    groupUserUnique: unique("loan_group_members_group_user_unique").on(
      table.groupId,
      table.userId,
    ),
  }),
);

/** Smart group rules: auto-add future loans for a contact. */
export const loanGroupRules = pgTable(
  "loan_group_rules",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .references(() => loanGroups.id, { onDelete: "cascade" })
      .notNull(),
    partyType: groupRulePartyTypeEnum("party_type").notNull(),
    contactId: integer("contact_id").notNull(),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    groupIdIdx: index("loan_group_rules_group_id_idx").on(table.groupId),
    partyContactIdx: index("loan_group_rules_party_contact_idx").on(
      table.partyType,
      table.contactId,
    ),
    groupPartyContactUnique: unique(
      "loan_group_rules_group_party_contact_unique",
    ).on(table.groupId, table.partyType, table.contactId),
  }),
);

/** Default contract witnesses for loans in this group. A contract holds two. */
export const loanGroupDefaultWitnesses = pgTable(
  "loan_group_default_witnesses",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .references(() => loanGroups.id, { onDelete: "cascade" })
      .notNull(),
    witnessId: integer("witness_id")
      .references(() => witnesses.id, { onDelete: "cascade" })
      .notNull(),
    autoSign: boolean("auto_sign").notNull().default(false),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    groupIdIdx: index("loan_group_default_witnesses_group_idx").on(
      table.groupId,
    ),
    groupWitnessUnique: unique(
      "loan_group_default_witnesses_group_witness_unique",
    ).on(table.groupId, table.witnessId),
  }),
);

export const groupCalendars = pgTable("group_calendars", {
  groupId: integer("group_id")
    .primaryKey()
    .references(() => loanGroups.id, { onDelete: "cascade" }),
  googleCalendarId: text("google_calendar_id").unique(),
  status: groupCalendarStatusEnum("status").notNull().default("provisioning"),
  lastEventSyncAt: timestamp("last_event_sync_at"),
  lastAclSyncAt: timestamp("last_acl_sync_at"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const groupTelegramSettings = pgTable(
  "group_telegram_settings",
  {
    groupId: integer("group_id")
      .primaryKey()
      .references(() => loanGroups.id, { onDelete: "cascade" }),
    chatId: text("chat_id"),
    chatTitle: text("chat_title"),
    chatType: text("chat_type"),
    status: groupTelegramStatusEnum("status").notNull().default("disconnected"),
    enabled: boolean("enabled").notNull().default(true),
    notifyUpcoming: boolean("notify_upcoming").notNull().default(true),
    reminderDays: integer("reminder_days")
      .array()
      .notNull()
      .default(sql`'{3,1}'::integer[]`),
    notifyDueToday: boolean("notify_due_today").notNull().default(true),
    notifyOverdue: boolean("notify_overdue").notNull().default(true),
    overdueRepeatEveryDays: integer("overdue_repeat_every_days")
      .notNull()
      .default(1),
    notifyDailyDigest: boolean("notify_daily_digest").notNull().default(false),
    notifyActivity: boolean("notify_activity").notNull().default(true),
    includeAmounts: boolean("include_amounts").notNull().default(true),
    notifyUnsigned: boolean("notify_unsigned").notNull().default(true),
    signingReminderIntervalHours: integer("signing_reminder_interval_hours")
      .notNull()
      .default(1),
    requireBorrowerSignature: boolean("require_borrower_signature")
      .notNull()
      .default(true),
    requireInvestorSignature: boolean("require_investor_signature")
      .notNull()
      .default(true),
    requireWitnessSignature: boolean("require_witness_signature")
      .notNull()
      .default(false),
    botToken: text("bot_token"),
    templates: jsonb("templates")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    linkedByUserId: text("linked_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    linkedAt: timestamp("linked_at"),
    lastSentAt: timestamp("last_sent_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    chatIdUnique: uniqueIndex("group_telegram_settings_chat_id_unique")
      .on(table.chatId)
      .where(sql`${table.chatId} IS NOT NULL`),
  }),
);

export const telegramLinkTokens = pgTable(
  "telegram_link_tokens",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .references(() => loanGroups.id, { onDelete: "cascade" })
      .notNull(),
    tokenHash: text("token_hash").notNull(),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    tokenHashUnique: uniqueIndex("telegram_link_tokens_token_hash_unique").on(
      table.tokenHash,
    ),
    groupIdIdx: index("telegram_link_tokens_group_id_idx").on(table.groupId),
  }),
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    deviceLabel: text("device_label"),
    failureCount: integer("failure_count").notNull().default(0),
    disabledAt: timestamp("disabled_at"),
    lastSuccessAt: timestamp("last_success_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    endpointUnique: unique("push_subscriptions_endpoint_unique").on(
      table.endpoint,
    ),
    userIdIdx: index("push_subscriptions_user_id_idx").on(table.userId),
  }),
);

export const pushNotificationLog = pgTable(
  "push_notification_log",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    kind: text("kind").notNull(),
    status: groupNotificationStatusEnum("status").notNull().default("claimed"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    sentAt: timestamp("sent_at"),
  },
  (table) => ({
    userFingerprintUnique: unique(
      "push_notification_log_user_fingerprint_unique",
    ).on(table.userId, table.fingerprint),
    statusCreatedAtIdx: index("push_notification_log_status_created_at_idx").on(
      table.status,
      table.createdAt,
    ),
  }),
);

export const userPushPreferences = pgTable("user_push_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  notifyUpcoming: boolean("notify_upcoming").notNull().default(true),
  reminderDays: integer("reminder_days").array().notNull().default([3, 1]),
  notifyDueToday: boolean("notify_due_today").notNull().default(true),
  notifyOverdue: boolean("notify_overdue").notNull().default(true),
  notifyActivity: boolean("notify_activity").notNull().default(true),
  notifySigning: boolean("notify_signing").notNull().default(true),
  notifyReviewItems: boolean("notify_review_items").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const userEmailPreferences = pgTable("user_email_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  emailEnabled: boolean("email_enabled").notNull().default(true),
  notifyActivity: boolean("notify_activity").notNull().default(true),
  notifySigningRequests: boolean("notify_signing_requests")
    .notNull()
    .default(true),
  notifySigningReminders: boolean("notify_signing_reminders")
    .notNull()
    .default(true),
  signingReminderFirstAfterDays: integer("signing_reminder_first_after_days")
    .notNull()
    .default(3),
  signingReminderRepeatEveryDays: integer("signing_reminder_repeat_every_days")
    .notNull()
    .default(3),
  notifyDueReminders: boolean("notify_due_reminders").notNull().default(true),
  reminderDays: integer("reminder_days").array().notNull().default([3, 1]),
  notifyDueToday: boolean("notify_due_today").notNull().default(true),
  notifyOverdue: boolean("notify_overdue").notNull().default(true),
  overdueRepeatEveryDays: integer("overdue_repeat_every_days")
    .notNull()
    .default(3),
  includeAmounts: boolean("include_amounts").notNull().default(true),
  notifyReviewItems: boolean("notify_review_items").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const emailNotificationLog = pgTable(
  "email_notification_log",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    recipientEmail: text("recipient_email").notNull(),
    fingerprint: text("fingerprint").notNull(),
    kind: text("kind").notNull(),
    status: groupNotificationStatusEnum("status").notNull().default("claimed"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    sentAt: timestamp("sent_at"),
  },
  (table) => ({
    recipientFingerprintUnique: unique(
      "email_notification_log_recipient_fingerprint_unique",
    ).on(table.recipientEmail, table.fingerprint),
    statusCreatedAtIdx: index(
      "email_notification_log_status_created_at_idx",
    ).on(table.status, table.createdAt),
    recipientEmailIdx: index("email_notification_log_recipient_email_idx").on(
      table.recipientEmail,
    ),
    kindIdx: index("email_notification_log_kind_idx").on(table.kind),
  }),
);

export const userSigningPreferences = pgTable("user_signing_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  autoAttachSignature: boolean("auto_attach_signature")
    .notNull()
    .default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const groupNotificationLog = pgTable(
  "group_notification_log",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .references(() => loanGroups.id, { onDelete: "cascade" })
      .notNull(),
    fingerprint: text("fingerprint").notNull(),
    kind: text("kind").notNull(),
    status: groupNotificationStatusEnum("status").notNull().default("claimed"),
    attempts: integer("attempts").notNull().default(0),
    telegramMessageId: text("telegram_message_id"),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    sentAt: timestamp("sent_at"),
  },
  (table) => ({
    groupFingerprintUnique: unique(
      "group_notification_log_group_fingerprint_unique",
    ).on(table.groupId, table.fingerprint),
    statusCreatedAtIdx: index(
      "group_notification_log_status_created_at_idx",
    ).on(table.status, table.createdAt),
  }),
);

/** Outbox for Google Calendar and Telegram side effects. groupId has no FK. */
export const integrationJobs = pgTable(
  "integration_jobs",
  {
    id: bigint("id", { mode: "number" })
      .generatedAlwaysAsIdentity()
      .primaryKey(),
    kind: text("kind").notNull(),
    groupId: integer("group_id"),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    dedupeKey: text("dedupe_key"),
    status: integrationJobStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    runAfter: timestamp("run_after").defaultNow().notNull(),
    lockedAt: timestamp("locked_at"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    activeDedupeUnique: uniqueIndex("integration_jobs_active_dedupe_unique")
      .on(table.dedupeKey)
      .where(
        sql`${table.status} IN ('pending', 'running') AND ${table.dedupeKey} IS NOT NULL`,
      ),
    statusRunAfterIdx: index("integration_jobs_status_run_after_idx").on(
      table.status,
      table.runAfter,
    ),
  }),
);

// Interest Periods Table (for multiple interest due dates)
export const interestPeriods = pgTable(
  "interest_periods",
  {
    id: serial("id").primaryKey(),
    loanInvestorId: integer("loan_investor_id")
      .references(() => loanInvestors.id, { onDelete: "cascade" })
      .notNull(),
    dueDate: timestamp("due_date").notNull(),
    interestRate: decimal("interest_rate", {
      precision: 15,
      scale: 2,
    }).notNull(),
    interestType: interestTypeEnum("interest_type").notNull().default("rate"),
    status: interestPeriodStatusEnum("status").notNull().default("Pending"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    loanInvestorIdIdx: index("interest_periods_loan_investor_id_idx").on(
      table.loanInvestorId,
    ),
    // The conditional constraint in 0042 is the production guard. Keeping it
    // in schema.ts gives fresh databases (CI, local bootstrap) the same rule.
    loanInvestorDueDateUnique: unique(
      "interest_periods_loan_investor_due_date_unique",
    ).on(table.loanInvestorId, table.dueDate),
  }),
);

// Received Payments (payments received back from borrower, per loan investor)
export const receivedPayments = pgTable(
  "received_payments",
  {
    id: serial("id").primaryKey(),
    loanInvestorId: integer("loan_investor_id")
      .references(() => loanInvestors.id, { onDelete: "cascade" })
      .notNull(),
    /** When set, this receipt applies toward this interest period (partial or full). */
    interestPeriodId: integer("interest_period_id").references(
      () => interestPeriods.id,
      {
        onDelete: "set null",
      },
    ),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    receivedDate: timestamp("received_date").notNull(),
    /** Evidence of the borrower's repayment (`data:` URL legacy or `storage:` R2 ref). */
    receiptImageUrl: text("receipt_image_url"),
    /** AI-extracted snapshot from receiptImageUrl at upload time; kept for audit even if fields are later hand-edited. */
    receiptExtractedData: jsonb(
      "receipt_extracted_data",
    ).$type<ReceiptExtractedData | null>(),
    /** All repayment receipts for this payment. First item mirrors the legacy columns. */
    receipts: jsonb("receipts")
      .$type<PaymentReceipt[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    notes: text("notes"),
    /** Set when this payment was confirmed from a borrower payment submission. FK in migration 0049. */
    sourceSubmissionId: integer("source_submission_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    /** Soft delete (D-8). */
    deletedAt: timestamp("deleted_at"),
  },
  (table) => ({
    loanInvestorIdIdx: index("received_payments_loan_investor_id_idx").on(
      table.loanInvestorId,
    ),
    sourceSubmissionIdIdx: index(
      "received_payments_source_submission_id_idx",
    ).on(table.sourceSubmissionId),
  }),
);

// Debts Table
export const debts = pgTable(
  "debts",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    investorId: integer("investor_id")
      .references(() => investors.id, { onDelete: "cascade" })
      .notNull(),
    name: text("name").notNull(),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    date: timestamp("date").notNull(),
    interestRate: decimal("interest_rate", {
      precision: 15,
      scale: 6,
    }).notNull(),
    interestInterval: debtInterestIntervalEnum("interest_interval")
      .notNull()
      .default("Monthly"),
    durationMonths: integer("duration_months").notNull().default(12),
    additionalFees: jsonb("additional_fees")
      .$type<Array<{ label: string; amount: string }>>()
      .default([]),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    /** Soft delete (D-8). */
    deletedAt: timestamp("deleted_at"),
  },
  (table) => ({
    userIdIdx: index("debts_user_id_idx").on(table.userId),
    investorIdIdx: index("debts_investor_id_idx").on(table.investorId),
  }),
);

// Debt interest periods (scheduled interest due per payment period)
export const debtInterestPeriods = pgTable(
  "debt_interest_periods",
  {
    id: serial("id").primaryKey(),
    debtId: integer("debt_id")
      .references(() => debts.id, { onDelete: "cascade" })
      .notNull(),
    periodNumber: integer("period_number").notNull(),
    dueDate: timestamp("due_date").notNull(),
    expectedInstallment: decimal("expected_installment", {
      precision: 15,
      scale: 2,
    }).notNull(),
    status: interestPeriodStatusEnum("status").notNull().default("Pending"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    debtIdIdx: index("debt_interest_periods_debt_id_idx").on(table.debtId),
  }),
);

// Debt received payments (interest payments per debt period)
export const debtReceivedPayments = pgTable(
  "debt_received_payments",
  {
    id: serial("id").primaryKey(),
    debtInterestPeriodId: integer("debt_interest_period_id")
      .references(() => debtInterestPeriods.id, { onDelete: "cascade" })
      .notNull(),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    receivedDate: timestamp("received_date").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    /** Soft delete (D-8). */
    deletedAt: timestamp("deleted_at"),
  },
  (table) => ({
    periodIdIdx: index("debt_received_payments_period_id_idx").on(
      table.debtInterestPeriodId,
    ),
  }),
);

// Cross-instance cache epochs (PERF-02)
export const cacheEpochs = pgTable("cache_epochs", {
  key: text("key").primaryKey(),
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

// Idempotency keys for money-creating requests (DATA-09)
export const idempotencyKeys = pgTable("idempotency_keys", {
  key: text("key").primaryKey(),
  userId: text("user_id").notNull(),
  route: text("route").notNull(),
  responseStatus: integer("response_status"),
  responseBody: jsonb("response_body"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

// Money audit events (DATA-07)
export const moneyAuditEvents = pgTable(
  "money_audit_events",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id"),
    loanId: integer("loan_id"),
    action: text("action").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    reason: text("reason"),
  },
  (table) => ({
    loanIdIdx: index("money_audit_events_loan_id_idx").on(
      table.loanId,
      table.at,
    ),
    entityIdx: index("money_audit_events_entity_idx").on(
      table.entityType,
      table.entityId,
      table.at,
    ),
  }),
);

// Transactions Table
export const transactions = pgTable(
  "transactions",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    investorId: integer("investor_id")
      .references(() => investors.id, { onDelete: "cascade" })
      .notNull(),
    loanId: integer("loan_id").references(() => loans.id, {
      onDelete: "cascade",
    }),
    date: timestamp("date").notNull(),
    type: transactionTypeEnum("type").notNull(),
    direction: transactionDirectionEnum("direction").notNull(),
    name: text("name").notNull(),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    balance: decimal("balance", { precision: 15, scale: 2 }).notNull(),
    notes: text("notes"),
    transactionIndex: integer("transaction_index"),
    transactionTotal: integer("transaction_total"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("transactions_user_id_idx").on(table.userId),
    investorIdIdx: index("transactions_investor_id_idx").on(table.investorId),
    loanIdIdx: index("transactions_loan_id_idx").on(table.loanId),
    dateIdx: index("transactions_date_idx").on(table.date),
  }),
);

// Auth.js Tables
export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
  role: userRoleEnum("role"),
});

/** Bank / QR details for receiving loan payments. Visible to borrowers on loan detail only. */
export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bankName: text("bank_name").notNull(),
    accountNumber: text("account_number").notNull(),
    qrCodeUrl: text("qr_code_url"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("payment_methods_user_id_idx").on(table.userId),
  }),
);

export const loanTemplates = pgTable(
  "loan_templates",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    loanName: text("loan_name").notNull(),
    nameMode: text("name_mode").notNull().default("static"),
    type: loanTypeEnum("type").notNull(),
    borrowerId: integer("borrower_id").references(() => borrowers.id, {
      onDelete: "set null",
    }),
    borrowerIds: jsonb("borrower_ids").$type<number[]>().notNull().default([]),
    investors: jsonb("investors")
      .$type<{ investorId: number; interestValue: string }[]>()
      .notNull()
      .default([]),
    groupIds: jsonb("group_ids").$type<number[]>().notNull().default([]),
    interestType: interestTypeEnum("interest_type").notNull().default("rate"),
    interestValue: decimal("interest_value", { precision: 15, scale: 2 })
      .notNull()
      .default("10"),
    termDays: integer("term_days"),
    notes: text("notes"),
    freeLotSqm: integer("free_lot_sqm"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userNameUnique: uniqueIndex("loan_templates_user_name_uidx").on(
      table.userId,
      table.name,
    ),
  }),
);

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => ({
    compoundKey: primaryKey({
      columns: [account.provider, account.providerAccountId],
    }),
  }),
);

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (vt) => ({
    compoundKey: primaryKey({ columns: [vt.identifier, vt.token] }),
  }),
);

// Relations
export const borrowersRelations = relations(borrowers, ({ one, many }) => ({
  user: one(users, {
    fields: [borrowers.userId],
    references: [users.id],
  }),
  borrowerUser: one(users, {
    fields: [borrowers.borrowerUserId],
    references: [users.id],
  }),
  loans: many(loans),
}));

export const witnessesRelations = relations(witnesses, ({ one, many }) => ({
  user: one(users, {
    fields: [witnesses.userId],
    references: [users.id],
  }),
  witnessUser: one(users, {
    fields: [witnesses.witnessUserId],
    references: [users.id],
  }),
  loanWitnesses: many(loanWitnesses),
  signingInvitations: many(loanSigningInvitations),
}));

export const loanWitnessesRelations = relations(loanWitnesses, ({ one }) => ({
  loan: one(loans, {
    fields: [loanWitnesses.loanId],
    references: [loans.id],
  }),
  witness: one(witnesses, {
    fields: [loanWitnesses.witnessId],
    references: [witnesses.id],
  }),
}));

export const investorsRelations = relations(investors, ({ one, many }) => ({
  user: one(users, {
    fields: [investors.userId],
    references: [users.id],
  }),
  investorUser: one(users, {
    fields: [investors.investorUserId],
    references: [users.id],
  }),
  loanInvestors: many(loanInvestors),
  transactions: many(transactions),
  debts: many(debts),
}));

export const loansRelations = relations(loans, ({ one, many }) => ({
  user: one(users, {
    fields: [loans.userId],
    references: [users.id],
  }),
  borrower: one(borrowers, {
    fields: [loans.borrowerId],
    references: [borrowers.id],
  }),
  loanContract: one(loanContracts, {
    fields: [loans.id],
    references: [loanContracts.loanId],
  }),
  loanInvestors: many(loanInvestors),
  loanWitnesses: many(loanWitnesses),
  userCommissions: many(loanUserCommissions),
  signingInvitations: many(loanSigningInvitations),
  transactions: many(transactions),
  groupLoans: many(loanGroupLoans),
}));

export const loanUserCommissionsRelations = relations(
  loanUserCommissions,
  ({ one }) => ({
    loan: one(loans, {
      fields: [loanUserCommissions.loanId],
      references: [loans.id],
    }),
    user: one(users, {
      fields: [loanUserCommissions.userId],
      references: [users.id],
    }),
  }),
);

export const loanContractsRelations = relations(
  loanContracts,
  ({ one, many }) => ({
    loan: one(loans, {
      fields: [loanContracts.loanId],
      references: [loans.id],
    }),
    signingInvitations: many(loanSigningInvitations),
  }),
);

export const loanSigningInvitationsRelations = relations(
  loanSigningInvitations,
  ({ one }) => ({
    loan: one(loans, {
      fields: [loanSigningInvitations.loanId],
      references: [loans.id],
    }),
    contract: one(loanContracts, {
      fields: [loanSigningInvitations.contractId],
      references: [loanContracts.id],
    }),
    investor: one(investors, {
      fields: [loanSigningInvitations.investorId],
      references: [investors.id],
    }),
    witness: one(witnesses, {
      fields: [loanSigningInvitations.witnessId],
      references: [witnesses.id],
    }),
  }),
);

export const loanInvestorsRelations = relations(
  loanInvestors,
  ({ one, many }) => ({
    loan: one(loans, {
      fields: [loanInvestors.loanId],
      references: [loans.id],
    }),
    investor: one(investors, {
      fields: [loanInvestors.investorId],
      references: [investors.id],
    }),
    interestPeriods: many(interestPeriods),
    receivedPayments: many(receivedPayments),
  }),
);

export const receivedPaymentsRelations = relations(
  receivedPayments,
  ({ one }) => ({
    loanInvestor: one(loanInvestors, {
      fields: [receivedPayments.loanInvestorId],
      references: [loanInvestors.id],
    }),
    interestPeriod: one(interestPeriods, {
      fields: [receivedPayments.interestPeriodId],
      references: [interestPeriods.id],
    }),
  }),
);

export const interestPeriodsRelations = relations(
  interestPeriods,
  ({ one, many }) => ({
    loanInvestor: one(loanInvestors, {
      fields: [interestPeriods.loanInvestorId],
      references: [loanInvestors.id],
    }),
    linkedReceivedPayments: many(receivedPayments),
  }),
);

export const loanGroupsRelations = relations(loanGroups, ({ one, many }) => ({
  creator: one(users, {
    fields: [loanGroups.creatorUserId],
    references: [users.id],
  }),
  groupLoans: many(loanGroupLoans),
  members: many(loanGroupMembers),
  rules: many(loanGroupRules),
  defaultWitnesses: many(loanGroupDefaultWitnesses),
  calendar: one(groupCalendars, {
    fields: [loanGroups.id],
    references: [groupCalendars.groupId],
  }),
  telegram: one(groupTelegramSettings, {
    fields: [loanGroups.id],
    references: [groupTelegramSettings.groupId],
  }),
}));

export const loanGroupLoansRelations = relations(loanGroupLoans, ({ one }) => ({
  group: one(loanGroups, {
    fields: [loanGroupLoans.groupId],
    references: [loanGroups.id],
  }),
  loan: one(loans, {
    fields: [loanGroupLoans.loanId],
    references: [loans.id],
  }),
  addedBy: one(users, {
    fields: [loanGroupLoans.addedByUserId],
    references: [users.id],
  }),
}));

export const loanGroupMembersRelations = relations(
  loanGroupMembers,
  ({ one }) => ({
    group: one(loanGroups, {
      fields: [loanGroupMembers.groupId],
      references: [loanGroups.id],
    }),
    user: one(users, {
      fields: [loanGroupMembers.userId],
      references: [users.id],
    }),
  }),
);

export const loanGroupDefaultWitnessesRelations = relations(
  loanGroupDefaultWitnesses,
  ({ one }) => ({
    group: one(loanGroups, {
      fields: [loanGroupDefaultWitnesses.groupId],
      references: [loanGroups.id],
    }),
    witness: one(witnesses, {
      fields: [loanGroupDefaultWitnesses.witnessId],
      references: [witnesses.id],
    }),
  }),
);

export const loanGroupRulesRelations = relations(loanGroupRules, ({ one }) => ({
  group: one(loanGroups, {
    fields: [loanGroupRules.groupId],
    references: [loanGroups.id],
  }),
  createdBy: one(users, {
    fields: [loanGroupRules.createdByUserId],
    references: [users.id],
  }),
}));

export const groupCalendarsRelations = relations(groupCalendars, ({ one }) => ({
  group: one(loanGroups, {
    fields: [groupCalendars.groupId],
    references: [loanGroups.id],
  }),
}));

export const groupTelegramSettingsRelations = relations(
  groupTelegramSettings,
  ({ one }) => ({
    group: one(loanGroups, {
      fields: [groupTelegramSettings.groupId],
      references: [loanGroups.id],
    }),
    linkedBy: one(users, {
      fields: [groupTelegramSettings.linkedByUserId],
      references: [users.id],
    }),
  }),
);

export const telegramLinkTokensRelations = relations(
  telegramLinkTokens,
  ({ one }) => ({
    group: one(loanGroups, {
      fields: [telegramLinkTokens.groupId],
      references: [loanGroups.id],
    }),
  }),
);

export const groupNotificationLogRelations = relations(
  groupNotificationLog,
  ({ one }) => ({
    group: one(loanGroups, {
      fields: [groupNotificationLog.groupId],
      references: [loanGroups.id],
    }),
  }),
);

export const debtsRelations = relations(debts, ({ one, many }) => ({
  user: one(users, {
    fields: [debts.userId],
    references: [users.id],
  }),
  investor: one(investors, {
    fields: [debts.investorId],
    references: [investors.id],
  }),
  interestPeriods: many(debtInterestPeriods),
}));

export const debtInterestPeriodsRelations = relations(
  debtInterestPeriods,
  ({ one, many }) => ({
    debt: one(debts, {
      fields: [debtInterestPeriods.debtId],
      references: [debts.id],
    }),
    receivedPayments: many(debtReceivedPayments),
  }),
);

export const debtReceivedPaymentsRelations = relations(
  debtReceivedPayments,
  ({ one }) => ({
    debtInterestPeriod: one(debtInterestPeriods, {
      fields: [debtReceivedPayments.debtInterestPeriodId],
      references: [debtInterestPeriods.id],
    }),
  }),
);

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
  investor: one(investors, {
    fields: [transactions.investorId],
    references: [investors.id],
  }),
  loan: one(loans, {
    fields: [transactions.loanId],
    references: [loans.id],
  }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  accounts: many(accounts),
  sessions: many(sessions),
  investors: many(investors),
  borrowers: many(borrowers),
  loans: many(loans),
  transactions: many(transactions),
  debts: many(debts),
  paymentMethods: many(paymentMethods),
  loanTemplates: many(loanTemplates),
  loanGroups: many(loanGroups),
  loanGroupMemberships: many(loanGroupMembers),
  loanUserCommissions: many(loanUserCommissions),
  signingPreferences: one(userSigningPreferences, {
    fields: [users.id],
    references: [userSigningPreferences.userId],
  }),
}));

export const paymentMethodsRelations = relations(paymentMethods, ({ one }) => ({
  user: one(users, {
    fields: [paymentMethods.userId],
    references: [users.id],
  }),
}));

export const loanTemplatesRelations = relations(loanTemplates, ({ one }) => ({
  user: one(users, {
    fields: [loanTemplates.userId],
    references: [users.id],
  }),
  borrower: one(borrowers, {
    fields: [loanTemplates.borrowerId],
    references: [borrowers.id],
  }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: timestamp("window_start", { mode: "date" }).notNull(),
});

/** Append-only AI call log (one row per model call or cache hit). No prompt or response bodies. */
export const aiUsageEvents = pgTable(
  "ai_usage_events",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    feature: text("feature").notNull(),
    provider: text("provider"),
    model: text("model"),
    promptId: text("prompt_id"),
    promptVersion: text("prompt_version"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    estCostUsd: decimal("est_cost_usd", { precision: 10, scale: 6 })
      .notNull()
      .default("0"),
    latencyMs: integer("latency_ms"),
    status: text("status").notNull(),
    errorCode: text("error_code"),
    fallbackUsed: boolean("fallback_used").notNull().default(false),
    cacheHit: boolean("cache_hit").notNull().default(false),
    /** Assistant turn linkage (nullable; receipt calls leave these null). */
    conversationId: uuid("conversation_id"),
    messageId: uuid("message_id"),
    rounds: integer("rounds"),
    toolCalls: integer("tool_calls"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    userCreatedIdx: index("ai_usage_events_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
    createdIdx: index("ai_usage_events_created_idx").on(table.createdAt),
  }),
);

/** Per-user structured AI results keyed by sha256(prompt@version + model + input). */
export const aiResponseCache = pgTable(
  "ai_response_cache",
  {
    cacheKey: text("cache_key").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    feature: text("feature").notNull(),
    result: jsonb("result").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  },
  (table) => ({
    expiresIdx: index("ai_response_cache_expires_idx").on(table.expiresAt),
  }),
);

/** One chat thread per row. Always owned by exactly one user. */
export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    agent: text("agent").notNull().default("assistant"),
    title: text("title").notNull().default("New chat"),
    pinnedContext: jsonb("pinned_context").$type<unknown[]>(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { mode: "date" }),
    deletedAt: timestamp("deleted_at", { mode: "date" }),
  },
  (table) => ({
    userUpdatedIdx: index("ai_conversations_user_updated_idx").on(
      table.userId,
      table.updatedAt,
    ),
  }),
);

/** One message per row. `blocks` holds the render-ready typed union. */
export const aiMessages = pgTable(
  "ai_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    /** Denormalized so ownership checks never rely on the join alone. */
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    status: text("status").notNull().default("complete"),
    text: text("text").notNull().default(""),
    blocks: jsonb("blocks").$type<unknown[]>().notNull().default([]),
    attachments: jsonb("attachments").$type<unknown[]>().notNull().default([]),
    toolTrace: jsonb("tool_trace").$type<unknown[]>().notNull().default([]),
    promptId: text("prompt_id"),
    promptVersion: text("prompt_version"),
    model: text("model"),
    provider: text("provider"),
    rounds: integer("rounds").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    estCostUsd: decimal("est_cost_usd", { precision: 10, scale: 6 })
      .notNull()
      .default("0"),
    latencyBreakdown: jsonb("latency_breakdown").$type<unknown>(),
    guardMode: text("guard_mode"),
    feedback: smallint("feedback"),
    feedbackReason: text("feedback_reason"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    conversationCreatedIdx: index("ai_messages_conversation_created_idx").on(
      table.conversationId,
      table.createdAt,
    ),
  }),
);

export type LoanRequestPayload = {
  proposedInterestPeriods?: Array<{
    dueDate: string;
    interestRate: number;
    interestType: "rate" | "fixed";
  }>;
  preferredInvestorIds?: number[];
  witnessIds?: number[];
  borrowerMessage?: string | null;
};

export const loanRequests = pgTable(
  "loan_requests",
  {
    id: serial("id").primaryKey(),
    workspaceOwnerUserId: text("workspace_owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    requesterUserId: text("requester_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    groupId: integer("group_id").references(() => loanGroups.id, {
      onDelete: "set null",
    }),
    borrowerId: integer("borrower_id").references(() => borrowers.id, {
      onDelete: "set null",
    }),
    status: loanRequestStatusEnum("status").notNull().default("pending"),
    loanName: text("loan_name").notNull(),
    type: loanTypeEnum("type").notNull(),
    dueDate: timestamp("due_date").notNull(),
    freeLotSqm: integer("free_lot_sqm"),
    notes: text("notes"),
    requestedAmount: decimal("requested_amount", {
      precision: 15,
      scale: 2,
    }).notNull(),
    proposedInterestType: interestTypeEnum("proposed_interest_type")
      .notNull()
      .default("rate"),
    proposedInterestRate: decimal("proposed_interest_rate", {
      precision: 15,
      scale: 2,
    })
      .notNull()
      .default("0"),
    payload: jsonb("payload")
      .$type<LoanRequestPayload>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    payloadVersion: integer("payload_version").notNull().default(1),
    version: integer("version").notNull().default(1),
    decidedByUserId: text("decided_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    acceptedAt: timestamp("accepted_at"),
    decidedAt: timestamp("decided_at"),
    fundsAcknowledgedAt: timestamp("funds_acknowledged_at"),
    fundsDisputedAt: timestamp("funds_disputed_at"),
    decisionReason: text("decision_reason"),
    approvalChanges: jsonb("approval_changes").$type<Array<{
      field: string;
      from: unknown;
      to: unknown;
    }> | null>(),
    approvedLoanId: integer("approved_loan_id")
      .unique()
      .references(() => loans.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    workspaceStatusIdx: index("loan_requests_workspace_status_idx").on(
      table.workspaceOwnerUserId,
      table.status,
    ),
    requesterStatusIdx: index("loan_requests_requester_status_idx").on(
      table.requesterUserId,
      table.status,
    ),
    groupStatusIdx: index("loan_requests_group_status_idx").on(
      table.groupId,
      table.status,
    ),
  }),
);

export const loanPaymentSubmissions = pgTable(
  "loan_payment_submissions",
  {
    id: serial("id").primaryKey(),
    loanId: integer("loan_id")
      .notNull()
      .references(() => loans.id, { onDelete: "cascade" }),
    submittedByUserId: text("submitted_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    borrowerId: integer("borrower_id").references(() => borrowers.id, {
      onDelete: "set null",
    }),
    status: paymentSubmissionStatusEnum("status").notNull().default("pending"),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    paidDate: timestamp("paid_date").notNull(),
    paidToPaymentMethodId: integer("paid_to_payment_method_id").references(
      () => paymentMethods.id,
      { onDelete: "set null" },
    ),
    paidToLabel: text("paid_to_label"),
    referenceNumber: text("reference_number"),
    purpose: text("purpose").notNull().default("next_due"),
    interestPeriodId: integer("interest_period_id").references(
      () => interestPeriods.id,
      { onDelete: "set null" },
    ),
    notes: text("notes"),
    receipts: jsonb("receipts")
      .$type<PaymentReceipt[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    receiptExtractedData: jsonb(
      "receipt_extracted_data",
    ).$type<ReceiptExtractedData | null>(),
    outstandingAtSubmit: decimal("outstanding_at_submit", {
      precision: 15,
      scale: 2,
    }).notNull(),
    version: integer("version").notNull().default(1),
    decidedByUserId: text("decided_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    decidedAt: timestamp("decided_at"),
    decisionReason: text("decision_reason"),
    confirmedAmount: decimal("confirmed_amount", { precision: 15, scale: 2 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    loanStatusIdx: index("loan_payment_submissions_loan_status_idx").on(
      table.loanId,
      table.status,
    ),
    submitterStatusIdx: index(
      "loan_payment_submissions_submitter_status_idx",
    ).on(table.submittedByUserId, table.status),
  }),
);

/** Append-only tool audit. No arguments values and no results. */
export const aiToolCalls = pgTable(
  "ai_tool_calls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => aiMessages.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tool: text("tool").notNull(),
    argsHash: text("args_hash").notNull(),
    ok: boolean("ok").notNull(),
    errorCode: text("error_code"),
    rowCount: integer("row_count").notNull().default(0),
    truncated: boolean("truncated").notNull().default(false),
    latencyMs: integer("latency_ms").notNull().default(0),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    toolCreatedIdx: index("ai_tool_calls_tool_created_idx").on(
      table.tool,
      table.createdAt,
    ),
  }),
);

/** A user's own API tokens for their agents. Only the hash is stored. */
export const agentTokens = pgTable(
  "agent_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    scopes: text("scopes").$type<AgentScopes>().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => ({
    tokenHashUnique: uniqueIndex("agent_tokens_token_hash_unique").on(
      table.tokenHash,
    ),
    userIdIdx: index("agent_tokens_user_id_idx").on(table.userId),
    scopesCheck: check(
      "agent_tokens_scopes_check",
      sql`${table.scopes} IN ('read', 'read write')`,
    ),
  }),
);

/** One row per write a token attempted. Path only: no query string, no body. */
export const agentWriteEvents = pgTable(
  "agent_write_events",
  {
    id: serial("id").primaryKey(),
    tokenId: uuid("token_id")
      .notNull()
      .references(() => agentTokens.id, { onDelete: "cascade" }),
    operation: text("operation").notNull(),
    path: text("path").notNull(),
    /** Null when the request never finished. */
    status: integer("status"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => ({
    tokenCreatedIdx: index("agent_write_events_token_created_idx").on(
      table.tokenId,
      table.createdAt,
    ),
  }),
);
