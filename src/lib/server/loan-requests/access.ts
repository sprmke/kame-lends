import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  borrowers,
  investors,
  loanGroupMembers,
  loanGroups,
  loanPaymentSubmissions,
  loanRequests,
  loans,
  users,
} from "$lib/server/db/schema";
import { hasGroupManageAccess } from "$lib/server/group-access";
import type { LoanRequestStatus } from "$lib/loan-requests/state";

export type LoanRequestTarget = {
  workspaceOwnerUserId: string;
  workspaceOwnerName: string | null;
  groupId: number | null;
  groupName: string | null;
  borrowerId: number | null;
};

export async function listRequestTargetsForUser(
  userId: string,
): Promise<LoanRequestTarget[]> {
  const contacts = await db
    .select({
      workspaceOwnerUserId: borrowers.userId,
      borrowerId: borrowers.id,
      ownerName: users.name,
    })
    .from(borrowers)
    .innerJoin(users, eq(users.id, borrowers.userId))
    .where(
      and(eq(borrowers.borrowerUserId, userId), ne(borrowers.userId, userId)),
    );

  const memberGroups = await db
    .select({
      groupId: loanGroups.id,
      groupName: loanGroups.name,
      workspaceOwnerUserId: loanGroups.creatorUserId,
      ownerName: users.name,
    })
    .from(loanGroupMembers)
    .innerJoin(loanGroups, eq(loanGroups.id, loanGroupMembers.groupId))
    .innerJoin(users, eq(users.id, loanGroups.creatorUserId))
    .where(
      and(
        eq(loanGroupMembers.userId, userId),
        ne(loanGroups.creatorUserId, userId),
      ),
    );

  const byKey = new Map<string, LoanRequestTarget>();

  for (const row of contacts) {
    const key = `${row.workspaceOwnerUserId}:`;
    byKey.set(key, {
      workspaceOwnerUserId: row.workspaceOwnerUserId,
      workspaceOwnerName: row.ownerName,
      groupId: null,
      groupName: null,
      borrowerId: row.borrowerId,
    });
  }

  for (const row of memberGroups) {
    const key = `${row.workspaceOwnerUserId}:${row.groupId}`;
    const existingBorrower =
      contacts.find(
        (contact) => contact.workspaceOwnerUserId === row.workspaceOwnerUserId,
      )?.borrowerId ?? null;
    byKey.set(key, {
      workspaceOwnerUserId: row.workspaceOwnerUserId,
      workspaceOwnerName: row.ownerName,
      groupId: row.groupId,
      groupName: row.groupName,
      borrowerId: existingBorrower,
    });
  }

  return [...byKey.values()].sort((a, b) =>
    (a.workspaceOwnerName ?? "").localeCompare(b.workspaceOwnerName ?? ""),
  );
}

export async function hasLoanRequestDecideAccess(
  requestId: number,
  userId: string,
): Promise<boolean> {
  const row = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, requestId),
    columns: {
      workspaceOwnerUserId: true,
      groupId: true,
    },
  });
  if (!row) return false;
  if (row.groupId != null) {
    return hasGroupManageAccess(row.groupId, userId);
  }
  return row.workspaceOwnerUserId === userId;
}

export async function hasLoanRequestViewAccess(
  requestId: number,
  userId: string,
): Promise<boolean> {
  const row = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, requestId),
    columns: {
      id: true,
      requesterUserId: true,
      workspaceOwnerUserId: true,
      groupId: true,
      status: true,
    },
  });
  if (!row) return false;
  if (row.requesterUserId === userId) return true;
  if (await hasLoanRequestDecideAccess(requestId, userId)) return true;

  // Party investors: read-only FYI for group requests (locked decision #4).
  if (row.groupId == null) {
    if (row.workspaceOwnerUserId === userId) return true;
    const investor = await db
      .select({ id: investors.id })
      .from(investors)
      .where(
        and(
          eq(investors.userId, row.workspaceOwnerUserId),
          eq(investors.investorUserId, userId),
        ),
      )
      .limit(1);
    return investor.length > 0;
  }

  const member = await db
    .select({ userId: loanGroupMembers.userId })
    .from(loanGroupMembers)
    .where(
      and(
        eq(loanGroupMembers.groupId, row.groupId),
        eq(loanGroupMembers.userId, userId),
      ),
    )
    .limit(1);
  if (member.length === 0) return false;

  const asInvestor = await db
    .select({ id: investors.id })
    .from(investors)
    .where(
      and(
        eq(investors.userId, row.workspaceOwnerUserId),
        eq(investors.investorUserId, userId),
      ),
    )
    .limit(1);
  return asInvestor.length > 0;
}

export async function countPendingReviewItems(userId: string): Promise<{
  loanRequests: number;
  paymentSubmissions: number;
  total: number;
}> {
  const managedGroupIds = (
    await db
      .select({ id: loanGroups.id })
      .from(loanGroups)
      .where(eq(loanGroups.creatorUserId, userId))
  ).map((row) => row.id);

  const requestWhere =
    managedGroupIds.length > 0
      ? or(
          eq(loanRequests.workspaceOwnerUserId, userId),
          inArray(loanRequests.groupId, managedGroupIds),
        )
      : eq(loanRequests.workspaceOwnerUserId, userId);

  const requestRows = await db
    .select({ id: loanRequests.id })
    .from(loanRequests)
    .where(
      and(
        requestWhere,
        inArray(loanRequests.status, [
          "pending",
          "accepted",
        ] satisfies LoanRequestStatus[]),
      ),
    );

  const paymentRows = await db
    .select({ id: loanPaymentSubmissions.id })
    .from(loanPaymentSubmissions)
    .innerJoin(loans, eq(loans.id, loanPaymentSubmissions.loanId))
    .where(
      and(
        eq(loans.userId, userId),
        eq(loanPaymentSubmissions.status, "pending"),
        isNull(loans.deletedAt),
      ),
    );

  return {
    loanRequests: requestRows.length,
    paymentSubmissions: paymentRows.length,
    total: requestRows.length + paymentRows.length,
  };
}
