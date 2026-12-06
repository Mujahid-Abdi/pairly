import {
  AccountStatus,
  AdminRoleCode,
  ChangeRequestStatus,
  ChangeRequestType,
  type Gender,
  type Language,
  type Religion,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import type {
  CreateProtectedChangeRequestInput,
  PublicChangeRequestDto,
  PublicUserProfile,
  ReviewChangeRequestInput,
  SavedUserAiProfileDto,
  UpdateUserProfileInput,
  UpsertSavedAiProfileInput,
} from './user.types';

const MINIMUM_AGE_YEARS = 18;

const publicUserSelect = {
  id: true,
  telegramId: true,
  telegramUsername: true,
  displayName: true,
  preferredLanguage: true,
  religion: true,
  gender: true,
  accountStatus: true,
  createdAt: true,
  updatedAt: true,
} as const;

function toPublicUserProfile(user: {
  id: string;
  telegramId: bigint;
  telegramUsername: string | null;
  displayName: string;
  preferredLanguage: Language;
  religion: Religion;
  gender: Gender;
  accountStatus: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}): PublicUserProfile {
  return {
    id: user.id,
    telegramId: user.telegramId.toString(),
    telegramUsername: user.telegramUsername,
    displayName: user.displayName,
    preferredLanguage: user.preferredLanguage,
    religion: user.religion,
    gender: user.gender,
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function toPublicChangeRequestDto(record: {
  id: string;
  userId: string;
  requestType: ChangeRequestType;
  status: ChangeRequestStatus;
  requestedReligion: Religion | null;
  requestedGender: Gender | null;
  requestedDateOfBirth: Date | null;
  reason: string | null;
  reviewNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): PublicChangeRequestDto {
  return {
    id: record.id,
    userId: record.userId,
    requestType: record.requestType,
    status: record.status,
    requestedReligion: record.requestedReligion,
    requestedGender: record.requestedGender,
    hasRequestedDateOfBirth: record.requestedDateOfBirth !== null,
    reason: record.reason,
    reviewNote: record.reviewNote,
    reviewedAt: record.reviewedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function parseStrictUtcDate(dateInput: Date | string): Date {
  if (dateInput instanceof Date) {
    if (Number.isNaN(dateInput.getTime())) {
      throw new AppError('Invalid date of birth', 400);
    }
    return new Date(
      Date.UTC(
        dateInput.getUTCFullYear(),
        dateInput.getUTCMonth(),
        dateInput.getUTCDate(),
      ),
    );
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput);
  if (!match) {
    throw new AppError('Date of birth must be in YYYY-MM-DD format', 400);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new AppError('Invalid calendar date of birth', 400);
  }

  return parsed;
}

/**
 * Calculates whole completed years of age in UTC.
 */
export function calculateAgeYears(
  dateOfBirth: Date,
  referenceDate: Date = new Date(),
): number {
  let age = referenceDate.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthDiff = referenceDate.getUTCMonth() - dateOfBirth.getUTCMonth();

  if (
    monthDiff < 0 ||
    (monthDiff === 0 && referenceDate.getUTCDate() < dateOfBirth.getUTCDate())
  ) {
    age -= 1;
  }

  return age;
}

/**
 * Validates that the date of birth is a valid past date and satisfies the minimum age of 18.
 */
export function validateMinimumAge(
  dateOfBirth: Date | string,
  minAge: number = MINIMUM_AGE_YEARS,
  referenceDate: Date = new Date(),
): Date {
  const normalizedDob = parseStrictUtcDate(dateOfBirth);
  const todayUtc = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate(),
    ),
  );

  if (normalizedDob.getTime() > todayUtc.getTime()) {
    throw new AppError('Date of birth cannot be in the future', 400);
  }

  const age = calculateAgeYears(normalizedDob, todayUtc);
  if (age < minAge) {
    throw new AppError(`Users must be at least ${minAge} years old`, 400);
  }

  return normalizedDob;
}

function assertCanReviewAccountChanges(actor: AuthenticatedAdmin): void {
  if (
    !actor.isActive ||
    (actor.role !== AdminRoleCode.SUPER_ADMIN &&
      actor.role !== AdminRoleCode.MODERATOR)
  ) {
    throw new AppError(
      'Only SUPER_ADMIN or MODERATOR may review protected account change requests',
      403,
    );
  }
}

export const userService = {
  /**
   * Lists/searches user profiles for authorized admins (strictly excluding dateOfBirth).
   */
  async searchUsers(filters: {
    query?: string;
    status?: AccountStatus;
    limit?: number;
  }): Promise<PublicUserProfile[]> {
    const clean = filters.query?.trim();
    const numericId = clean && /^\d+$/.test(clean) ? BigInt(clean) : null;

    const users = await prisma.user.findMany({
      where: {
        ...(filters.status ? { accountStatus: filters.status } : {}),
        ...(clean
          ? {
              OR: [
                { displayName: { contains: clean, mode: 'insensitive' } },
                { telegramUsername: { contains: clean.replace(/^@+/, ''), mode: 'insensitive' } },
                ...(numericId !== null ? [{ telegramId: numericId }] : []),
              ],
            }
          : {}),
      },
      select: publicUserSelect,
      orderBy: { createdAt: 'desc' },
      take: filters.limit ?? 100,
    });

    return users.map(toPublicUserProfile);
  },

  /**
   * Lists protected profile change requests across users (never exposes raw DOB).
   */
  async listAllChangeRequests(status?: ChangeRequestStatus) {
    const requests = await prisma.userAccountChangeRequest.findMany({
      where: status ? { status } : undefined,
      include: {
        user: { select: { displayName: true, telegramUsername: true } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 150,
    });

    return requests.map((r) => ({
      ...toPublicChangeRequestDto(r),
      userDisplayName: r.user.displayName,
      userTelegramUsername: r.user.telegramUsername,
    }));
  },

  /**
   * Finds a user by Telegram ID and returns their public profile (excluding date of birth).
   */
  async findUserByTelegramId(
    telegramId: bigint | string | number,
  ): Promise<PublicUserProfile | null> {
    const parsedTelegramId = BigInt(telegramId);
    const user = await prisma.user.findUnique({
      where: { telegramId: parsedTelegramId },
      select: publicUserSelect,
    });

    return user ? toPublicUserProfile(user) : null;
  },

  /**
   * Finds a user by database UUID and returns their public profile (excluding date of birth).
   */
  async findUserById(userId: string): Promise<PublicUserProfile | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: publicUserSelect,
    });

    return user ? toPublicUserProfile(user) : null;
  },

  /**
   * Retrieves a public user profile by database ID or throws 404.
   */
  async getUserProfileById(userId: string): Promise<PublicUserProfile> {
    const profile = await this.findUserById(userId);
    if (!profile) {
      throw new AppError('User not found', 404);
    }
    return profile;
  },

  /**
   * Retrieves a public user profile by Telegram ID or throws 404.
   */
  async getUserProfileByTelegramId(telegramId: string): Promise<PublicUserProfile> {
    const profile = await this.findUserByTelegramId(telegramId);
    if (!profile) {
      throw new AppError('User not found', 404);
    }
    return profile;
  },

  /**
   * Updates only allowed mutable profile fields (displayName and preferredLanguage).
   * Protected fields (religion, gender, dateOfBirth) cannot be modified directly.
   */
  async updateUserProfile(
    userId: string,
    input: UpdateUserProfileInput,
  ): Promise<PublicUserProfile> {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, accountStatus: true },
    });

    if (!existing) {
      throw new AppError('User not found', 404);
    }

    if (existing.accountStatus === AccountStatus.DELETED) {
      throw new AppError('Deleted user profiles cannot be modified', 400);
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.preferredLanguage !== undefined
          ? { preferredLanguage: input.preferredLanguage }
          : {}),
      },
      select: publicUserSelect,
    });

    return toPublicUserProfile(updated);
  },

  /**
   * Submits an admin-verification request to change religion, gender, or date of birth.
   */
  async createProtectedChangeRequest(
    userId: string,
    input: CreateProtectedChangeRequestInput,
  ): Promise<PublicChangeRequestDto> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        accountStatus: true,
        religion: true,
        gender: true,
      },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    if (user.accountStatus === AccountStatus.DELETED) {
      throw new AppError('Deleted accounts cannot submit change requests', 400);
    }

    let requestedDob: Date | undefined;
    if (input.requestType === ChangeRequestType.DATE_OF_BIRTH) {
      if (!input.requestedDateOfBirth) {
        throw new AppError('requestedDateOfBirth is required', 400);
      }
      requestedDob = validateMinimumAge(input.requestedDateOfBirth);
    }

    if (
      input.requestType === ChangeRequestType.RELIGION &&
      input.requestedReligion === user.religion
    ) {
      throw new AppError('Requested religion matches current religion', 400);
    }

    if (
      input.requestType === ChangeRequestType.GENDER &&
      input.requestedGender === user.gender
    ) {
      throw new AppError('Requested gender matches current gender', 400);
    }

    const existingPending = await prisma.userAccountChangeRequest.findFirst({
      where: {
        userId,
        requestType: input.requestType,
        status: ChangeRequestStatus.PENDING,
      },
    });

    if (existingPending) {
      throw new AppError(
        `A pending ${input.requestType} change request already exists for this user`,
        409,
      );
    }

    const created = await prisma.userAccountChangeRequest.create({
      data: {
        userId,
        requestType: input.requestType,
        status: ChangeRequestStatus.PENDING,
        previousSnapshot: {
          religion: user.religion,
          gender: user.gender,
        },
        requestedReligion: input.requestedReligion ?? null,
        requestedGender: input.requestedGender ?? null,
        requestedDateOfBirth: requestedDob ?? null,
        reason: input.reason ?? null,
      },
    });

    return toPublicChangeRequestDto(created);
  },

  /**
   * Lists protected profile change requests for a user (omitting raw dateOfBirth).
   */
  async listUserChangeRequests(userId: string): Promise<PublicChangeRequestDto[]> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    const requests = await prisma.userAccountChangeRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return requests.map(toPublicChangeRequestDto);
  },

  /**
   * Approves or rejects a protected profile change request inside a DB transaction with audit logging.
   */
  async reviewProtectedChangeRequest(
    actor: AuthenticatedAdmin,
    requestId: string,
    input: ReviewChangeRequestInput,
    ipAddress?: string,
  ): Promise<PublicChangeRequestDto> {
    assertCanReviewAccountChanges(actor);

    return prisma.$transaction(async (tx) => {
      const changeRequest = await tx.userAccountChangeRequest.findUnique({
        where: { id: requestId },
        include: { user: true },
      });

      if (!changeRequest) {
        throw new AppError('Account change request not found', 404);
      }

      if (changeRequest.status !== ChangeRequestStatus.PENDING) {
        throw new AppError('Account change request has already been reviewed', 409);
      }

      if (changeRequest.requestType === ChangeRequestType.TELEGRAM_ACCOUNT) {
        throw new AppError(
          'Telegram account transfer is not supported in this phase',
          400,
        );
      }

      if (input.decision === 'APPROVED') {
        if (
          changeRequest.requestType === ChangeRequestType.RELIGION &&
          changeRequest.requestedReligion
        ) {
          await tx.user.update({
            where: { id: changeRequest.userId },
            data: { religion: changeRequest.requestedReligion },
          });
        } else if (
          changeRequest.requestType === ChangeRequestType.GENDER &&
          changeRequest.requestedGender
        ) {
          await tx.user.update({
            where: { id: changeRequest.userId },
            data: { gender: changeRequest.requestedGender },
          });
        } else if (
          changeRequest.requestType === ChangeRequestType.DATE_OF_BIRTH &&
          changeRequest.requestedDateOfBirth
        ) {
          const validDob = validateMinimumAge(changeRequest.requestedDateOfBirth);
          await tx.user.update({
            where: { id: changeRequest.userId },
            data: { dateOfBirth: validDob },
          });
        } else {
          throw new AppError('Invalid change request payload', 400);
        }
      }

      const nextStatus =
        input.decision === 'APPROVED'
          ? ChangeRequestStatus.APPROVED
          : ChangeRequestStatus.REJECTED;

      const updatedRequest = await tx.userAccountChangeRequest.update({
        where: { id: requestId },
        data: {
          status: nextStatus,
          reviewedByAdminId: actor.id,
          reviewedAt: new Date(),
          reviewNote: input.reviewNote ?? null,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action:
            input.decision === 'APPROVED'
              ? 'USER_CHANGE_REQUEST_APPROVED'
              : 'USER_CHANGE_REQUEST_REJECTED',
          entityType: 'UserAccountChangeRequest',
          entityId: updatedRequest.id,
          metadata: {
            targetUserId: changeRequest.userId,
            requestType: changeRequest.requestType,
            decision: input.decision,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toPublicChangeRequestDto(updatedRequest);
    });
  },

  /**
   * Returns a user's saved AI generation profile (never includes transient assessment instructions).
   */
  async getSavedAiProfile(userId: string): Promise<SavedUserAiProfileDto> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, accountStatus: true },
    });

    if (!user || user.accountStatus === AccountStatus.DELETED) {
      throw new AppError('User not found', 404);
    }

    const profile = await prisma.userProfile.findUnique({
      where: { userId },
    });

    return {
      userId,
      personalSummary: profile?.personalSummary ?? null,
      personalityTraits: profile?.personalityTraits ?? null,
      valuesAndPriorities: profile?.valuesAndPriorities ?? null,
      relationshipExpectations: profile?.relationshipExpectations ?? null,
      isCompleted: profile?.isCompleted ?? false,
      completedAt: profile?.completedAt ?? null,
      updatedAt: profile?.updatedAt ?? null,
    };
  },

  /**
   * Saves or updates a user's reusable profile context for future AI question generation.
   */
  async upsertSavedAiProfile(
    userId: string,
    input: UpsertSavedAiProfileInput,
  ): Promise<SavedUserAiProfileDto> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, accountStatus: true },
    });

    if (!user || user.accountStatus === AccountStatus.DELETED) {
      throw new AppError('User not found', 404);
    }

    if (user.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError('Your account is not active', 403, {
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const now = new Date();
    const existing = await prisma.userProfile.findUnique({
      where: { userId },
      select: { completedAt: true },
    });

    const saved = await prisma.userProfile.upsert({
      where: { userId },
      update: {
        personalSummary: input.personalSummary.trim(),
        personalityTraits: input.personalityTraits.trim(),
        valuesAndPriorities: input.valuesAndPriorities.trim(),
        relationshipExpectations: input.relationshipExpectations.trim(),
        isCompleted: true,
        completedAt: existing?.completedAt ?? now,
      },
      create: {
        userId,
        personalSummary: input.personalSummary.trim(),
        personalityTraits: input.personalityTraits.trim(),
        valuesAndPriorities: input.valuesAndPriorities.trim(),
        relationshipExpectations: input.relationshipExpectations.trim(),
        isCompleted: true,
        completedAt: now,
      },
    });

    return {
      userId: saved.userId,
      personalSummary: saved.personalSummary,
      personalityTraits: saved.personalityTraits,
      valuesAndPriorities: saved.valuesAndPriorities,
      relationshipExpectations: saved.relationshipExpectations,
      isCompleted: saved.isCompleted,
      completedAt: saved.completedAt,
      updatedAt: saved.updatedAt,
    };
  },
};
