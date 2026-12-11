import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { passwordSchema } from "./lib/password";
import { hashPassword } from "./lib/tokens";

const demoInstitution = {
  slug: "northgate-demo",
  name: "Northgate Demo Institution",
} as const;

export interface DemoUserSeedTransaction {
  institution: {
    upsert(args: Prisma.InstitutionUpsertArgs): Promise<{ id: string }>;
  };
  user: {
    upsert(args: Prisma.UserUpsertArgs): Promise<unknown>;
  };
}

export type DemoUserTransaction = <T>(
  callback: (transaction: DemoUserSeedTransaction) => Promise<T>,
) => Promise<T>;

function runDemoUserTransaction<T>(
  callback: (transaction: DemoUserSeedTransaction) => Promise<T>,
): Promise<T> {
  return prisma.$transaction((transaction) => callback(transaction));
}

export function getDemoUsersPassword(environment: NodeJS.ProcessEnv): string | undefined {
  if (environment.SEED_DEMO_USERS !== "true") return undefined;

  if (environment.NODE_ENV !== "development") {
    throw new Error("[seed] Demo users can only be seeded when NODE_ENV=development.");
  }

  const password = environment.DEMO_USERS_PASSWORD;
  const validation = passwordSchema.safeParse(password);
  if (!validation.success) {
    throw new Error("[seed] DEMO_USERS_PASSWORD must be at least 10 characters and include an uppercase letter and a number.");
  }

  return password;
}

export async function seedDemoUsers(
  environment: NodeJS.ProcessEnv = process.env,
  dependencies: {
    transaction?: DemoUserTransaction;
    hash?: typeof hashPassword;
  } = {},
): Promise<void> {
  const password = getDemoUsersPassword(environment);
  if (!password) {
    throw new Error("[seed] Set SEED_DEMO_USERS=true with a development password to seed demo users.");
  }

  const transaction = dependencies.transaction ?? runDemoUserTransaction;
  const hash = dependencies.hash ?? hashPassword;
  const passwordHash = await hash(password);

  await transaction(async (tx) => {
    const institution = await tx.institution.upsert({
      where: { slug: demoInstitution.slug },
      update: {},
      create: {
        slug: demoInstitution.slug,
        name: demoInstitution.name,
        type: "PRIVATE_RND",
        country: "India",
        isPublished: false,
        onExchange: false,
      },
    });

    const users = [
      {
        email: environment.SEED_SUPERADMIN_EMAIL ?? "super@rix.local",
        name: "Platform Super Admin",
        role: "SUPER_ADMIN",
        institutionId: null,
        orgName: null,
      },
      {
        email: "admin@northgate.rix.local",
        name: "Institution Admin",
        role: "INSTITUTION_ADMIN",
        institutionId: institution.id,
        orgName: null,
      },
      {
        email: "labmgr@northgate.rix.local",
        name: "Lab Manager",
        role: "LAB_MANAGER",
        institutionId: institution.id,
        orgName: null,
      },
      {
        email: "operator@northgate.rix.local",
        name: "Operator",
        role: "OPERATOR",
        institutionId: institution.id,
        orgName: null,
      },
      {
        email: "buyer@meridian.rix.local",
        name: "Industry Buyer",
        role: "INDUSTRY_BUYER",
        institutionId: null,
        orgName: "Meridian Demo",
      },
    ] as const;

    for (const user of users) {
      const data = {
        name: user.name,
        role: user.role,
        passwordHash,
        institutionId: user.institutionId,
        orgName: user.orgName,
        isActive: true,
      };

      await tx.user.upsert({
        where: { email: user.email },
        update: {
          ...data,
          authTokenVersion: { increment: 1 },
        },
        create: {
          ...data,
          email: user.email,
        },
      });
    }
  });
}
