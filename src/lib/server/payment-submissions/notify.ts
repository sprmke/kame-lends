import { APP_NAME } from "$lib/brand";
import { resolveAppUrl } from "$lib/server/app-url";
import { db } from "$lib/server/db";
import {
  investors,
  loanInvestors,
  loanPaymentSubmissions,
  loans,
  users,
} from "$lib/server/db/schema";
import { sendNotificationEmail } from "$lib/server/email";
import {
  buildEmailCtaHtml,
  renderBrandedEmailShell,
} from "$lib/server/email/branded-email-shell";
import { escapeHtml } from "$lib/server/email/email-html";
import { formatEmailMoney } from "$lib/server/email/notifications";
import {
  getUserEmailPreferences,
  type ResolvedEmailPreferences,
} from "$lib/server/email/preferences";
import { getUserPushPreferences } from "$lib/server/push/preferences";
import { sendPushToUser } from "$lib/server/push/web-push";
import { and, eq, inArray, isNotNull } from "drizzle-orm";

export type PaymentSubmissionNotifyEvent =
  "submitted" | "confirmed" | "rejected" | "withdrawn";

export type PaymentSubmissionNotifyInput = {
  submissionId: number;
  event: PaymentSubmissionNotifyEvent;
  version: number;
  actorUserId: string;
  confirmedAmount?: number;
  reason?: string;
};

export type NotifyDeliveryResult = {
  sent: number;
  failed: number;
  skipped: number;
  errors: string[];
};

type RecipientRole = "owner" | "investor_fyi" | "borrower";

type NotifyRecipient = {
  userId: string;
  email: string | null;
  name: string | null;
  role: RecipientRole;
};

function fingerprint(
  submissionId: number,
  event: string,
  version: number,
): string {
  return `payment_submission:${submissionId}:${event}:${version}`;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 16px 0;font-size:15px;line-height:1.65;color:#333333;">${escapeHtml(text)}</p>`;
}

function greeting(name: string | null): string {
  const trimmed = name?.trim() ?? "";
  return trimmed ? `Hi ${escapeHtml(trimmed)},` : "Hi,";
}

function buildEmail(input: {
  subject: string;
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
    subject: input.subject,
    html: renderBrandedEmailShell({
      emailTitle: input.subject.replace(`${APP_NAME}: `, ""),
      unitLabel: input.unitLabel,
      bodyHtml: parts.join("\n"),
    }),
  };
}

function amountPhrase(
  amountPesos: number,
  prefs: ResolvedEmailPreferences,
): string {
  if (!prefs.includeAmounts) return "";
  return ` ${formatEmailMoney(amountPesos)}`;
}

function parseAmount(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

async function loadInvestorUserIds(loanId: number, ownerUserId: string) {
  const rows = await db
    .select({ investorUserId: investors.investorUserId })
    .from(loanInvestors)
    .innerJoin(investors, eq(investors.id, loanInvestors.investorId))
    .where(
      and(
        eq(loanInvestors.loanId, loanId),
        eq(investors.userId, ownerUserId),
        isNotNull(investors.investorUserId),
      ),
    );
  return rows
    .map((row) => row.investorUserId)
    .filter((id): id is string => Boolean(id));
}

async function loadProfiles(
  userIds: string[],
): Promise<Map<string, NotifyRecipient>> {
  const unique = [...new Set(userIds)];
  const map = new Map<string, NotifyRecipient>();
  if (unique.length === 0) return map;

  const rows = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(inArray(users.id, unique));

  for (const row of rows) {
    map.set(row.id, {
      userId: row.id,
      email: row.email,
      name: row.name,
      role: "owner",
    });
  }
  return map;
}

export async function sendPaymentSubmissionNotification(
  input: PaymentSubmissionNotifyInput,
): Promise<NotifyDeliveryResult> {
  const result: NotifyDeliveryResult = {
    sent: 0,
    failed: 0,
    skipped: 0,
    errors: [],
  };

  const submission = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, input.submissionId),
  });
  if (!submission) return result;

  const loan = await db.query.loans.findFirst({
    where: eq(loans.id, submission.loanId),
    columns: { id: true, loanName: true, userId: true },
  });
  if (!loan) return result;

  const finger = fingerprint(input.submissionId, input.event, input.version);
  const appUrl = resolveAppUrl();
  const reviewUrl = `${appUrl.replace(/\/$/, "")}/review`;
  const loanUrl = `${appUrl.replace(/\/$/, "")}/loans/${loan.id}`;
  const amountPesos = parseAmount(submission.amount);
  const payoff = submission.purpose === "payoff";
  const loanLabel = loan.loanName?.trim() || "loan";

  const recipients: NotifyRecipient[] = [];

  if (input.event === "submitted") {
    if (loan.userId !== input.actorUserId) {
      recipients.push({
        userId: loan.userId,
        email: null,
        name: null,
        role: "owner",
      });
    }
    const investorIds = await loadInvestorUserIds(loan.id, loan.userId);
    for (const userId of investorIds) {
      if (userId === input.actorUserId || userId === loan.userId) continue;
      recipients.push({
        userId,
        email: null,
        name: null,
        role: "investor_fyi",
      });
    }
  } else if (input.event === "confirmed" || input.event === "rejected") {
    if (submission.submittedByUserId !== input.actorUserId) {
      recipients.push({
        userId: submission.submittedByUserId,
        email: null,
        name: null,
        role: "borrower",
      });
    }
  }

  const missing = recipients.filter((row) => !row.email);
  if (missing.length > 0) {
    const profiles = await loadProfiles(missing.map((row) => row.userId));
    for (const recipient of recipients) {
      const profile = profiles.get(recipient.userId);
      if (profile) {
        recipient.email = profile.email;
        recipient.name = profile.name;
      }
    }
  }

  for (const recipient of recipients) {
    const emailPrefs = await getUserEmailPreferences(recipient.userId);
    const pushPrefs = await getUserPushPreferences(recipient.userId);
    const reviewGated =
      recipient.role === "owner" || recipient.role === "investor_fyi";

    let emailSubject = `${APP_NAME}: Payment update`;
    let emailIntro = `Update on ${loanLabel}.`;
    let pushBody = `Payment update: ${loanLabel}`;
    let ctaUrl = loanUrl;
    let ctaLabel = "View loan";
    let footnote: string | undefined;

    if (input.event === "submitted") {
      const amt = amountPhrase(amountPesos, emailPrefs);
      if (payoff) {
        emailSubject = `${APP_NAME}: Payoff claim to review`;
        emailIntro = `Borrower says ${loanLabel} is fully paid${amt}. Waiting for your confirmation.`;
        pushBody = `Payoff claim${amt}: ${loanLabel}`;
      } else {
        emailSubject = `${APP_NAME}: Payment to review`;
        emailIntro = `Borrower submitted a payment on ${loanLabel}${amt}.`;
        pushBody = `Payment submitted${amt}: ${loanLabel}`;
      }
      ctaUrl = reviewUrl;
      ctaLabel = "Review";
    } else if (input.event === "confirmed") {
      const confirmed =
        input.confirmedAmount ??
        parseAmount(submission.confirmedAmount ?? submission.amount);
      const amt = amountPhrase(confirmed, emailPrefs);
      emailSubject = `${APP_NAME}: Payment confirmed`;
      emailIntro = `Your payment on ${loanLabel} was confirmed${amt}.`;
      pushBody = `Payment confirmed${amt}: ${loanLabel}`;
    } else if (input.event === "rejected") {
      emailSubject = `${APP_NAME}: Payment declined`;
      emailIntro = `Your payment on ${loanLabel} was declined.`;
      pushBody = `Payment declined: ${loanLabel}`;
      footnote = input.reason?.trim()
        ? `Reason: ${input.reason.trim()}`
        : submission.decisionReason?.trim() || undefined;
    }

    const investorEmail =
      recipient.role === "investor_fyi" &&
      input.event === "submitted" &&
      payoff &&
      emailPrefs.emailEnabled &&
      emailPrefs.notifyReviewItems;

    const ownerEmail =
      recipient.role === "owner" &&
      emailPrefs.emailEnabled &&
      emailPrefs.notifyReviewItems;

    const borrowerEmail =
      recipient.role === "borrower" &&
      emailPrefs.emailEnabled &&
      emailPrefs.notifyReviewItems;

    const shouldEmail =
      input.event === "withdrawn"
        ? false
        : recipient.role === "investor_fyi"
          ? investorEmail
          : recipient.role === "owner"
            ? ownerEmail
            : borrowerEmail;

    if (shouldEmail && recipient.email) {
      const fyiPrefix = recipient.role === "investor_fyi" ? "FYI: " : "";
      const mail = buildEmail({
        subject: fyiPrefix + emailSubject,
        unitLabel: loanLabel,
        recipientName: recipient.name,
        intro:
          recipient.role === "investor_fyi" && payoff
            ? `Borrower says ${loanLabel} is fully paid. Waiting for owner confirmation.`
            : emailIntro,
        ctaLabel,
        ctaUrl,
        footnote,
      });
      const outcome = await sendNotificationEmail({
        to: recipient.email,
        userId: recipient.userId,
        fingerprint: finger,
        kind: "payment_submission",
        subject: mail.subject,
        html: mail.html,
      });
      if (outcome.status === "sent") result.sent += 1;
      else if (outcome.status === "failed") {
        result.failed += 1;
        if (outcome.error) result.errors.push(outcome.error);
      } else result.skipped += 1;
    }

    const shouldPush =
      input.event === "withdrawn"
        ? false
        : reviewGated
          ? pushPrefs.notifyReviewItems
          : pushPrefs.notifyReviewItems;

    if (shouldPush) {
      const path =
        recipient.role === "owner" || recipient.role === "investor_fyi"
          ? "/review"
          : `/loans/${loan.id}`;
      const body =
        recipient.role === "investor_fyi" ? `FYI: ${pushBody}` : pushBody;
      const pushOutcome = await sendPushToUser(
        recipient.userId,
        {
          title: APP_NAME,
          body,
          path,
          tag: finger,
        },
        { fingerprint: finger, kind: "payment_submission" },
      );
      if (pushOutcome.sent > 0) result.sent += pushOutcome.sent;
      else if (pushOutcome.failed > 0) result.failed += pushOutcome.failed;
      else if (pushOutcome.skipped) result.skipped += 1;
    }
  }

  return result;
}
