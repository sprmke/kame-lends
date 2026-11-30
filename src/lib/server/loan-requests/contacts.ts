/**
 * Resolve or create borrower/witness contacts in the target workspace on approval.
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "$lib/server/db";
import { borrowers, users, witnesses } from "$lib/server/db/schema";
import { normalizeEmail } from "$lib/loan-signing";

export type ContactClash = {
  kind: "borrower" | "witness";
  existingId: number;
  existingName: string;
  existingEmail: string;
  requestedName: string;
  requestedEmail: string;
};

export type ResolveBorrowerResult =
  | { ok: true; borrowerId: number; created: boolean }
  | { ok: false; clash: ContactClash };

export async function resolveBorrowerContact(input: {
  workspaceOwnerUserId: string;
  requesterUserId: string;
}): Promise<ResolveBorrowerResult> {
  const linked = await db.query.borrowers.findFirst({
    where: and(
      eq(borrowers.userId, input.workspaceOwnerUserId),
      eq(borrowers.borrowerUserId, input.requesterUserId),
    ),
  });
  if (linked) return { ok: true, borrowerId: linked.id, created: false };

  const requester = await db.query.users.findFirst({
    where: eq(users.id, input.requesterUserId),
    columns: { id: true, name: true, email: true },
  });
  if (!requester?.email) {
    throw new Error("Requester has no email for borrower contact creation.");
  }
  const email = normalizeEmail(requester.email);
  const name = (requester.name?.trim() || email || "Borrower").slice(0, 200);

  const byEmail = await db.query.borrowers.findFirst({
    where: and(
      eq(borrowers.userId, input.workspaceOwnerUserId),
      sql`lower(${borrowers.email}) = ${email}`,
    ),
  });
  if (byEmail) {
    await db
      .update(borrowers)
      .set({ borrowerUserId: input.requesterUserId, updatedAt: new Date() })
      .where(eq(borrowers.id, byEmail.id));
    return { ok: true, borrowerId: byEmail.id, created: false };
  }

  const nameClash = await db.query.borrowers.findFirst({
    where: and(
      eq(borrowers.userId, input.workspaceOwnerUserId),
      sql`lower(${borrowers.name}) = ${name.toLowerCase()}`,
    ),
  });
  if (nameClash && normalizeEmail(nameClash.email) !== email) {
    return {
      ok: false,
      clash: {
        kind: "borrower",
        existingId: nameClash.id,
        existingName: nameClash.name,
        existingEmail: nameClash.email ?? "",
        requestedName: name,
        requestedEmail: email ?? "",
      },
    };
  }

  const created = await db
    .insert(borrowers)
    .values({
      userId: input.workspaceOwnerUserId,
      borrowerUserId: input.requesterUserId,
      name,
      email,
    })
    .returning();
  return { ok: true, borrowerId: created[0].id, created: true };
}

export async function resolveWitnessContacts(input: {
  workspaceOwnerUserId: string;
  witnessIds: number[];
}): Promise<number[]> {
  if (input.witnessIds.length === 0) return [];
  const owned = await db.query.witnesses.findMany({
    where: and(
      eq(witnesses.userId, input.workspaceOwnerUserId),
      sql`${witnesses.id} in (${sql.join(
        input.witnessIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    ),
    columns: { id: true },
  });
  return owned.map((row) => row.id).slice(0, 2);
}
