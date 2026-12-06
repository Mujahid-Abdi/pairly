import {
  AdminRoleCode,
  Prisma,
  PrismaClient,
  Religion,
  ReligionCombinationCode,
} from '@prisma/client';
import {
  ADMIN_PERMISSIONS,
  ROLE_PERMISSIONS,
} from '../src/modules/auth/auth.permissions';

export interface AdminRoleSeedDefinition {
  code: AdminRoleCode;
  name: string;
  description: string;
}

export const ADMIN_ROLE_DEFINITIONS: readonly AdminRoleSeedDefinition[] = [
  {
    code: AdminRoleCode.SUPER_ADMIN,
    name: 'Super Admin',
    description:
      'Full platform administration, administrator management, channel approval, system settings, and audit oversight.',
  },
  {
    code: AdminRoleCode.QUESTION_ADMIN,
    name: 'Question Admin',
    description:
      'Manages standard compatibility questions, translations, answer options, and religion applicability.',
  },
  {
    code: AdminRoleCode.SCORING_ADMIN,
    name: 'Scoring Admin',
    description:
      'Configures question importance weights, individual scoring rules, and compatibility scoring rules.',
  },
  {
    code: AdminRoleCode.MODERATOR,
    name: 'Moderator',
    description:
      'Reviews user reports, prohibited terms, custom questions, and protected profile change requests.',
  },
  {
    code: AdminRoleCode.PAYMENT_ADMIN,
    name: 'Payment Admin',
    description:
      'Verifies manual ETB payment submissions and approves package purchases.',
  },
];

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  [ADMIN_PERMISSIONS.ADMIN_READ]: 'Read administrator profiles and roles',
  [ADMIN_PERMISSIONS.ADMIN_MANAGE]: 'Create, update, and remove administrators',
  [ADMIN_PERMISSIONS.AUDIT_READ]: 'Read administrator audit logs',
  [ADMIN_PERMISSIONS.USERS_READ]: 'Read user profiles and change requests',
  [ADMIN_PERMISSIONS.USERS_VERIFY_CHANGES]:
    'Verify protected user profile changes',
  [ADMIN_PERMISSIONS.QUESTIONS_MANAGE]:
    'Manage standard questions, options, and translations',
  [ADMIN_PERMISSIONS.SCORING_MANAGE]:
    'Manage question weights and scoring rules',
  [ADMIN_PERMISSIONS.MODERATE_CONTENT]:
    'Manage user reports, moderation actions, and prohibited terms',
  [ADMIN_PERMISSIONS.PAYMENTS_VERIFY]:
    'Verify payment submissions and approve package purchases',
  [ADMIN_PERMISSIONS.SETTINGS_MANAGE]: 'Manage configurable system settings',
  [ADMIN_PERMISSIONS.REPORTS_MANAGE]:
    'Manage anonymous report channels and publications',
};

/**
 * Idempotently seeds the 5 supported administrator roles and their permissions.
 * Does NOT create any AdminUser accounts or assign privileges to any Supabase user.
 */
export async function seedAdminRolesAndPermissions(
  prismaClient: PrismaClient,
): Promise<{ rolesCount: number; permissionsCount: number }> {
  return prismaClient.$transaction(async (tx) => {
    const roleIdByCode = new Map<AdminRoleCode, string>();

    for (const roleDef of ADMIN_ROLE_DEFINITIONS) {
      const role = await tx.adminRole.upsert({
        where: { code: roleDef.code },
        update: {
          name: roleDef.name,
          description: roleDef.description,
        },
        create: {
          code: roleDef.code,
          name: roleDef.name,
          description: roleDef.description,
        },
      });
      roleIdByCode.set(roleDef.code, role.id);
    }

    const permissionCodes = Object.values(ADMIN_PERMISSIONS);
    const permissionIdByCode = new Map<string, string>();

    for (const code of permissionCodes) {
      const permission = await tx.adminPermission.upsert({
        where: { code },
        update: {
          description: PERMISSION_DESCRIPTIONS[code] ?? null,
        },
        create: {
          code,
          description: PERMISSION_DESCRIPTIONS[code] ?? null,
        },
      });
      permissionIdByCode.set(code, permission.id);
    }

    for (const roleDef of ADMIN_ROLE_DEFINITIONS) {
      const roleId = roleIdByCode.get(roleDef.code)!;
      const assignedCodes = ROLE_PERMISSIONS[roleDef.code];

      for (const permCode of assignedCodes) {
        const permissionId = permissionIdByCode.get(permCode);
        if (!permissionId) {
          continue;
        }

        await tx.adminRolePermission.upsert({
          where: {
            roleId_permissionId: {
              roleId,
              permissionId,
            },
          },
          update: {},
          create: {
            roleId,
            permissionId,
          },
        });
      }
    }

    return {
      rolesCount: roleIdByCode.size,
      permissionsCount: permissionIdByCode.size,
    };
  });
}

export const RELIGION_COMBINATION_DEFINITIONS = [
  {
    code: ReligionCombinationCode.MUSLIM_MUSLIM,
    religionA: Religion.MUSLIM,
    religionB: Religion.MUSLIM,
    questionProportion: new Prisma.Decimal('50.00'),
  },
  {
    code: ReligionCombinationCode.CHRISTIAN_CHRISTIAN,
    religionA: Religion.CHRISTIAN,
    religionB: Religion.CHRISTIAN,
    questionProportion: new Prisma.Decimal('50.00'),
  },
  {
    code: ReligionCombinationCode.MUSLIM_CHRISTIAN,
    religionA: Religion.MUSLIM,
    religionB: Religion.CHRISTIAN,
    questionProportion: new Prisma.Decimal('50.00'),
  },
] as const;

/**
 * Idempotently seeds the 3 supported religion combinations.
 */
export async function seedReligionCombinations(
  prismaClient: PrismaClient,
): Promise<{ combinationsCount: number }> {
  return prismaClient.$transaction(async (tx) => {
    for (const def of RELIGION_COMBINATION_DEFINITIONS) {
      await tx.religionCombination.upsert({
        where: { code: def.code },
        update: {
          religionA: def.religionA,
          religionB: def.religionB,
        },
        create: {
          code: def.code,
          religionA: def.religionA,
          religionB: def.religionB,
          questionProportion: def.questionProportion,
          isActive: true,
        },
      });
    }

    return { combinationsCount: RELIGION_COMBINATION_DEFINITIONS.length };
  });
}

export const QUESTION_CATEGORY_DEFINITIONS = [
  {
    code: 'VALUES_AND_CHARACTER',
    nameEn: 'Values & Character',
    nameOm: 'Gatiilee fi Amala',
    nameAm: 'እሴቶች እና ባህሪ',
    description: 'Core ethical principles, honesty, respect, and daily character.',
    displayOrder: 1,
  },
  {
    code: 'COMMUNICATION_AND_CONFLICT',
    nameEn: 'Communication & Conflict Resolution',
    nameOm: 'Marii fi Furmaata Wal-dhabdee',
    nameAm: 'መግባባት እና ግጭት አፈታት',
    description: 'How partners communicate feelings, handle stress, and resolve disagreements.',
    displayOrder: 2,
  },
  {
    code: 'FAITH_AND_SPIRITUALITY',
    nameEn: 'Faith & Spiritual Alignment',
    nameOm: 'Amantaa fi Jireenya Hafuuraa',
    nameAm: 'እምነት እና መንፈሳዊ ህይወት',
    description: 'Religious observance, shared spiritual habits, and family faith values.',
    displayOrder: 3,
  },
  {
    code: 'FAMILY_AND_ROLES',
    nameEn: 'Family, Roles & Future Goals',
    nameOm: 'Maatii, Gahee fi Karoora Fuulduraa',
    nameAm: 'ቤተሰብ፣ ሚና እና የወደፊት ግቦች',
    description: 'Expectations around household roles, children, extended family, and life goals.',
    displayOrder: 4,
  },
  {
    code: 'FINANCE_AND_LIFESTYLE',
    nameEn: 'Finances & Daily Lifestyle',
    nameOm: 'Maallaqaa fi Haala Jireenyaa',
    nameAm: 'ፋይናንስ እና የአኗኗር ዘይቤ',
    description: 'Spending habits, financial transparency, work-life balance, and social habits.',
    displayOrder: 5,
  },
] as const;

/**
 * Idempotently seeds the baseline question categories without overwriting active toggles.
 */
export async function seedQuestionCategories(
  prismaClient: PrismaClient,
): Promise<{ categoriesCount: number }> {
  return prismaClient.$transaction(async (tx) => {
    for (const cat of QUESTION_CATEGORY_DEFINITIONS) {
      await tx.questionCategory.upsert({
        where: { code: cat.code },
        update: {
          nameEn: cat.nameEn,
          nameOm: cat.nameOm,
          nameAm: cat.nameAm,
          description: cat.description,
          displayOrder: cat.displayOrder,
        },
        create: {
          code: cat.code,
          nameEn: cat.nameEn,
          nameOm: cat.nameOm,
          nameAm: cat.nameAm,
          description: cat.description,
          isActive: true,
          displayOrder: cat.displayOrder,
        },
      });
    }

    return { categoriesCount: QUESTION_CATEGORY_DEFINITIONS.length };
  });
}

export const GAME_CATEGORY_DEFINITIONS = [
  {
    code: 'FUNNY_RIDICULOUS',
    nameEn: 'Funny & Ridiculous',
    nameOm: 'Kofalchiisaa fi Ajaaʼiba',
    nameAm: 'አስቂኝ እና አዝናኝ',
    description: 'Absurd, hilarious, and lighthearted scenarios made for laughs.',
    displayOrder: 1,
  },
  {
    code: 'UNEXPECTED',
    nameEn: 'Unexpected',
    nameOm: 'Kan Hin Eegamne',
    nameAm: 'ያልተጠበቀ',
    description: 'Surprising twists and curveballs that catch participants off guard.',
    displayOrder: 2,
  },
  {
    code: 'IMAGINATION',
    nameEn: 'Imagination',
    nameOm: 'Yaada Sammuu (Imagination)',
    nameAm: 'ምናብ እና ፈጠራ',
    description: 'Creative hypothetical worlds, superpowers, and playful role-play prompts.',
    displayOrder: 3,
  },
  {
    code: 'DAILY_LIFE',
    nameEn: 'Daily Life',
    nameOm: 'Jireenya Guyyuu',
    nameAm: 'የዕለት ተዕለት ሕይወት',
    description: 'Relatable everyday habits, food quirks, chores, and routine comedy.',
    displayOrder: 4,
  },
  {
    code: 'LOVE_RELATIONSHIPS',
    nameEn: 'Love & Relationships',
    nameOm: 'Jaalalaa fi Hariiroo',
    nameAm: 'ፍቅር እና ግንኙነት',
    description: 'Playful and warm prompts about affection, couple habits, and memories.',
    displayOrder: 5,
  },
  {
    code: 'DEBATE',
    nameEn: 'Debate',
    nameOm: 'Mormii Taphaa',
    nameAm: 'አዝናኝ ክርክር',
    description: 'Fun harmless disagreements, hot takes, and friendly couple debates.',
    displayOrder: 6,
  },
  {
    code: 'PERSONALITY',
    nameEn: 'Personality',
    nameOm: 'Amala Dhuunfaa',
    nameAm: 'ስብዕና እና ባህሪ',
    description: 'Quirky traits, stress reactions, social energy, and funny instincts.',
    displayOrder: 7,
  },
  {
    code: 'BRAIN_TWISTERS',
    nameEn: 'Brain Twisters',
    nameOm: 'Qormaata Sammuu',
    nameAm: 'የአእምሮ እንቆቅልሽ',
    description: 'Clever dilemmas, tricky trade-offs, and creative quick-thinking prompts.',
    displayOrder: 8,
  },
] as const;

/**
 * Idempotently seeds the baseline game content categories.
 */
export async function seedGameCategories(
  prismaClient: PrismaClient,
): Promise<{ gameCategoriesCount: number }> {
  return prismaClient.$transaction(async (tx) => {
    for (const cat of GAME_CATEGORY_DEFINITIONS) {
      await tx.gameCategory.upsert({
        where: { code: cat.code },
        update: {
          nameEn: cat.nameEn,
          nameOm: cat.nameOm,
          nameAm: cat.nameAm,
          description: cat.description,
          displayOrder: cat.displayOrder,
        },
        create: {
          code: cat.code,
          nameEn: cat.nameEn,
          nameOm: cat.nameOm,
          nameAm: cat.nameAm,
          description: cat.description,
          isActive: true,
          displayOrder: cat.displayOrder,
        },
      });
    }

    return { gameCategoriesCount: GAME_CATEGORY_DEFINITIONS.length };
  });
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const rolesResult = await seedAdminRolesAndPermissions(prisma);
    const combinationsResult = await seedReligionCombinations(prisma);
    const categoriesResult = await seedQuestionCategories(prisma);
    const gameCategoriesResult = await seedGameCategories(prisma);
    console.info(
      `Seeded ${rolesResult.rolesCount} admin roles, ${rolesResult.permissionsCount} permissions, ${combinationsResult.combinationsCount} religion combinations, ${categoriesResult.categoriesCount} question categories, and ${gameCategoriesResult.gameCategoriesCount} game categories.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main().catch((err: unknown) => {
    console.error('Database seed failed:', err);
    process.exit(1);
  });
}
