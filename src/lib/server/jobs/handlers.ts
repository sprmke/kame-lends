import { registerJobHandler, type JobRow } from "$lib/server/jobs/runner";
import { recomputeGroupMembers } from "$lib/server/group-access";

async function handleMembersRecompute(job: JobRow) {
  if (job.groupId == null) return;
  await recomputeGroupMembers(job.groupId);
}

async function handleCalendarProvision(job: JobRow) {
  if (job.groupId == null) return;
  const { provisionGroupCalendar } = await import("$lib/server/group-calendar");
  await provisionGroupCalendar(job.groupId);
}

async function handleCalendarAcl(job: JobRow) {
  if (job.groupId == null) return;
  const { reconcileGroupCalendarAcl } =
    await import("$lib/server/group-calendar");
  await reconcileGroupCalendarAcl(job.groupId);
}

async function handleCalendarSyncLoan(job: JobRow) {
  if (job.groupId == null) return;
  const loanId = Number((job.payload as { loanId?: number }).loanId);
  if (!Number.isFinite(loanId)) throw new Error("syncLoan missing loanId");
  const { syncGroupLoanEvents } = await import("$lib/server/group-calendar");
  await syncGroupLoanEvents(job.groupId, loanId);
}

async function handleCalendarRemoveLoan(job: JobRow) {
  const payload = job.payload as { loanId?: number; calendarId?: string };
  const loanId = Number(payload.loanId);
  const calendarId = payload.calendarId;
  if (!Number.isFinite(loanId) || !calendarId) {
    throw new Error("removeLoan missing loanId/calendarId");
  }
  const { removeGroupLoanEvents } = await import("$lib/server/group-calendar");
  await removeGroupLoanEvents(calendarId, loanId);
}

async function handleCalendarSummaries(job: JobRow) {
  if (job.groupId == null) return;
  const dateKeys = (job.payload as { dateKeys?: string[] }).dateKeys ?? [];
  const { syncGroupSummaries } = await import("$lib/server/group-calendar");
  await syncGroupSummaries(job.groupId, dateKeys);
}

async function handleCalendarDelete(job: JobRow) {
  const calendarId = (job.payload as { calendarId?: string }).calendarId;
  if (!calendarId) return;
  const { deleteGroupCalendar } = await import("$lib/server/group-calendar");
  await deleteGroupCalendar(calendarId);
}

async function handleTelegramActivity(job: JobRow) {
  if (job.groupId == null) return;
  const event = (job.payload as { event?: unknown }).event;
  const { sendGroupActivityNotification } =
    await import("$lib/server/telegram/group-notifications");
  await sendGroupActivityNotification(job.groupId, event);
}

registerJobHandler("group.members.recompute", handleMembersRecompute);
registerJobHandler("group.calendar.provision", handleCalendarProvision);
registerJobHandler("group.calendar.acl", handleCalendarAcl);
registerJobHandler("group.calendar.syncLoan", handleCalendarSyncLoan);
registerJobHandler("group.calendar.removeLoan", handleCalendarRemoveLoan);
registerJobHandler("group.calendar.summaries", handleCalendarSummaries);
registerJobHandler("group.calendar.delete", handleCalendarDelete);
registerJobHandler("group.telegram.activity", handleTelegramActivity);

async function handlePushActivity(job: JobRow) {
  const event = (
    job.payload as { event?: import("$lib/server/jobs/queue").ActivityEvent }
  ).event;
  if (!event?.loanId) return;

  const { db } = await import("$lib/server/db");
  const { loans } = await import("$lib/server/db/schema");
  const { eq } = await import("drizzle-orm");
  const { enqueuePushForLoanActivity } =
    await import("$lib/server/push/activity");

  const loan = await db.query.loans.findFirst({
    where: eq(loans.id, event.loanId),
    with: {
      borrower: true,
      loanInvestors: { with: { investor: true } },
      loanWitnesses: { with: { witness: true } },
    },
  });
  if (!loan) return;

  const emails: string[] = [];
  if (loan.borrower?.email) emails.push(loan.borrower.email);
  for (const li of loan.loanInvestors) {
    if (li.investor?.email) emails.push(li.investor.email);
  }
  for (const lw of loan.loanWitnesses) {
    if (lw.witness?.email) emails.push(lw.witness.email);
  }

  await enqueuePushForLoanActivity(loan.userId, emails, event);
}

registerJobHandler("push.user.activity", handlePushActivity);

async function handleEmailLoanActivity(job: JobRow) {
  const event = (
    job.payload as { event?: import("$lib/server/jobs/queue").ActivityEvent }
  ).event;
  if (!event?.loanId) return;

  const { sendLoanActivityEmails } = await import("$lib/server/email/activity");
  const result = await sendLoanActivityEmails({
    loanId: event.loanId,
    event,
    actorUserId: event.actorUserId,
    actorEmail: event.actorEmail,
  });

  if (result.failed > 0) {
    throw new Error(
      `Email activity delivery failed for ${result.failed} recipient(s): ${result.errors[0] ?? "unknown error"}`,
    );
  }
}

async function handleEmailGroupLoanActivity(job: JobRow) {
  if (job.groupId == null) return;
  const payload = job.payload as {
    event?: import("$lib/server/jobs/queue").ActivityEvent;
    groupName?: string;
  };
  const event = payload.event;
  if (!event?.loanId) return;

  const { sendGroupLoanActivityEmails } =
    await import("$lib/server/email/activity");
  const result = await sendGroupLoanActivityEmails({
    groupId: job.groupId,
    loanId: event.loanId,
    groupName: payload.groupName?.trim() || "Group",
    event,
    actorUserId: event.actorUserId,
    actorEmail: event.actorEmail,
  });

  if (result.failed > 0) {
    throw new Error(
      `Group email activity delivery failed for ${result.failed} recipient(s): ${result.errors[0] ?? "unknown error"}`,
    );
  }
}

registerJobHandler("email.loan.activity", handleEmailLoanActivity);
registerJobHandler("email.group.loanActivity", handleEmailGroupLoanActivity);

async function handleLoanRequestNotify(job: JobRow) {
  const payload = job.payload as {
    requestId?: number;
    event?: import("$lib/server/loan-requests/notify").LoanRequestNotifyEvent;
    version?: number;
    actorUserId?: string;
  };
  const requestId = Number(payload.requestId);
  if (
    !Number.isFinite(requestId) ||
    !payload.event ||
    payload.version == null ||
    !payload.actorUserId
  ) {
    return;
  }
  const { sendLoanRequestNotification } =
    await import("$lib/server/loan-requests/notify");
  const result = await sendLoanRequestNotification({
    requestId,
    event: payload.event,
    version: payload.version,
    actorUserId: payload.actorUserId,
  });
  if (result.failed > 0) {
    throw new Error(
      `Loan request notify failed for ${result.failed} delivery(s): ${result.errors[0] ?? "unknown error"}`,
    );
  }
}

async function handlePaymentSubmissionNotify(job: JobRow) {
  const payload = job.payload as {
    submissionId?: number;
    event?: import("$lib/server/payment-submissions/notify").PaymentSubmissionNotifyEvent;
    version?: number;
    actorUserId?: string;
    confirmedAmount?: number;
    reason?: string;
  };
  const submissionId = Number(payload.submissionId);
  if (
    !Number.isFinite(submissionId) ||
    !payload.event ||
    payload.version == null ||
    !payload.actorUserId
  ) {
    return;
  }
  const { sendPaymentSubmissionNotification } =
    await import("$lib/server/payment-submissions/notify");
  const result = await sendPaymentSubmissionNotification({
    submissionId,
    event: payload.event,
    version: payload.version,
    actorUserId: payload.actorUserId,
    confirmedAmount: payload.confirmedAmount,
    reason: payload.reason,
  });
  if (result.failed > 0) {
    throw new Error(
      `Payment submission notify failed for ${result.failed} delivery(s): ${result.errors[0] ?? "unknown error"}`,
    );
  }
}

registerJobHandler("loan_request.notify", handleLoanRequestNotify);
registerJobHandler("payment_submission.notify", handlePaymentSubmissionNotify);
