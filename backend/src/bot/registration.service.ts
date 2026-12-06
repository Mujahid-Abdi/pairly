import {
  AccountStatus,
  Gender,
  Language,
  RegistrationStep,
  Religion,
  type RegistrationProgress,
} from '@prisma/client';
import { prisma } from '../database/prisma';
import { allowanceService } from '../modules/allowances/allowance.service';
import type { PublicUserProfile } from '../modules/users/user.types';
import {
  userService,
  validateMinimumAge,
} from '../modules/users/user.service';
import { AppError } from '../utils/AppError';

export type StartFlowResult =
  | {
      kind: 'REGISTERED';
      user: PublicUserProfile;
    }
  | {
      kind: 'REGISTRATION';
      progress: RegistrationProgress;
      isResumed: boolean;
    };

export type DobSubmissionResult =
  | {
      ok: true;
      user: PublicUserProfile;
    }
  | {
      ok: false;
      reason: 'INVALID_FORMAT' | 'FUTURE_DATE' | 'UNDER_AGE';
      progress: RegistrationProgress;
    };

export function computeNextRegistrationStep(progress: {
  preferredLanguage: Language | null;
  displayName: string | null;
  religion: Religion | null;
  gender: Gender | null;
}): RegistrationStep {
  if (!progress.preferredLanguage) {
    return RegistrationStep.LANGUAGE;
  }
  if (!progress.displayName) {
    return RegistrationStep.DISPLAY_NAME;
  }
  if (!progress.religion) {
    return RegistrationStep.RELIGION;
  }
  if (!progress.gender) {
    return RegistrationStep.GENDER;
  }
  return RegistrationStep.DATE_OF_BIRTH;
}

export function normalizeDisplayName(rawName: string): string | null {
  const trimmed = rawName.trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    return null;
  }
  if (trimmed.startsWith('/')) {
    return null;
  }
  return trimmed;
}

export const registrationService = {
  /**
   * Handles `/start` by detecting existing registered users or starting/resuming registration.
   */
  async handleStart(
    telegramId: bigint,
    telegramUsername?: string | null,
  ): Promise<StartFlowResult> {
    const existingUser = await userService.findUserByTelegramId(telegramId);
    if (existingUser) {
      const normalizedUsername = telegramUsername ?? null;
      if (normalizedUsername !== existingUser.telegramUsername) {
        const updatedUser = await prisma.user.update({
          where: { id: existingUser.id },
          data: { telegramUsername: normalizedUsername },
          select: {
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
          },
        });
        return {
          kind: 'REGISTERED',
          user: {
            ...updatedUser,
            telegramId: updatedUser.telegramId.toString(),
          },
        };
      }

      return { kind: 'REGISTERED', user: existingUser };
    }

    const existingProgress = await prisma.registrationProgress.findUnique({
      where: { telegramId },
    });

    if (existingProgress) {
      const expectedStep = computeNextRegistrationStep(existingProgress);
      const normalizedUsername = telegramUsername ?? existingProgress.telegramUsername;

      const updated =
        expectedStep !== existingProgress.currentStep ||
        normalizedUsername !== existingProgress.telegramUsername
          ? await prisma.registrationProgress.update({
              where: { telegramId },
              data: {
                currentStep: expectedStep,
                telegramUsername: normalizedUsername,
              },
            })
          : existingProgress;

      return {
        kind: 'REGISTRATION',
        progress: updated,
        isResumed: true,
      };
    }

    const created = await prisma.registrationProgress.upsert({
      where: { telegramId },
      update: {
        telegramUsername: telegramUsername ?? null,
      },
      create: {
        telegramId,
        telegramUsername: telegramUsername ?? null,
        currentStep: RegistrationStep.LANGUAGE,
      },
    });

    return {
      kind: 'REGISTRATION',
      progress: created,
      isResumed: false,
    };
  },

  /**
   * Returns current user or in-progress registration state for a Telegram ID.
   */
  async getState(telegramId: bigint): Promise<
    | { kind: 'REGISTERED'; user: PublicUserProfile }
    | { kind: 'IN_PROGRESS'; progress: RegistrationProgress }
    | { kind: 'UNREGISTERED' }
  > {
    const user = await userService.findUserByTelegramId(telegramId);
    if (user) {
      return { kind: 'REGISTERED', user };
    }

    const progress = await prisma.registrationProgress.findUnique({
      where: { telegramId },
    });

    if (progress) {
      return { kind: 'IN_PROGRESS', progress };
    }

    return { kind: 'UNREGISTERED' };
  },

  /**
   * Saves preferred language and advances registration to the next missing step.
   */
  async setLanguage(
    telegramId: bigint,
    language: Language,
    telegramUsername?: string | null,
  ): Promise<RegistrationProgress> {
    const existingUser = await userService.findUserByTelegramId(telegramId);
    if (existingUser) {
      throw new AppError('User is already registered', 409);
    }

    const existing = await prisma.registrationProgress.findUnique({
      where: { telegramId },
    });

    if (!existing) {
      return prisma.registrationProgress.create({
        data: {
          telegramId,
          telegramUsername: telegramUsername ?? null,
          preferredLanguage: language,
          currentStep: RegistrationStep.DISPLAY_NAME,
        },
      });
    }

    const nextStep = computeNextRegistrationStep({
      preferredLanguage: language,
      displayName: existing.displayName,
      religion: existing.religion,
      gender: existing.gender,
    });

    return prisma.registrationProgress.update({
      where: { telegramId },
      data: {
        preferredLanguage: language,
        telegramUsername: telegramUsername ?? existing.telegramUsername,
        currentStep: nextStep,
      },
    });
  },

  /**
   * Validates and saves display name, advancing registration to the next missing step.
   */
  async setDisplayName(
    telegramId: bigint,
    rawName: string,
  ): Promise<{ ok: true; progress: RegistrationProgress } | { ok: false; progress: RegistrationProgress }> {
    const progress = await prisma.registrationProgress.findUnique({
      where: { telegramId },
    });

    if (!progress) {
      throw new AppError('Registration session not found', 404);
    }

    const normalized = normalizeDisplayName(rawName);
    if (!normalized) {
      return { ok: false, progress };
    }

    const nextStep = computeNextRegistrationStep({
      preferredLanguage: progress.preferredLanguage,
      displayName: normalized,
      religion: progress.religion,
      gender: progress.gender,
    });

    const updated = await prisma.registrationProgress.update({
      where: { telegramId },
      data: {
        displayName: normalized,
        currentStep: nextStep,
      },
    });

    return { ok: true, progress: updated };
  },

  /**
   * Saves religion selection and advances registration to the next missing step.
   */
  async setReligion(
    telegramId: bigint,
    religion: Religion,
  ): Promise<RegistrationProgress> {
    const progress = await prisma.registrationProgress.findUnique({
      where: { telegramId },
    });

    if (!progress) {
      throw new AppError('Registration session not found', 404);
    }

    const nextStep = computeNextRegistrationStep({
      preferredLanguage: progress.preferredLanguage,
      displayName: progress.displayName,
      religion,
      gender: progress.gender,
    });

    return prisma.registrationProgress.update({
      where: { telegramId },
      data: {
        religion,
        currentStep: nextStep,
      },
    });
  },

  /**
   * Saves gender selection and advances registration to date of birth.
   */
  async setGender(
    telegramId: bigint,
    gender: Gender,
  ): Promise<RegistrationProgress> {
    const progress = await prisma.registrationProgress.findUnique({
      where: { telegramId },
    });

    if (!progress) {
      throw new AppError('Registration session not found', 404);
    }

    const nextStep = computeNextRegistrationStep({
      preferredLanguage: progress.preferredLanguage,
      displayName: progress.displayName,
      religion: progress.religion,
      gender,
    });

    return prisma.registrationProgress.update({
      where: { telegramId },
      data: {
        gender,
        currentStep: nextStep,
      },
    });
  },

  /**
   * Validates date of birth (>= 18) and atomically creates the User and removes RegistrationProgress.
   */
  async completeRegistrationWithDob(
    telegramId: bigint,
    rawDob: string,
    telegramUsername?: string | null,
    referenceDate: Date = new Date(),
  ): Promise<DobSubmissionResult> {
    const progress = await prisma.registrationProgress.findUnique({
      where: { telegramId },
    });

    if (!progress) {
      throw new AppError('Registration session not found', 404);
    }

    if (
      !progress.preferredLanguage ||
      !progress.displayName ||
      !progress.religion ||
      !progress.gender
    ) {
      const missingStep = computeNextRegistrationStep(progress);
      const corrected = await prisma.registrationProgress.update({
        where: { telegramId },
        data: { currentStep: missingStep },
      });
      return {
        ok: false,
        reason: 'INVALID_FORMAT',
        progress: corrected,
      };
    }

    let validDob: Date;
    try {
      validDob = validateMinimumAge(rawDob.trim(), 18, referenceDate);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('future')) {
        return { ok: false, reason: 'FUTURE_DATE', progress };
      }
      if (msg.includes('at least 18')) {
        return { ok: false, reason: 'UNDER_AGE', progress };
      }
      return { ok: false, reason: 'INVALID_FORMAT', progress };
    }

    const completedUser = await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { telegramId },
        select: {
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
        },
      });

      if (existingUser) {
        await tx.registrationProgress.deleteMany({ where: { telegramId } });
        return existingUser;
      }

      const createdUser = await tx.user.create({
        data: {
          telegramId,
          telegramUsername: telegramUsername ?? progress.telegramUsername ?? null,
          displayName: progress.displayName!,
          preferredLanguage: progress.preferredLanguage!,
          religion: progress.religion!,
          gender: progress.gender!,
          dateOfBirth: validDob,
          accountStatus: AccountStatus.ACTIVE,
        },
        select: {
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
        },
      });

      await allowanceService.grantInitialRegistrationAllowancesInTx(tx, {
        id: createdUser.id,
        telegramId: createdUser.telegramId,
        displayName: createdUser.displayName,
        preferredLanguage: createdUser.preferredLanguage,
        createdAt: createdUser.createdAt,
      });

      await tx.registrationProgress.deleteMany({ where: { telegramId } });
      return createdUser;
    });

    return {
      ok: true,
      user: {
        ...completedUser,
        telegramId: completedUser.telegramId.toString(),
      },
    };
  },
};
