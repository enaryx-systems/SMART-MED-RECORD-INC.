// Creates the starting accounts for a fresh (e.g. production) database: the
// internal staff organization, one client firm, and one login per role, each
// with a strong random password. No demo cases or invoices — that's seed.ts.
//
//   DATABASE_URL=… CLERK_SECRET_KEY=… pnpm run accounts:create
//
// Safe to re-run: existing organizations/users are reused, and each run sets
// a NEW password for every account it lists (so it doubles as a reset).
// Emails default to <role>.portal@smartmedrecords.com; override the domain
// with ACCOUNT_EMAIL_DOMAIN.
import { randomInt } from "crypto";
import { OrgKind, PrismaClient, Role } from "@prisma/client";
import { createClerkClient } from "@clerk/backend";

if (!process.env.CLERK_SECRET_KEY) {
  console.error("CLERK_SECRET_KEY is not set — accounts need a Clerk identity to sign in.");
  process.exit(1);
}

const prisma = new PrismaClient();
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const domain = process.env.ACCOUNT_EMAIL_DOMAIN ?? "smartmedrecords.com";

const CLIENT_FIRM = { id: "org_client_firm", name: "Smart Med Test Client Firm" };

const ACCOUNTS: { role: Role; name: string; local: string }[] = [
  { role: Role.ADMIN, name: "Portal Admin", local: "admin.portal" },
  { role: Role.PRODUCER, name: "Portal Producer", local: "producer.portal" },
  { role: Role.REVIEWER, name: "Portal Reviewer", local: "reviewer.portal" },
  { role: Role.AUDITOR, name: "Portal Auditor", local: "auditor.portal" },
  { role: Role.BILLING, name: "Portal Billing", local: "billing.portal" },
  { role: Role.CLIENT, name: "Portal Client", local: "client.portal" },
];

/** 16 chars, always with upper, lower, digit and symbol (Clerk's checks). */
function strongPassword() {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "!@#$%*?"];
  const all = sets.join("");
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < 16) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

async function clerkUser(email: string, name: string, password: string) {
  const [firstName, ...rest] = name.split(" ");
  const existing = await clerk.users.getUserList({ emailAddress: [email] });
  if (existing.data[0]) {
    await clerk.users.updateUser(existing.data[0].id, { password, skipPasswordChecks: false });
    return existing.data[0].id;
  }
  const created = await clerk.users.createUser({
    emailAddress: [email],
    password,
    firstName,
    lastName: rest.join(" ") || undefined,
  });
  return created.id;
}

async function main() {
  const internal = await prisma.organization.upsert({
    where: { id: "org_internal" },
    update: {},
    create: { id: "org_internal", name: "Smart Med Records — Internal", kind: OrgKind.INTERNAL },
  });
  const firm = await prisma.organization.upsert({
    where: { id: CLIENT_FIRM.id },
    update: {},
    create: { ...CLIENT_FIRM, kind: OrgKind.CLIENT_FIRM },
  });

  const rows: { role: Role; email: string; password: string; organization: string }[] = [];
  for (const a of ACCOUNTS) {
    const email = `${a.local}@${domain}`;
    const password = strongPassword();
    const org = a.role === Role.CLIENT ? firm : internal;
    const clerkUserId = await clerkUser(email, a.name, password);
    await prisma.user.upsert({
      where: { email },
      update: { name: a.name, role: a.role, organizationId: org.id, clerkUserId, isActive: true },
      create: { email, name: a.name, role: a.role, organizationId: org.id, clerkUserId },
    });
    rows.push({ role: a.role, email, password, organization: org.name });
  }

  console.log(
    "\nAccounts ready — share each password privately and change it after first sign-in:\n",
  );
  console.table(rows);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
