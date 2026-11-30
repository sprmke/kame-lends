import { and, eq, inArray, isNotNull, or, type SQL } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  investors,
  loanGroupMembers,
  loanRequests,
} from "$lib/server/db/schema";
import {
  LOAN_REQUEST_STATUSES,
  type LoanRequestStatus,
} from "$lib/loan-requests/state";

export type LoanRequestListRole = "requester" | "approver" | "investor";

export type LoanRequestListFilter = {
  /** `null` means all statuses (query `status=all`). */
  status?: LoanRequestStatus[] | null;
  groupId?: number;
  role?: LoanRequestListRole;
};

const DEFAULT_STATUSES: LoanRequestStatus[] = ["pending", "accepted"];
const INVESTOR_STATUSES: LoanRequestStatus[] = ["pending", "accepted"];

function parseStatusParam(raw: string | null): LoanRequestStatus[] | null {
  if (raw === null || raw.trim() === "") return DEFAULT_STATUSES;
  if (raw.trim().toLowerCase() === "all") return null;
  const parts = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const allowed = new Set<string>(LOAN_REQUEST_STATUSES);
  const parsed: LoanRequestStatus[] = [];
  for (const part of parts) {
    if (!allowed.has(part)) {
      throw new Error(`Invalid status: ${part}`);
    }
    parsed.push(part as LoanRequestStatus);
  }
  return parsed.length > 0 ? parsed : DEFAULT_STATUSES;
}

export function loanRequestListFilterFromUrl(url: URL): LoanRequestListFilter {
  const roleRaw = url.searchParams.get("role");
  const role =
    roleRaw === "requester" || roleRaw === "approver" || roleRaw === "investor"
      ? roleRaw
      : undefined;

  const groupIdRaw = url.searchParams.get("groupId");
  let groupId: number | undefined;
  if (groupIdRaw != null && groupIdRaw.trim() !== "") {
    const parsed = Number(groupIdRaw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error("Invalid groupId");
    }
    groupId = parsed;
  }

  const status = parseStatusParam(url.searchParams.get("status"));
  return { status, groupId, role };
}

async function investorRequestWhere(
  userId: string,
  statusFilter: LoanRequestStatus[] | undefined,
): Promise<SQL | null> {
  const statuses = statusFilter ?? INVESTOR_STATUSES;
  const effective = statuses.filter((status) =>
    INVESTOR_STATUSES.includes(status),
  );
  if (effective.length === 0) return null;

  const rows = await db
    .select({ id: loanRequests.id })
    .from(loanRequests)
    .innerJoin(
      loanGroupMembers,
      and(
        eq(loanGroupMembers.groupId, loanRequests.groupId),
        eq(loanGroupMembers.userId, userId),
      ),
    )
    .innerJoin(
      investors,
      and(
        eq(investors.userId, loanRequests.workspaceOwnerUserId),
        eq(investors.investorUserId, userId),
      ),
    )
    .where(
      and(
        isNotNull(loanRequests.groupId),
        inArray(loanRequests.status, effective),
      ),
    );

  const ids = rows.map((row) => row.id);
  if (ids.length === 0) return null;
  return inArray(loanRequests.id, ids);
}

export async function listLoanRequestsForUser(
  userId: string,
  filter: LoanRequestListFilter,
): Promise<(typeof loanRequests.$inferSelect)[]> {
  const role = filter.role;
  let statusList: LoanRequestStatus[] | null;
  if (role === "investor") {
    const requested =
      filter.status === null
        ? INVESTOR_STATUSES
        : (filter.status ?? DEFAULT_STATUSES);
    statusList = requested.filter((status) =>
      INVESTOR_STATUSES.includes(status),
    );
  } else if (filter.status === null) {
    statusList = null;
  } else {
    statusList = filter.status ?? DEFAULT_STATUSES;
  }

  const visibility: SQL[] = [];

  if (!role || role === "requester") {
    visibility.push(eq(loanRequests.requesterUserId, userId));
  }
  if (!role || role === "approver") {
    visibility.push(eq(loanRequests.workspaceOwnerUserId, userId));
  }
  if (!role || role === "investor") {
    const investorStatuses =
      statusList === null ? INVESTOR_STATUSES : statusList;
    const investorWhere = await investorRequestWhere(userId, investorStatuses);
    if (investorWhere) visibility.push(investorWhere);
  }

  if (visibility.length === 0) return [];
  if (statusList != null && statusList.length === 0) return [];

  const predicates: SQL[] = [or(...visibility)!];

  if (statusList != null && statusList.length > 0) {
    predicates.push(inArray(loanRequests.status, statusList));
  }
  if (filter.groupId != null) {
    predicates.push(eq(loanRequests.groupId, filter.groupId));
  }

  return db.query.loanRequests.findMany({
    where: and(...predicates),
    orderBy: (table, { desc }) => [desc(table.submittedAt)],
  });
}
