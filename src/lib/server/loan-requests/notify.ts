import { APP_NAME } from "$lib/brand";
import { resolveAppUrl } from "$lib/server/app-url";
import { db } from "$lib/server/db";
import {
  investors,
  loanGroupMembers,
  loanGroups,
  loanRequests,
  users,
} from "$lib/server/db/schema";
import { sendNotificationEmail } from "$lib/server/email";
import {
  buildEmailCtaHtml,
  renderBrandedEmailShell,
} from "$lib/server/email/branded-email-shell";
import { formatEmailMoney } from "$lib/server/email/notifications";
import { escapeHtml } from "$lib/server/email/email-html";
import {
  getUserEmailPreferences,
  type ResolvedEmailPreferences,
} from "$lib/server/email/preferences";
import { getUserPushPreferences } from "$lib/server/push/preferences";
import { sendPushToUser } from "$lib/server/push/web-push";
import { and, eq, inArray, isNotNull } from "drizzle-orm";

export type LoanRequestNotifyEvent =
  | "submitted"
  | "accepted"
  | "approved"
  | "rejected"
  | "withdrawn_group_deleted"
  | "funds_disputed";

export type LoanRequestNotifyInput = {
  requestId: number;
  event: LoanRequestNotifyEvent;
  version: number;
  actorUserId: string;
};

export type NotifyDeliveryResult = {
  sent: number;
  failed: number;
  skipped: number;
  errors: string[];
};

type NotifyUser = {
  userId: string;
  email: string | null;
  name: string | null;
  role: "approver" | "fyi" | "requester";
};

function requestFingerprint(
  requestId: number,
  event: string,
  version: number,
): string {
  return `loan_request:${requestId}:${event}:${version}`;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 16px 0;font-size:15px;line-height:1.65;color:#333333;">${escapeHtml(text)}</p>`;
}

function greeting(name: string | null): string {
  const trimmed = name?.trim() ?? "";
  return trimmed ? `Hi ${escapeHtml(trimmed)},` : "Hi,";
}

function buildLoanRequestEmail(input: {
  title: string;
  unitLabel: string;
  recipientName: string | null;
  intro: string;
  ctaLabel: string;
  ctaUrl: string;
  footnote?: string;
}): { subject: string; html: string } {
  const parts = [
    paragraph(greeting(input.recipientName)),
    paragraph(input.intro),
    buildEmailCtaHtml(input.ctaLabel, input.ctaUrl),
  ];
  if (input.footnote) {
    parts.push(
      `<p style="margin:16px 0 0 0;font-size:13px;line-height:1.55;color:#64748b;">${escapeHtml(input.footnote)}</p>`,
    );
  }
  return {
    subject: input.title,
    html: renderBrandedEmailShell({
      emailTitle: input.title.replace(`${APP_NAME}: `, ""),
      unitLabel: input.unitLabel,
      bodyHtml: parts.filter(Boolean).join("\n"),
    }),
  };
}

function amountLine(
  amountPesos: number,
  prefs: ResolvedEmailPreferences,
): string {
  if (!prefs.includeAmounts) return "";
  return ` for ${formatEmailMoney(amountPesos)}`;
}

async function loadRequest(requestId: number) {
  const row = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, requestId),
  });
  if (!row) return null;

  const profileIds = [row.workspaceOwnerUserId, row.requesterUserId].filter(
    Boolean,
  );
  const profiles = await usersByIds(profileIds);
  const requester = profiles.get(row.requesterUserId);

  return {
    ...row,
    requester: requester
      ? { id: requester.userId, email: requester.email, name: requester.name }
      : null,
  };
}

async function resolveApprovers(request: {
  workspaceOwnerUserId: string;
  groupId: number | null;
}): Promise<string[]> {
  const ids = new Set<string>([request.workspaceOwnerUserId]);
  if (request.groupId != null) {
    const group = await db.query.loanGroups.findFirst({
      where: eq(loanGroups.id, request.groupId),
      columns: { creatorUserId: true },
    });
    if (
      group?.creatorUserId &&
      group.creatorUserId !== request.workspaceOwnerUserId
    ) {
      ids.add(group.creatorUserId);
    }
  }
  return [...ids];
}

async function resolveGroupInvestorFyiUserIds(
  workspaceOwnerUserId: string,
  groupId: number,
  exclude: Set<string>,
): Promise<string[]> {
  const members = await db
    .select({ userId: loanGroupMembers.userId })
    .from(loanGroupMembers)
    .where(eq(loanGroupMembers.groupId, groupId));
  const memberIds = members.map((row) => row.userId).filter(Boolean);
  if (memberIds.length === 0) return [];

  const investorRows = await db
    .select({ investorUserId: investors.investorUserId })
    .from(investors)
    .where(
      and(
        eq(investors.userId, workspaceOwnerUserId),
        inArray(investors.investorUserId, memberIds),
        isNotNull(investors.investorUserId),
      ),
    );

  return investorRows
    .map((row) => row.investorUserId)
    .filter((id): id is string => Boolean(id))
    .filter((id) => !exclude.has(id));
}

async function usersByIds(userIds: string[]): Promise<Map<string, NotifyUser>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Map();

  const rows = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(inArray(users.id, unique));

  const map = new Map<string, NotifyUser>();
  for (const row of rows) {
    map.set(row.id, {
      userId: row.id,
      email: row.email,
      name: row.name,
      role: "approver",
    });
  }
  return map;
}

function parseAmount(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function eventCopy(
  event: LoanRequestNotifyEvent,
  loanName: string,
  requesterName: string,
  amountPesos: number,
  prefs: ResolvedEmailPreferences,
  extras: { reason?: string | null; groupName?: string | null },
): {
  emailSubject: string;
  emailIntro: string;
  pushBody: string;
  ctaLabel: string;
  ctaPath: string;
  footnote?: string;
} {
  const amt = amountLine(amountPesos, prefs);
  const groupBit = extras.groupName ? ` in ${extras.groupName.trim()}` : "";

  switch (event) {
    case "submitted":
      return {
        emailSubject: `${APP_NAME}: Loan request to review`,
        emailIntro: `${requesterName.trim() || "A borrower"} submitted a loan request${groupBit}${amt}.`,
        pushBody: `Loan request${groupBit}${amt}`,
        ctaLabel: "Review",
        ctaPath: "/review",
      };
    case "accepted":
      return {
        emailSubject: `${APP_NAME}: Loan request accepted`,
        emailIntro: `Your loan request for ${loanName.trim() || "a loan"} was accepted. Transfer is pending.`,
        pushBody: `Request accepted: ${loanName.trim() || "loan"}`,
        ctaLabel: "View request",
        ctaPath: "",
      };
    case "approved":
      return {
        emailSubject: `${APP_NAME}: Loan request approved`,
        emailIntro: `Your loan request for ${loanName.trim() || "a loan"} was approved.`,
        pushBody: `Request approved: ${loanName.trim() || "loan"}`,
        ctaLabel: "View request",
        ctaPath: "",
      };
    case "rejected":
      return {
        emailSubject: `${APP_NAME}: Loan request declined`,
        emailIntro: `Your loan request for ${loanName.trim() || "a loan"} was declined.`,
        pushBody: `Request declined: ${loanName.trim() || "loan"}`,
        ctaLabel: "View request",
        ctaPath: "",
        footnote: extras.reason?.trim()
          ? `Reason: ${extras.reason.trim()}`
          : undefined,
      };
    case "withdrawn_group_deleted":
      return {
        emailSubject: `${APP_NAME}: Loan request withdrawn`,
        emailIntro: `Your pending loan request for ${loanName.trim() || "a loan"} was withdrawn because the group was deleted.`,
        pushBody: `Request withdrawn: ${loanName.trim() || "loan"}`,
        ctaLabel: "View request",
        ctaPath: "",
      };
    case "funds_disputed":
      return {
        emailSubject: `${APP_NAME}: Borrower has not confirmed funds`,
        emailIntro: `The borrower says they have not received transfer funds for ${loanName.trim() || "a loan"} yet.`,
        pushBody: `Funds not confirmed: ${loanName.trim() || "loan"}`,
        ctaLabel: "Review",
        ctaPath: "/review",
      };
    default:
      return {
        emailSubject: `${APP_NAME}: Loan request update`,
        emailIntro: `Update on ${loanName.trim() || "a loan request"}.`,
        pushBody: loanName.trim() || "Loan request",
        ctaLabel: "Open",
        ctaPath: "",
      };
  }
}

export async function sendLoanRequestNotification(
  input: LoanRequestNotifyInput,
): Promise<NotifyDeliveryResult> {
  const result: NotifyDeliveryResult = {
    sent: 0,
    failed: 0,
    skipped: 0,
    errors: [],
  };

  const request = await loadRequest(input.requestId);
  if (!request) return result;

  const fingerprint = requestFingerprint(
    input.requestId,
    input.event,
    input.version,
  );
  const appUrl = resolveAppUrl();
  const detailPath = `/loans/requests/${input.requestId}`;
  const amountPesos = parseAmount(request.requestedAmount);
  const requesterName = request.requester?.name ?? "Borrower";

  let groupName: string | null = null;
  if (request.groupId != null) {
    const group = await db.query.loanGroups.findFirst({
      where: eq(loanGroups.id, request.groupId),
      columns: { name: true },
    });
    groupName = group?.name ?? null;
  }

  const recipients: NotifyUser[] = [];

  if (input.event === "submitted") {
    const approverIds = await resolveApprovers(request);
    for (const id of approverIds) {
      if (id === input.actorUserId) continue;
      recipients.push({
        userId: id,
        email: null,
        name: null,
        role: "approver",
      });
    }
    if (request.groupId != null) {
      const exclude = new Set([input.actorUserId, ...approverIds]);
      const fyiIds = await resolveGroupInvestorFyiUserIds(
        request.workspaceOwnerUserId,
        request.groupId,
        exclude,
      );
      for (const id of fyiIds) {
        recipients.push({ userId: id, email: null, name: null, role: "fyi" });
      }
    }
  } else if (
    input.event === "accepted" ||
    input.event === "approved" ||
    input.event === "rejected" ||
    input.event === "withdrawn_group_deleted"
  ) {
    if (request.requesterUserId !== input.actorUserId) {
      recipients.push({
        userId: request.requesterUserId,
        email: request.requester?.email ?? null,
        name: request.requester?.name ?? null,
        role: "requester",
      });
    }
  } else if (input.event === "funds_disputed") {
    const approverIds = await resolveApprovers(request);
    for (const id of approverIds) {
      if (id === input.actorUserId) continue;
      recipients.push({
        userId: id,
        email: null,
        name: null,
        role: "approver",
      });
    }
  }

  const missingProfiles = recipients.filter((r) => !r.email);
  if (missingProfiles.length > 0) {
    const profileMap = await usersByIds(missingProfiles.map((r) => r.userId));
    for (const recipient of recipients) {
      const loaded = profileMap.get(recipient.userId);
      if (loaded) {
        recipient.email = loaded.email;
        recipient.name = loaded.name;
      }
    }
  }

  const approvalFootnote =
    input.event === "approved" && request.approvalChanges?.length
      ? `Approved with changes (${request.approvalChanges.length} field${request.approvalChanges.length === 1 ? "" : "s"} updated).`
      : undefined;

  for (const recipient of recipients) {
    const emailPrefs = await getUserEmailPreferences(recipient.userId);
    const pushPrefs = await getUserPushPreferences(recipient.userId);

    const reviewGated =
      recipient.role === "approver" || recipient.role === "fyi";

    const copy = eventCopy(
      input.event,
      request.loanName,
      requesterName,
      amountPesos,
      emailPrefs,
      {
        reason: request.decisionReason,
        groupName,
      },
    );

    const ctaPath = copy.ctaPath || detailPath;
    const ctaUrl = `${appUrl.replace(/\/$/, "")}${ctaPath}`;

    if (reviewGated) {
      if (
        emailPrefs.emailEnabled &&
        emailPrefs.notifyReviewItems &&
        recipient.email
      ) {
        const fyiPrefix = recipient.role === "fyi" ? "FYI: " : "";
        const email = buildLoanRequestEmail({
          title: fyiPrefix + copy.emailSubject,
          unitLabel: request.loanName.trim() || APP_NAME,
          intro: copy.emailIntro,
          recipientName: recipient.name,
          ctaLabel: copy.ctaLabel,
          ctaUrl,
          footnote: copy.footnote,
        });
        const outcome = await sendNotificationEmail({
          to: recipient.email,
          userId: recipient.userId,
          fingerprint,
          kind: "loan_request",
          subject: email.subject,
          html: email.html,
        });
        if (outcome.status === "sent") result.sent += 1;
        else if (outcome.status === "failed") {
          result.failed += 1;
          if (outcome.error) result.errors.push(outcome.error);
        } else result.skipped += 1;
      }

      if (pushPrefs.notifyReviewItems) {
        const pushOutcome = await sendPushToUser(
          recipient.userId,
          {
            title: APP_NAME,
            body:
              recipient.role === "fyi"
                ? `FYI: ${copy.pushBody}`
                : copy.pushBody,
            path: ctaPath,
            tag: fingerprint,
          },
          { fingerprint, kind: "loan_request" },
        );
        if (pushOutcome.sent > 0) result.sent += pushOutcome.sent;
        else if (pushOutcome.failed > 0) result.failed += pushOutcome.failed;
        else if (pushOutcome.skipped) result.skipped += 1;
      }
    } else {
      if (emailPrefs.emailEnabled && recipient.email) {
        const email = buildLoanRequestEmail({
          title: copy.emailSubject,
          unitLabel: request.loanName.trim() || APP_NAME,
          intro: copy.emailIntro,
          recipientName: recipient.name,
          ctaLabel: copy.ctaLabel,
          ctaUrl,
          footnote: copy.footnote ?? approvalFootnote,
        });
        const outcome = await sendNotificationEmail({
          to: recipient.email,
          userId: recipient.userId,
          fingerprint,
          kind: "loan_request",
          subject: email.subject,
          html: email.html,
        });
        if (outcome.status === "sent") result.sent += 1;
        else if (outcome.status === "failed") {
          result.failed += 1;
          if (outcome.error) result.errors.push(outcome.error);
        } else result.skipped += 1;
      }

      const pushOutcome = await sendPushToUser(
        recipient.userId,
        {
          title: APP_NAME,
          body: copy.pushBody,
          path: detailPath,
          tag: fingerprint,
        },
        { fingerprint, kind: "loan_request" },
      );
      if (pushOutcome.sent > 0) result.sent += pushOutcome.sent;
      else if (pushOutcome.failed > 0) result.failed += pushOutcome.failed;
      else if (pushOutcome.skipped) result.skipped += 1;
    }
  }

  return result;
}
