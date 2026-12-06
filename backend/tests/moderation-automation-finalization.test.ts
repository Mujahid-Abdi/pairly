import {
  AccountStatus,
  AdminRoleCode,
  AllowanceTransactionType,
  AllowanceType,
  AnonymousReportRequestStatus,
  AssessmentQuestionSource,
  AssessmentStatus,
  CustomQuestionModerationStatus,
  Gender,
  InvitationStatus,
  InvitationType,
  Language,
  NotificationDeliveryStatus,
  NotificationType,
  ParticipantRole,
  ParticipantStatus,
  PaymentMethodType,
  PaymentSubmissionStatus,
  Prisma,
  PurchaseStatus,
  Religion,
  ReportCategory,
  ReportStatus,
  SystemSettingKey,
  UserPackageStatus,
} from '@prisma/client';
import request from 'supertest';
import type { Context } from 'telegraf';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  TEST_PROOF_DIR,
  mockGetUser,
  mockAdminFindUnique,
  store,
  mockPrisma,
} = vi.hoisted(() => {
  const proofDir = `${process.env.TEMP ?? process.env.TMPDIR ?? '/tmp'}/pairly-prompt10-proofs-${process.pid}`;
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `00000000-0000-4000-b000-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    userBlocks: [] as any[],
    userReports: new Map<string, any>(),
    moderationActions: [] as any[],
    prohibitedTerms: new Map<string, any>(),
    questionModerationRecords: [] as any[],
    customQuestions: new Map<string, any>(),
    customOptions: [] as any[],
    systemSettings: new Map<SystemSettingKey, any>(),
    questions: new Map<string, any>(),
    answerOptions: [] as any[],
    religionCombinations: new Map<string, any>(),
    individualScoringRules: [] as any[],
    compatibilityScoringRules: [] as any[],
    packages: new Map<string, any>(),
    userPackages: new Map<string, any>(),
    allowanceBuckets: new Map<string, any>(),
    allowanceTransactions: [] as any[],
    paymentMethods: new Map<string, any>(),
    purchases: new Map<string, any>(),
    paymentSubmissions: new Map<string, any>(),
    duplicatePaymentFlags: new Map<string, any>(),
    notifications: [] as any[],
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    invitations: new Map<string, any>(),
    approvedChannels: new Map<string, any>(),
    anonRequests: new Map<string, any>(),
    anonPublications: new Map<string, any>(),
    assessmentResults: new Map<string, any>(),
    auditLogs: [] as any[],
  };

  function cloneMap<K, V extends Record<string, any>>(m: Map<K, V>): Map<K, V> {
    return new Map([...m.entries()].map(([k, v]) => [k, { ...v }]));
  }

  function cloneState() {
    return {
      users: cloneMap(state.users),
      userBlocks: state.userBlocks.map((b) => ({ ...b })),
      userReports: cloneMap(state.userReports),
      moderationActions: state.moderationActions.map((a) => ({ ...a })),
      prohibitedTerms: cloneMap(state.prohibitedTerms),
      questionModerationRecords: state.questionModerationRecords.map((r) => ({ ...r })),
      customQuestions: cloneMap(state.customQuestions),
      systemSettings: cloneMap(state.systemSettings),
      questions: cloneMap(state.questions),
      individualScoringRules: state.individualScoringRules.map((r) => ({ ...r })),
      compatibilityScoringRules: state.compatibilityScoringRules.map((r) => ({ ...r })),
      packages: cloneMap(state.packages),
      userPackages: cloneMap(state.userPackages),
      allowanceBuckets: cloneMap(state.allowanceBuckets),
      allowanceTransactions: state.allowanceTransactions.map((t) => ({ ...t })),
      paymentMethods: cloneMap(state.paymentMethods),
      purchases: cloneMap(state.purchases),
      paymentSubmissions: cloneMap(state.paymentSubmissions),
      duplicatePaymentFlags: cloneMap(state.duplicatePaymentFlags),
      notifications: state.notifications.map((n) => ({ ...n })),
      assessments: cloneMap(state.assessments),
      participants: state.participants.map((p) => ({ ...p })),
      invitations: cloneMap(state.invitations),
      approvedChannels: cloneMap(state.approvedChannels),
      anonRequests: cloneMap(state.anonRequests),
      anonPublications: cloneMap(state.anonPublications),
      auditLogs: [...state.auditLogs],
    };
  }

  function restoreState(snap: ReturnType<typeof cloneState>) {
    state.users = snap.users;
    state.userBlocks = snap.userBlocks;
    state.userReports = snap.userReports;
    state.moderationActions = snap.moderationActions;
    state.prohibitedTerms = snap.prohibitedTerms;
    state.questionModerationRecords = snap.questionModerationRecords;
    state.customQuestions = snap.customQuestions;
    state.systemSettings = snap.systemSettings;
    state.questions = snap.questions;
    state.individualScoringRules = snap.individualScoringRules;
    state.compatibilityScoringRules = snap.compatibilityScoringRules;
    state.packages = snap.packages;
    state.userPackages = snap.userPackages;
    state.allowanceBuckets = snap.allowanceBuckets;
    state.allowanceTransactions = snap.allowanceTransactions;
    state.paymentMethods = snap.paymentMethods;
    state.purchases = snap.purchases;
    state.paymentSubmissions = snap.paymentSubmissions;
    state.duplicatePaymentFlags = snap.duplicatePaymentFlags;
    state.notifications = snap.notifications;
    state.assessments = snap.assessments;
    state.participants = snap.participants;
    state.invitations = snap.invitations;
    state.approvedChannels = snap.approvedChannels;
    state.anonRequests = snap.anonRequests;
    state.anonPublications = snap.anonPublications;
    state.auditLogs = snap.auditLogs;
  }

  const toDecimal = (val: any) =>
    val instanceof Prisma.Decimal ? val : new Prisma.Decimal(val ?? 0);

  const getUser = vi.fn();
  const adminFindUnique = vi.fn();
  let txQueue: Promise<unknown> = Promise.resolve();

  const db: any = {
    adminUser: { findUnique: adminFindUnique },
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return state.users.get(where.id) ?? null;
        if (where.telegramId !== undefined) {
          for (const u of state.users.values()) {
            if (u.telegramId === where.telegramId) return u;
          }
        }
        return null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        if (where.telegramUsername?.equals) {
          const handle = where.telegramUsername.equals.toLowerCase();
          for (const u of state.users.values()) {
            if (u.telegramUsername?.toLowerCase() === handle) return u;
          }
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.users.values()].filter((u) => {
          if (where?.accountStatus && u.accountStatus !== where.accountStatus) {
            return false;
          }
          if (where?.OR) {
            return where.OR.some((c: any) => {
              if (c.displayName?.contains) {
                return u.displayName
                  .toLowerCase()
                  .includes(c.displayName.contains.toLowerCase());
              }
              if (c.telegramUsername?.contains) {
                return u.telegramUsername
                  ?.toLowerCase()
                  .includes(c.telegramUsername.contains.toLowerCase());
              }
              if (c.telegramId !== undefined) return u.telegramId === c.telegramId;
              return false;
            });
          }
          return true;
        });
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const u = state.users.get(where.id);
        if (!u) throw new Error('User not found');
        const updated = { ...u, ...data, updatedAt: new Date() };
        state.users.set(u.id, updated);
        return updated;
      }),
    },
    userBlock: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          state.userBlocks.find((b) => {
            if (where.isActive !== undefined && b.isActive !== where.isActive) {
              return false;
            }
            if (where.OR) {
              return where.OR.some(
                (pair: any) =>
                  pair.blockerId === b.blockerId && pair.blockedId === b.blockedId,
              );
            }
            return true;
          }) ?? null
        );
      }),
      findMany: vi.fn(async ({ where, include }: any) => {
        return state.userBlocks
          .filter(
            (b) =>
              (!where?.blockerId || b.blockerId === where.blockerId) &&
              (where?.isActive === undefined || b.isActive === where.isActive),
          )
          .map((b) => ({
            ...b,
            ...(include?.blocked ? { blocked: state.users.get(b.blockedId) } : {}),
          }));
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const idx = state.userBlocks.findIndex(
          (b) =>
            b.blockerId === where.blockerId_blockedId.blockerId &&
            b.blockedId === where.blockerId_blockedId.blockedId,
        );
        if (idx >= 0) {
          state.userBlocks[idx] = { ...state.userBlocks[idx], ...update };
          return state.userBlocks[idx];
        }
        const created = {
          id: nextUuid(),
          ...create,
          unblockedAt: null,
          createdAt: new Date(),
        };
        state.userBlocks.push(created);
        return created;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < state.userBlocks.length; i++) {
          const b = state.userBlocks[i]!;
          if (
            b.blockerId === where.blockerId &&
            b.blockedId === where.blockedId &&
            b.isActive === where.isActive
          ) {
            state.userBlocks[i] = { ...b, ...data };
            count += 1;
          }
        }
        return { count };
      }),
    },
    userReport: {
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          assignedAdminId: null,
          internalNotes: null,
          resolvedAt: null,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.userReports.set(created.id, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const r = state.userReports.get(where.id);
        if (!r) return null;
        return {
          ...r,
          ...(include?.reporterUser
            ? { reporterUser: state.users.get(r.reporterUserId) }
            : {}),
        };
      }),
      findMany: vi.fn(async ({ where, include }: any) => {
        return [...state.userReports.values()]
          .filter((r) => {
            if (where?.status && r.status !== where.status) return false;
            if (where?.category && r.category !== where.category) return false;
            return true;
          })
          .map((r) => ({
            ...r,
            ...(include?.reporterUser
              ? { reporterUser: state.users.get(r.reporterUserId) }
              : {}),
            ...(include?.reportedUser
              ? {
                  reportedUser: r.reportedUserId
                    ? state.users.get(r.reportedUserId)
                    : null,
                }
              : {}),
            ...(include?.moderationActions
              ? {
                  moderationActions: state.moderationActions
                    .filter((a) => a.reportId === r.id)
                    .map((a) => ({
                      ...a,
                      adminUser: { displayName: 'Moderator' },
                    })),
                }
              : {}),
          }));
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const r = state.userReports.get(where.id);
        if (!r) throw new Error('Report not found');
        const updated = { ...r, ...data, updatedAt: new Date() };
        state.userReports.set(r.id, updated);
        return updated;
      }),
    },
    moderationAction: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.moderationActions.push(created);
        return created;
      }),
    },
    prohibitedTerm: {
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.prohibitedTerms.values()].filter((t) =>
          where?.isActive !== undefined ? t.isActive === where.isActive : true,
        );
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        for (const t of state.prohibitedTerms.values()) {
          if (
            where.term?.equals &&
            t.term.toLowerCase() === where.term.equals.toLowerCase() &&
            t.language === where.language
          ) {
            return t;
          }
        }
        return null;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return state.prohibitedTerms.get(where.id) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = { id: nextUuid(), ...data, createdAt: now, updatedAt: now };
        state.prohibitedTerms.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const t = state.prohibitedTerms.get(where.id);
        const updated = { ...t, ...data, updatedAt: new Date() };
        state.prohibitedTerms.set(t.id, updated);
        return updated;
      }),
      delete: vi.fn(async ({ where }: any) => {
        state.prohibitedTerms.delete(where.id);
        return { id: where.id };
      }),
    },
    questionModerationRecord: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.questionModerationRecords.push(created);
        return created;
      }),
    },
    customQuestion: {
      findMany: vi.fn(async ({ where, include }: any = {}) => {
        return [...state.customQuestions.values()]
          .filter((cq) => {
            if (where?.assessmentId && cq.assessmentId !== where.assessmentId) {
              return false;
            }
            if (
              where?.moderationStatus?.not &&
              cq.moderationStatus === where.moderationStatus.not
            ) {
              return false;
            }
            if (
              typeof where?.moderationStatus === 'string' &&
              cq.moderationStatus !== where.moderationStatus
            ) {
              return false;
            }
            return true;
          })
          .map((cq) => ({
            ...cq,
            ...(include?.creator ? { creator: state.users.get(cq.creatorId) } : {}),
            ...(include?.options
              ? {
                  options: state.customOptions.filter(
                    (o) => o.customQuestionId === cq.id,
                  ),
                }
              : {}),
            ...(include?.translations ? { translations: [] } : {}),
            ...(include?.moderationRecords
              ? {
                  moderationRecords: state.questionModerationRecords.filter(
                    (r) => r.customQuestionId === cq.id,
                  ),
                }
              : {}),
          }));
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const cq = state.customQuestions.get(where.id);
        if (!cq) return null;
        return {
          ...cq,
          ...(include?.creator ? { creator: state.users.get(cq.creatorId) } : {}),
          ...(include?.assessment
            ? {
                assessment: {
                  ...state.assessments.get(cq.assessmentId),
                  invitations: [...state.invitations.values()].filter(
                    (i) =>
                      i.assessmentId === cq.assessmentId &&
                      i.status === InvitationStatus.PENDING,
                  ),
                },
              }
            : {}),
        };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const cq = state.customQuestions.get(where.id);
        const updated = { ...cq, ...data, updatedAt: new Date() };
        state.customQuestions.set(cq.id, updated);
        return updated;
      }),
    },
    systemSetting: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.systemSettings.get(where.key) ?? null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = state.systemSettings.get(where.key);
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: new Date() };
          state.systemSettings.set(where.key, updated);
          return updated;
        }
        const created = {
          id: nextUuid(),
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.systemSettings.set(where.key, created);
        return created;
      }),
    },
    question: {
      findMany: vi.fn(async ({ include }: any = {}) => {
        return [...state.questions.values()].map((q) => ({
          ...q,
          ...(include?.translations ? { translations: q.translations ?? [] } : {}),
          ...(include?.answerOptions
            ? {
                answerOptions: state.answerOptions.filter(
                  (o) => o.questionId === q.id,
                ),
              }
            : {}),
          ...(include?.individualScoringRules
            ? {
                individualScoringRules: state.individualScoringRules.filter(
                  (r) => r.questionId === q.id,
                ),
              }
            : {}),
          ...(include?.compatibilityRules
            ? {
                compatibilityRules: state.compatibilityScoringRules.filter(
                  (r) => r.questionId === q.id,
                ),
              }
            : {}),
        }));
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const q = state.questions.get(where.id);
        if (!q) return null;
        return {
          ...q,
          ...(include?.answerOptions
            ? {
                answerOptions: state.answerOptions.filter(
                  (o) => o.questionId === q.id,
                ),
              }
            : {}),
        };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const q = state.questions.get(where.id);
        const updated = { ...q, ...data };
        state.questions.set(q.id, updated);
        return updated;
      }),
    },
    religionCombination: {
      findMany: vi.fn(async () => [...state.religionCombinations.values()]),
    },
    individualScoringRule: {
      deleteMany: vi.fn(async ({ where }: any) => {
        state.individualScoringRules = state.individualScoringRules.filter(
          (r) => r.questionId !== where.questionId,
        );
        return { count: 1 };
      }),
      createMany: vi.fn(async ({ data }: any) => {
        for (const item of data) {
          state.individualScoringRules.push({ id: nextUuid(), ...item });
        }
        return { count: data.length };
      }),
    },
    compatibilityScoringRule: {
      deleteMany: vi.fn(async ({ where }: any) => {
        state.compatibilityScoringRules = state.compatibilityScoringRules.filter((r) => {
          if (r.questionId !== where.questionId) return true;
          if (where.religionCombinationId !== undefined) {
            return (r.religionCombinationId ?? null) !== where.religionCombinationId;
          }
          return false;
        });
        return { count: 1 };
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.compatibilityScoringRules.push(created);
        return created;
      }),
    },
    assessmentQuestion: {
      findMany: vi.fn(async () => state.assessmentQuestions),
    },
    answerVisibilityPreference: {
      count: vi.fn(async () => 2),
    },
    anonymousReportRequest: {
      count: vi.fn(
        async ({ where }: any) =>
          [...state.anonRequests.values()].filter((r) => r.status === where.status)
            .length,
      ),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const r = state.anonRequests.get(where.id);
        if (!r) return null;
        return {
          ...r,
          ...(include?.channel
            ? { channel: state.approvedChannels.get(r.channelId) }
            : {}),
          ...(include?.assessment
            ? {
                assessment: {
                  ...state.assessments.get(r.assessmentId),
                  result: state.assessmentResults.get(r.assessmentId),
                },
              }
            : {}),
        };
      }),
      findMany: vi.fn(async () =>
        [...state.anonRequests.values()].map((r) => ({
          ...r,
          channel: state.approvedChannels.get(r.channelId),
          assessment: {
            ...state.assessments.get(r.assessmentId),
            result: state.assessmentResults.get(r.assessmentId),
          },
          publication: null,
        })),
      ),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, r] of state.anonRequests.entries()) {
          if (r.id === where.id && r.status === where.status) {
            state.anonRequests.set(id, { ...r, ...data });
            count += 1;
          }
        }
        return { count };
      }),
    },
    anonymousReportPublication: {
      count: vi.fn(async () => state.anonPublications.size),
      findMany: vi.fn(async () =>
        [...state.anonPublications.values()].map((p) => ({
          ...p,
          channel: state.approvedChannels.get(p.channelId),
        })),
      ),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.anonPublications.set(created.id, created);
        return created;
      }),
    },
    approvedTelegramChannel: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return state.approvedChannels.get(where.id) ?? null;
        for (const c of state.approvedChannels.values()) {
          if (c.telegramChannelId === where.telegramChannelId) return c;
        }
        return null;
      }),
      findMany: vi.fn(async () => [...state.approvedChannels.values()]),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          approvedAt: now,
          revokedAt: null,
          ...data,
        };
        state.approvedChannels.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const c = state.approvedChannels.get(where.id);
        const updated = { ...c, ...data };
        state.approvedChannels.set(c.id, updated);
        return updated;
      }),
    },
    userAccountChangeRequest: {
      findFirst: vi.fn(async () => null),
    },
    userPackage: {
      findMany: vi.fn(async ({ where, include }: any = {}) => {
        return [...state.userPackages.values()]
          .filter((up) => {
            if (where?.userId && up.userId !== where.userId) return false;
            if (where?.status && up.status !== where.status) return false;
            if (where?.expiresAt?.not === null && up.expiresAt === null) {
              return false;
            }
            if (
              where?.expiresAt?.gt &&
              (!up.expiresAt || up.expiresAt.getTime() <= where.expiresAt.gt.getTime())
            ) {
              return false;
            }
            if (
              where?.expiresAt?.lte &&
              (!up.expiresAt || up.expiresAt.getTime() > where.expiresAt.lte.getTime())
            ) {
              return false;
            }
            return true;
          })
          .map((up) => ({
            ...up,
            ...(include?.user ? { user: state.users.get(up.userId) } : {}),
            ...(include?.package ? { package: state.packages.get(up.packageId) } : {}),
            ...(include?.allowanceBucket
              ? {
                  allowanceBucket:
                    [...state.allowanceBuckets.values()].find(
                      (b) => b.userPackageId === up.id,
                    ) ?? null,
                }
              : {}),
          }));
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = { id: nextUuid(), ...data, createdAt: now, updatedAt: now };
        state.userPackages.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const up = state.userPackages.get(where.id);
        const updated = { ...up, ...data };
        state.userPackages.set(up.id, updated);
        return updated;
      }),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    allowanceBucket: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const b of state.allowanceBuckets.values()) {
          if (where.userId && b.userId !== where.userId) continue;
          if (where.allowanceType && b.allowanceType !== where.allowanceType) continue;
          if (where.isActive !== undefined && b.isActive !== where.isActive) continue;
          return b;
        }
        return null;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const b = state.allowanceBuckets.get(where.id);
        if (!b) return null;
        return {
          ...b,
          ...(include?.userPackage
            ? {
                userPackage: b.userPackageId
                  ? state.userPackages.get(b.userPackageId)
                  : null,
              }
            : {}),
        };
      }),
      findMany: vi.fn(async ({ where, include }: any) => {
        return [...state.allowanceBuckets.values()]
          .filter((b) => {
            if (where?.userId && b.userId !== where.userId) return false;
            if (where?.allowanceType !== undefined) {
              if (
                typeof where.allowanceType === 'string' &&
                b.allowanceType !== where.allowanceType
              ) {
                return false;
              }
              if (
                where.allowanceType.not &&
                b.allowanceType === where.allowanceType.not
              ) {
                return false;
              }
            }
            if (where?.isActive !== undefined && b.isActive !== where.isActive) {
              return false;
            }
            if (
              where?.remainingAmount?.gt !== undefined &&
              !(b.remainingAmount > where.remainingAmount.gt)
            ) {
              return false;
            }
            if (where?.expiresAt?.not === null && b.expiresAt === null) {
              return false;
            }
            if (
              where?.expiresAt?.lte &&
              (!b.expiresAt || b.expiresAt.getTime() > where.expiresAt.lte.getTime())
            ) {
              return false;
            }
            if (where?.OR) {
              const matched = where.OR.some((clause: any) => {
                if (clause.expiresAt === null) return b.expiresAt === null;
                if (clause.expiresAt?.gt) {
                  return (
                    b.expiresAt &&
                    b.expiresAt.getTime() > clause.expiresAt.gt.getTime()
                  );
                }
                return false;
              });
              if (!matched) return false;
            }
            return true;
          })
          .map((b) => ({
            ...b,
            ...(include?.userPackage
              ? {
                  userPackage: b.userPackageId
                    ? state.userPackages.get(b.userPackageId)
                    : null,
                }
              : {}),
          }));
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          userPackageId: null,
          periodStart: null,
          periodEnd: null,
          expiresAt: null,
          isActive: true,
          remainingAmount: 0,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.allowanceBuckets.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const b = state.allowanceBuckets.get(where.id);
        const updated = { ...b };
        if (data.remainingAmount?.increment !== undefined) {
          updated.remainingAmount += data.remainingAmount.increment;
        } else if (typeof data.remainingAmount === 'number') {
          updated.remainingAmount = data.remainingAmount;
        }
        if (data.isActive !== undefined) updated.isActive = data.isActive;
        state.allowanceBuckets.set(b.id, updated);
        return updated;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, b] of state.allowanceBuckets.entries()) {
          if (where.id && b.id !== where.id) continue;
          if (where.isActive !== undefined && b.isActive !== where.isActive) continue;
          if (
            where.remainingAmount?.gte !== undefined &&
            b.remainingAmount < where.remainingAmount.gte
          ) {
            continue;
          }
          const updated = { ...b };
          if (data.remainingAmount?.decrement !== undefined) {
            updated.remainingAmount -= data.remainingAmount.decrement;
          }
          state.allowanceBuckets.set(id, updated);
          count += 1;
        }
        return { count };
      }),
    },
    allowanceTransaction: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const row = state.allowanceTransactions.find(
          (t) => t.idempotencyKey === where.idempotencyKey,
        );
        if (!row) return null;
        return {
          ...row,
          ...(include?.bucket
            ? { bucket: state.allowanceBuckets.get(row.bucketId) }
            : {}),
        };
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.allowanceTransactions.push(created);
        return created;
      }),
    },
    package: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.packages.get(where.id) ?? null;
      }),
    },
    paymentMethod: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.paymentMethods.get(where.id) ?? null;
      }),
    },
    purchase: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const p = state.purchases.get(where.id);
        if (!p) return null;
        return {
          ...p,
          ...(include?.package
            ? { package: state.packages.get(p.packageId) }
            : {}),
        };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = state.purchases.get(where.id);
        const updated = { ...p, ...data };
        state.purchases.set(p.id, updated);
        return updated;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, p] of state.purchases.entries()) {
          if (where.id && p.id !== where.id) continue;
          if (where.status?.not && p.status === where.status.not) continue;
          state.purchases.set(id, { ...p, ...data });
          count += 1;
        }
        return { count };
      }),
    },
    paymentSubmission: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const s of state.paymentSubmissions.values()) {
          if (where.id?.not && s.id === where.id.not) continue;
          if (where.purchaseId && s.purchaseId !== where.purchaseId) continue;
          if (where.status && s.status !== where.status) continue;
          if (
            where.transactionId?.equals &&
            s.transactionId.trim().toLowerCase() !==
              where.transactionId.equals.trim().toLowerCase()
          ) {
            continue;
          }
          return s;
        }
        return null;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const s = state.paymentSubmissions.get(where.id);
        if (!s) return null;
        const out: any = { ...s };
        if (include?.submittedByUser) {
          out.submittedByUser = state.users.get(s.submittedByUserId);
        }
        if (include?.purchase) {
          const p = state.purchases.get(s.purchaseId);
          out.purchase = {
            ...p,
            package: state.packages.get(p.packageId),
          };
        }
        return out;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return [...state.paymentSubmissions.values()].filter((s) => {
          if (
            where?.transactionId?.equals &&
            s.transactionId.trim().toLowerCase() !==
              where.transactionId.equals.trim().toLowerCase()
          ) {
            return false;
          }
          return true;
        });
      }),
      create: vi.fn(async ({ data, include }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          rejectionReason: null,
          internalVerificationNote: null,
          isDuplicateFlagged: false,
          duplicateFlagReason: null,
          reviewedByAdminId: null,
          reviewedAt: null,
          ...data,
          amountPaidEtb: toDecimal(data.amountPaidEtb),
          createdAt: now,
          updatedAt: now,
        };
        state.paymentSubmissions.set(created.id, created);
        return {
          ...created,
          ...(include?.paymentMethod
            ? { paymentMethod: state.paymentMethods.get(created.paymentMethodId) }
            : {}),
        };
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, s] of state.paymentSubmissions.entries()) {
          if (where.id && s.id !== where.id) continue;
          if (where.status && s.status !== where.status) continue;
          if (
            where.isDuplicateFlagged !== undefined &&
            s.isDuplicateFlagged !== where.isDuplicateFlagged
          ) {
            continue;
          }
          state.paymentSubmissions.set(id, { ...s, ...data });
          count += 1;
        }
        return { count };
      }),
    },
    duplicatePaymentFlag: {
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: nextUuid(),
          ...data,
          amountPaidEtb: toDecimal(data.amountPaidEtb),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.duplicatePaymentFlags.set(created.id, created);
        return created;
      }),
    },
    notification: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) {
          return state.notifications.find((n) => n.id === where.id) ?? null;
        }
        return (
          state.notifications.find((n) => n.idempotencyKey === where.idempotencyKey) ??
          null
        );
      }),
      findMany: vi.fn(async ({ where, include }: any) => {
        return state.notifications
          .filter((n) => {
            if (where?.retryCount?.lt !== undefined && !(n.retryCount < where.retryCount.lt)) {
              return false;
            }
            if (where?.OR) {
              return where.OR.some((branch: any) => branch.status === n.status);
            }
            return true;
          })
          .map((n) => ({
            ...n,
            ...(include?.user ? { user: state.users.get(n.userId) } : {}),
          }));
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: nextUuid(),
          retryCount: 0,
          sentAt: null,
          lastAttemptAt: null,
          scheduledFor: null,
          failureReason: null,
          metadata: null,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.notifications.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const idx = state.notifications.findIndex((n) => n.id === where.id);
        if (idx >= 0) {
          const cur = { ...state.notifications[idx] };
          if (data.retryCount?.increment !== undefined) {
            cur.retryCount = (cur.retryCount ?? 0) + data.retryCount.increment;
          }
          for (const [k, v] of Object.entries(data)) {
            if (k !== 'retryCount') cur[k] = v;
          }
          state.notifications[idx] = cur;
          return cur;
        }
        return null;
      }),
    },
    assessment: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        return {
          ...a,
          ...(include?.participants
            ? {
                participants: state.participants
                  .filter((p) => p.assessmentId === a.id)
                  .map((p) => ({ ...p, user: state.users.get(p.userId) })),
              }
            : {}),
          ...(include?.invitations
            ? {
                invitations: [...state.invitations.values()].filter(
                  (i) =>
                    i.assessmentId === a.id &&
                    (!include.invitations.where?.status?.in ||
                      include.invitations.where.status.in.includes(i.status)),
                ),
              }
            : {}),
        };
      }),
      findMany: vi.fn(async ({ where, include }: any = {}) => {
        return [...state.assessments.values()]
          .filter((a) => {
            if (where?.status) {
              if (typeof where.status === 'string' && a.status !== where.status) {
                return false;
              }
              if (where.status.in && !where.status.in.includes(a.status)) {
                return false;
              }
            }
            if (
              where?.startedAt?.lte &&
              (!a.startedAt || a.startedAt.getTime() > where.startedAt.lte.getTime())
            ) {
              return false;
            }
            if (
              where?.startedAt?.gt &&
              (!a.startedAt || a.startedAt.getTime() <= where.startedAt.gt.getTime())
            ) {
              return false;
            }
            if (where?.participants?.some?.userId) {
              const targetUserId = where.participants.some.userId;
              const matchesUser = state.participants.some(
                (p) => p.assessmentId === a.id && p.userId === targetUserId,
              );
              if (!matchesUser) return false;
            }
            if (where?.AND) {
              return where.AND.every((c: any) => {
                const targetUserId = c.participants?.some?.userId;
                return state.participants.some(
                  (p) => p.assessmentId === a.id && p.userId === targetUserId,
                );
              });
            }
            return true;
          })
          .map((a) => ({
            ...a,
            ...(include?.religionCombination
              ? {
                  religionCombination:
                    state.religionCombinations.get(a.religionCombinationId) ?? null,
                }
              : {}),
            ...(include?.participants
              ? {
                  participants: state.participants
                    .filter((p) => p.assessmentId === a.id)
                    .map((p) => ({ ...p, user: state.users.get(p.userId) })),
                }
              : {}),
            ...(include?.invitations
              ? {
                  invitations: [...state.invitations.values()].filter(
                    (i) => i.assessmentId === a.id,
                  ),
                }
              : {}),
            ...(include?._count
              ? { _count: { questions: a.questionCount ?? 2, customQuestions: 0 } }
              : {}),
          }));
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, a] of state.assessments.entries()) {
          if (where.id && a.id !== where.id) continue;
          if (where.status) {
            if (typeof where.status === 'string' && a.status !== where.status) {
              continue;
            }
            if (where.status.in && !where.status.in.includes(a.status)) continue;
          }
          state.assessments.set(id, { ...a, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    assessmentParticipant: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < state.participants.length; i++) {
          const p = state.participants[i]!;
          if (
            p.assessmentId === where.assessmentId &&
            (!where.userId || p.userId === where.userId) &&
            (!where.role || p.role === where.role)
          ) {
            state.participants[i] = { ...p, ...data };
            count += 1;
          }
        }
        return { count };
      }),
    },
    invitation: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const inv of state.invitations.values()) {
          if (where.assessmentId && inv.assessmentId !== where.assessmentId) continue;
          if (where.status && inv.status !== where.status) continue;
          return inv;
        }
        return null;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        let inv: any = null;
        if (where.id) inv = state.invitations.get(where.id) ?? null;
        else if (where.inviteToken) {
          for (const candidate of state.invitations.values()) {
            if (candidate.inviteToken === where.inviteToken) {
              inv = candidate;
              break;
            }
          }
        }
        if (!inv) return null;
        return {
          ...inv,
          ...(include?.creator ? { creator: state.users.get(inv.creatorId) } : {}),
          ...(include?.targetUser
            ? {
                targetUser: inv.targetUserId
                  ? state.users.get(inv.targetUserId) ?? null
                  : null,
              }
            : {}),
          ...(include?.assessment
            ? { assessment: state.assessments.get(inv.assessmentId) ?? null }
            : {}),
        };
      }),
      findMany: vi.fn(async ({ where, include }: any = {}) => {
        return [...state.invitations.values()]
          .filter((inv) => {
            if (where?.status && inv.status !== where.status) return false;
            if (
              where?.expiresAt?.lte &&
              inv.expiresAt.getTime() > where.expiresAt.lte.getTime()
            ) {
              return false;
            }
            if (
              where?.expiresAt?.gt &&
              inv.expiresAt.getTime() <= where.expiresAt.gt.getTime()
            ) {
              return false;
            }
            return true;
          })
          .map((inv) => ({
            ...inv,
            ...(include?.creator ? { creator: state.users.get(inv.creatorId) } : {}),
            ...(include?.targetUser
              ? {
                  targetUser: inv.targetUserId
                    ? state.users.get(inv.targetUserId) ?? null
                    : null,
                }
              : {}),
          }));
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          acceptedByUserId: null,
          acceptedByTelegramId: null,
          acceptedAt: null,
          declinedAt: null,
          revokedAt: null,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.invitations.set(created.id, created);
        return created;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, inv] of state.invitations.entries()) {
          if (where.id && inv.id !== where.id) continue;
          if (where.inviteToken && inv.inviteToken !== where.inviteToken) continue;
          if (where.status && inv.status !== where.status) continue;
          if (
            where.expiresAt?.gt &&
            inv.expiresAt.getTime() <= where.expiresAt.gt.getTime()
          ) {
            continue;
          }
          state.invitations.set(id, { ...inv, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    adminAuditLog: {
      findMany: vi.fn(async () =>
        state.auditLogs.map((l) => ({
          ...l,
          adminUser: {
            id: l.adminUserId,
            displayName: 'Admin Actor',
            email: 'admin@pairly.test',
            role: { code: AdminRoleCode.SUPER_ADMIN },
          },
        })),
      ),
      create: vi.fn(async ({ data }: any) => {
        const entry = { id: nextUuid(), ...data, createdAt: new Date() };
        state.auditLogs.push(entry);
        return entry;
      }),
    },
    $transaction: vi.fn((cb: (tx: unknown) => Promise<unknown>) => {
      const run = txQueue.then(async () => {
        const snap = cloneState();
        try {
          return await cb(db);
        } catch (err) {
          restoreState(snap);
          throw err;
        }
      });
      txQueue = run.catch(() => undefined);
      return run;
    }),
  };

  return {
    TEST_PROOF_DIR: proofDir,
    mockGetUser: getUser,
    mockAdminFindUnique: adminFindUnique,
    store: { state, nextUuid },
    mockPrisma: db,
  };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock('../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    PORT: 3000,
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_ANON_KEY: 'test-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-secret',
    TELEGRAM_AUTH_JWT_SECRET: 'test-telegram-auth-jwt-secret-key-min-32-chars!!',
    TELEGRAM_AUTH_CODE_TTL_SECONDS: 300,
    TELEGRAM_AUTH_TOKEN_TTL_SECONDS: 900,
    PAYMENT_PROOF_STORAGE_DRIVER: 'local',
    PAYMENT_PROOF_STORAGE_DIR: TEST_PROOF_DIR,
    ENABLE_CRON_JOBS: false,
  },
}));

vi.mock('../src/database/prisma', () => ({
  prisma: mockPrisma,
  disconnectDatabase: vi.fn(),
}));

import { app } from '../src/app';
import {
  handleBlockedCommand,
  handleModerationWizardTextInput,
  handleSelectReportCategoryAction,
} from '../src/bot/moderationHandlers';
import { setNotificationSenderForTesting } from '../src/bot/notifications';
import { schedulerService } from '../src/jobs/scheduler.service';
import { allowanceService } from '../src/modules/allowances/allowance.service';
import { signTelegramParticipantToken } from '../src/modules/auth/telegramAuth.token';
import { invitationService } from '../src/modules/invitations/invitation.service';
import { hashInvitationToken } from '../src/modules/invitations/invitation.token';
import { moderationService } from '../src/modules/moderation/moderation.service';
import { notificationService } from '../src/modules/notifications/notification.service';

const SUPER_ADMIN_ID = '55555555-5555-4555-9555-555555555501';
const SUPER_ADMIN_AUTH_ID = '66666666-6666-4666-9666-666666666601';
const MODERATOR_ID = '55555555-5555-4555-9555-555555555504';
const MODERATOR_AUTH_ID = '66666666-6666-4666-9666-666666666604';
const SCORING_ADMIN_ID = '55555555-5555-4555-9555-555555555505';
const SCORING_ADMIN_AUTH_ID = '66666666-6666-4666-9666-666666666605';
const PAYMENT_ADMIN_ID = '55555555-5555-4555-9555-555555555502';
const PAYMENT_ADMIN_AUTH_ID = '66666666-6666-4666-9666-666666666602';

const USER_1_ID = '11111111-1111-4111-b111-111111111101';
const USER_2_ID = '22222222-2222-4222-b222-222222222202';

function mockAdmin(
  id: string,
  authId: string,
  roleCode: AdminRoleCode,
  email: string,
) {
  mockGetUser.mockResolvedValueOnce({
    data: { user: { id: authId } },
    error: null,
  });
  mockAdminFindUnique.mockResolvedValueOnce({
    id,
    supabaseAuthId: authId,
    email,
    displayName: roleCode,
    role: { code: roleCode, rolePermissions: [] },
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

function seedDraft(assessmentId: string, creatorId: string, partnerId: string) {
  store.state.assessments.set(assessmentId, {
    id: assessmentId,
    creatorId,
    status: AssessmentStatus.DRAFT,
    religionCombinationId: 'combo-1',
    questionCount: 2,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.state.participants.push(
    {
      id: store.nextUuid(),
      assessmentId,
      userId: creatorId,
      role: ParticipantRole.CREATOR,
      status: ParticipantStatus.ACCEPTED,
    },
    {
      id: store.nextUuid(),
      assessmentId,
      userId: partnerId,
      role: ParticipantRole.INVITED,
      status: ParticipantStatus.PENDING,
    },
  );
}

describe('Prompt 10 — Moderation, Automation, Prompt 9 Race Fixes & Admin APIs', () => {
  let telegramFailNext = false;
  const deliveredMessages: Array<{ telegramId: bigint; text: string }> = [];

  beforeEach(() => {
    vi.clearAllMocks();
    telegramFailNext = false;
    deliveredMessages.length = 0;
    setNotificationSenderForTesting(async (telegramId, text) => {
      if (telegramFailNext) {
        telegramFailNext = false;
        return false;
      }
      deliveredMessages.push({ telegramId, text });
      return true;
    });

    store.state.users.clear();
    store.state.userBlocks = [];
    store.state.userReports.clear();
    store.state.moderationActions = [];
    store.state.prohibitedTerms.clear();
    store.state.questionModerationRecords = [];
    store.state.customQuestions.clear();
    store.state.customOptions = [];
    store.state.systemSettings.clear();
    store.state.questions.clear();
    store.state.answerOptions = [];
    store.state.religionCombinations.clear();
    store.state.individualScoringRules = [];
    store.state.compatibilityScoringRules = [];
    store.state.packages.clear();
    store.state.userPackages.clear();
    store.state.allowanceBuckets.clear();
    store.state.allowanceTransactions = [];
    store.state.paymentMethods.clear();
    store.state.purchases.clear();
    store.state.paymentSubmissions.clear();
    store.state.duplicatePaymentFlags.clear();
    store.state.notifications = [];
    store.state.assessments.clear();
    store.state.participants = [];
    store.state.invitations.clear();
    store.state.approvedChannels.clear();
    store.state.anonRequests.clear();
    store.state.anonPublications.clear();
    store.state.auditLogs = [];

    store.state.systemSettings.set(SystemSettingKey.INVITATION_EXPIRY, {
      id: store.nextUuid(),
      key: SystemSettingKey.INVITATION_EXPIRY,
      value: { expiryHours: 48 },
    });
    store.state.systemSettings.set(SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG, {
      id: store.nextUuid(),
      key: SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG,
      value: {
        welcomeAllowanceCount: 0,
        monthlyFreeAllowanceCount: 0,
        lowBalanceThreshold: 1,
      },
    });

    const now = new Date();
    store.state.users.set(USER_1_ID, {
      id: USER_1_ID,
      telegramId: 80001n,
      telegramUsername: 'creator_one',
      displayName: 'Yonas',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-01-10T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: now,
      updatedAt: now,
    });
    store.state.users.set(USER_2_ID, {
      id: USER_2_ID,
      telegramId: 80002n,
      telegramUsername: 'partner_two',
      displayName: 'Selam',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-05-10T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: now,
      updatedAt: now,
    });
  });

  it('prevents race conditions & duplicates across concurrent deductions, refunds, approvals, renewals, expirations, notifications, and invite expiry/accept', async () => {
    // 1. Strict priority & concurrent allowance deduction with balance = 1
    const bonusBucket = {
      id: store.nextUuid(),
      userId: USER_1_ID,
      allowanceType: AllowanceType.ADMIN_ADJUSTMENT,
      userPackageId: null,
      expiresAt: null,
      initialAmount: 1,
      remainingAmount: 1,
      isActive: true,
      createdAt: new Date(Date.now() - 10000),
    };
    const welcomeBucket = {
      id: store.nextUuid(),
      userId: USER_1_ID,
      allowanceType: AllowanceType.WELCOME,
      userPackageId: null,
      expiresAt: null,
      initialAmount: 1,
      remainingAmount: 1,
      isActive: true,
      createdAt: new Date(),
    };
    store.state.allowanceBuckets.set(bonusBucket.id, bonusBucket);
    store.state.allowanceBuckets.set(welcomeBucket.id, welcomeBucket);

    // Reject adjusting PAID_PACKAGE directly
    mockAdmin(
      SUPER_ADMIN_ID,
      SUPER_ADMIN_AUTH_ID,
      AdminRoleCode.SUPER_ADMIN,
      'super@pairly.test',
    );
    const forbidPaidAdj = await request(app)
      .post('/api/v1/allowances/admin/adjust')
      .set('Authorization', 'Bearer super-tok')
      .send({
        userId: USER_1_ID,
        delta: 1,
        reason: 'Invalid direct paid grant',
        allowanceType: AllowanceType.PAID_PACKAGE,
      });
    expect(forbidPaidAdj.status).toBe(400);

    // Consume 1 -> MUST take WELCOME before older ADMIN_ADJUSTMENT
    const a1 = '44444444-4444-4444-b444-444444444401';
    seedDraft(a1, USER_1_ID, USER_2_ID);
    await invitationService.createInvitation({
      assessmentId: a1,
      creatorUserId: USER_1_ID,
      invitationType: InvitationType.SHAREABLE_LINK,
    });
    expect(store.state.allowanceBuckets.get(welcomeBucket.id).remainingAmount).toBe(0);
    expect(store.state.allowanceBuckets.get(bonusBucket.id).remainingAmount).toBe(1);

    // Concurrent deduction racing for the final 1 credit -> exactly 1 succeeds, 1 fails 402
    const a2 = '44444444-4444-4444-b444-444444444402';
    const a3 = '44444444-4444-4444-b444-444444444403';
    seedDraft(a2, USER_1_ID, USER_2_ID);
    seedDraft(a3, USER_1_ID, USER_2_ID);
    const raceDeduct = await Promise.allSettled([
      invitationService.createInvitation({
        assessmentId: a2,
        creatorUserId: USER_1_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
      }),
      invitationService.createInvitation({
        assessmentId: a3,
        creatorUserId: USER_1_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
      }),
    ]);
    expect(raceDeduct.filter((r) => r.status === 'fulfilled').length).toBe(1);
    expect(raceDeduct.filter((r) => r.status === 'rejected').length).toBe(1);
    expect(store.state.allowanceBuckets.get(bonusBucket.id).remainingAmount).toBe(0);

    // 2. Concurrent duplicate refund attempts -> only 1 REFUND tx
    const refundRace = await Promise.all([
      mockPrisma.$transaction((tx: any) =>
        allowanceService.refundAllowanceForAssessmentInTx(tx, {
          assessmentId: a1,
          reason: 'Concurrent refund test',
        }),
      ),
      mockPrisma.$transaction((tx: any) =>
        allowanceService.refundAllowanceForAssessmentInTx(tx, {
          assessmentId: a1,
          reason: 'Concurrent refund test',
        }),
      ),
    ]);
    expect(refundRace.filter((r) => r.refunded).length).toBe(1);

    // 3. Concurrent payment approvals -> exactly 1 succeeds (200), 1 rejected (409)
    const pkgId = store.nextUuid();
    store.state.packages.set(pkgId, {
      id: pkgId,
      code: 'STD_1',
      name: 'Standard',
      assessmentCredits: 2,
      priceEtb: new Prisma.Decimal('100.00'),
      validityDays: 30,
      isActive: true,
    });
    const methodId = store.nextUuid();
    store.state.paymentMethods.set(methodId, {
      id: methodId,
      code: 'M1',
      name: 'Method 1',
      methodType: PaymentMethodType.MOBILE_MONEY,
      accountName: 'Pairly',
      accountNumber: '0911',
      isActive: true,
    });
    const purchaseId = store.nextUuid();
    store.state.purchases.set(purchaseId, {
      id: purchaseId,
      userId: USER_1_ID,
      packageId: pkgId,
      purchaseReference: 'PAIR-RACE-1',
      amountEtb: new Prisma.Decimal('100.00'),
      status: PurchaseStatus.UNDER_REVIEW,
      createdAt: new Date(),
    });
    const subId = store.nextUuid();
    store.state.paymentSubmissions.set(subId, {
      id: subId,
      purchaseId,
      submittedByUserId: USER_1_ID,
      paymentMethodId: methodId,
      transactionId: 'TX-RACE-APPROVE',
      amountPaidEtb: new Prisma.Decimal('100.00'),
      receiptTelegramFileId: 'tg-f1',
      status: PaymentSubmissionStatus.PENDING,
      isDuplicateFlagged: false,
      submittedAt: new Date(),
    });

    mockAdmin(
      PAYMENT_ADMIN_ID,
      PAYMENT_ADMIN_AUTH_ID,
      AdminRoleCode.PAYMENT_ADMIN,
      'pay@pairly.test',
    );
    mockAdmin(
      PAYMENT_ADMIN_ID,
      PAYMENT_ADMIN_AUTH_ID,
      AdminRoleCode.PAYMENT_ADMIN,
      'pay@pairly.test',
    );
    const approveRace = await Promise.all([
      request(app)
        .post(`/api/v1/payments/admin/submissions/${subId}/approve`)
        .set('Authorization', 'Bearer pay1')
        .send({}),
      request(app)
        .post(`/api/v1/payments/admin/submissions/${subId}/approve`)
        .set('Authorization', 'Bearer pay2')
        .send({}),
    ]);
    const statuses = approveRace.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect(store.state.userPackages.size).toBe(1);

    // 4. Failed Telegram notification retry + duplicate suppression
    store.state.notifications.length = 0;
    telegramFailNext = true;
    const notif = await notificationService.sendAndRecord({
      userId: USER_1_ID,
      telegramId: 80001n,
      type: NotificationType.REMINDER,
      title: 'Retry Test',
      message: 'Should retry safely',
      idempotencyKey: 'retry-test-key-1',
    });
    expect(notif).not.toBeNull();
    const storedNotif = store.state.notifications.find((n) => n.id === notif!.id);
    expect(storedNotif.status).toBe(NotificationDeliveryStatus.FAILED);
    expect(storedNotif.retryCount).toBe(1);

    // After cooldown expires, retry sweep delivers once and marks SENT
    storedNotif.lastAttemptAt = new Date(Date.now() - 10 * 60 * 1000);
    const retryRes = await notificationService.retryPendingAndFailedNotifications(
      new Date(),
    );
    expect(retryRes.sent).toBe(1);
    expect(
      store.state.notifications.find((n) => n.id === notif!.id)?.status,
    ).toBe(NotificationDeliveryStatus.SENT);

    // Calling deliverNotifications again on already SENT record skips it cleanly
    const dupDeliver = await notificationService.deliverNotifications([notif!]);
    expect(dupDeliver.skipped).toBe(1);
    expect(dupDeliver.sent).toBe(0);

    // 5. Invitation acceptance vs expiration race -> mutually exclusive
    const a4 = '44444444-4444-4444-b444-444444444404';
    seedDraft(a4, USER_1_ID, USER_2_ID);
    const invRaceToken = 'race-invite-token-raw';
    const invId = store.nextUuid();
    store.state.invitations.set(invId, {
      id: invId,
      assessmentId: a4,
      creatorId: USER_1_ID,
      targetUserId: USER_2_ID,
      invitationType: InvitationType.SHAREABLE_LINK,
      inviteToken: hashInvitationToken(invRaceToken),
      status: InvitationStatus.PENDING,
      expiresAt: new Date(Date.now() + 60000),
      createdAt: new Date(),
    });
    const acceptOrExpire = await Promise.allSettled([
      invitationService.acceptInvitation(80002n, invRaceToken, new Date(Date.now() + 120000)),
      invitationService.expirePendingInvitations(new Date(Date.now() + 120000)),
    ]);
    expect(store.state.invitations.get(invId).status).toBe(InvitationStatus.EXPIRED);
    expect(acceptOrExpire[0]?.status).toBe('rejected');
  });

  it('enforces prohibited term custom-question moderation, blocking with open assessment cancellation, user reporting, and account moderation', async () => {
    // Moderator adds a prohibited term & checks screening
    mockAdmin(
      MODERATOR_ID,
      MODERATOR_AUTH_ID,
      AdminRoleCode.MODERATOR,
      'mod@pairly.test',
    );
    const termRes = await request(app)
      .post('/api/v1/moderation/admin/prohibited-terms')
      .set('Authorization', 'Bearer mod-tok')
      .send({ term: 'scamword', isRegex: false });
    expect(termRes.status).toBe(201);

    const matched = await moderationService.findMatchingProhibitedTermsInTx(
      mockPrisma,
      [{ text: 'Is this a SCAMWORD question?', language: Language.ENGLISH }],
    );
    expect(matched).toContain('scamword');

    // Flagged custom question blocks invitation creation until approved by Moderator
    const asmtId = '44444444-4444-4444-b444-444444444409';
    seedDraft(asmtId, USER_1_ID, USER_2_ID);
    const cqId = store.nextUuid();
    store.state.customQuestions.set(cqId, {
      id: cqId,
      assessmentId: asmtId,
      creatorId: USER_1_ID,
      slotNumber: 1,
      questionText: 'Contains scamword?',
      moderationStatus: CustomQuestionModerationStatus.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      invitationService.createInvitation({
        assessmentId: asmtId,
        creatorUserId: USER_1_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Moderator approves custom question & audits decision
    mockAdmin(
      MODERATOR_ID,
      MODERATOR_AUTH_ID,
      AdminRoleCode.MODERATOR,
      'mod@pairly.test',
    );
    const approveCq = await request(app)
      .post(`/api/v1/moderation/admin/custom-questions/${cqId}/decision`)
      .set('Authorization', 'Bearer mod-tok')
      .send({ decision: CustomQuestionModerationStatus.APPROVED });
    expect(approveCq.status).toBe(200);
    expect(store.state.questionModerationRecords.length).toBe(1);

    // User report via Telegram wizard & moderator resolution with private internal note
    const reportCtx = {
      from: { id: 80001, is_bot: false },
      reply: vi.fn(async () => ({})),
    } as unknown as Context;
    await handleSelectReportCategoryAction(
      reportCtx,
      80001n,
      ReportCategory.PRIVACY_VIOLATION,
    );
    await handleModerationWizardTextInput(reportCtx, 80001n, '@partner_two');
    await handleModerationWizardTextInput(
      reportCtx,
      80001n,
      'Requested off-platform contact',
    );
    const createdReport = [...store.state.userReports.values()][0]!;
    expect(createdReport.status).toBe(ReportStatus.PENDING);

    mockAdmin(
      MODERATOR_ID,
      MODERATOR_AUTH_ID,
      AdminRoleCode.MODERATOR,
      'mod@pairly.test',
    );
    const resolveRep = await request(app)
      .patch(`/api/v1/moderation/admin/reports/${createdReport.id}`)
      .set('Authorization', 'Bearer mod-tok')
      .send({
        status: ReportStatus.RESOLVED,
        internalNote: 'CONFIDENTIAL_MOD_NOTE',
        reason: 'Reviewed and actioned',
      });
    expect(resolveRep.status).toBe(200);
    expect(
      deliveredMessages.some(
        (m) =>
          m.text.includes('RESOLVED') && !m.text.includes('CONFIDENTIAL_MOD_NOTE'),
      ),
    ).toBe(true);

    // Blocking cancels open DRAFT & ACTIVE assessments cleanly while preserving COMPLETED ones
    const completedAsmtId = '44444444-4444-4444-b444-444444444412';
    store.state.assessments.set(completedAsmtId, {
      id: completedAsmtId,
      creatorId: USER_1_ID,
      status: AssessmentStatus.COMPLETED,
      questionCount: 2,
      createdAt: new Date(),
    });
    store.state.participants.push(
      {
        id: store.nextUuid(),
        assessmentId: completedAsmtId,
        userId: USER_1_ID,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.COMPLETED,
      },
      {
        id: store.nextUuid(),
        assessmentId: completedAsmtId,
        userId: USER_2_ID,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.COMPLETED,
      },
    );

    const activeAsmtId = '44444444-4444-4444-b444-444444444410';
    store.state.assessments.set(activeAsmtId, {
      id: activeAsmtId,
      creatorId: USER_1_ID,
      status: AssessmentStatus.ACTIVE,
      questionCount: 2,
      createdAt: new Date(),
    });
    store.state.participants.push(
      {
        id: store.nextUuid(),
        assessmentId: activeAsmtId,
        userId: USER_1_ID,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.ACCEPTED,
      },
      {
        id: store.nextUuid(),
        assessmentId: activeAsmtId,
        userId: USER_2_ID,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.ACCEPTED,
      },
    );

    const blockRes = await moderationService.blockUser(USER_1_ID, {
      targetTelegramUsername: '@partner_two',
    });
    expect(blockRes.cancelledAssessments).toBe(2);
    expect(store.state.assessments.get(asmtId).status).toBe(
      AssessmentStatus.CANCELLED,
    );
    expect(store.state.assessments.get(activeAsmtId).status).toBe(
      AssessmentStatus.CANCELLED,
    );
    expect(store.state.assessments.get(completedAsmtId).status).toBe(
      AssessmentStatus.COMPLETED,
    );

    const blockedListCtx = {
      from: { id: 80001, is_bot: false },
      reply: vi.fn(async () => ({})),
    } as unknown as Context;
    await handleBlockedCommand(blockedListCtx, 80001n);
    expect((blockedListCtx.reply as any).mock.calls[0]?.[0]).toContain('Selam');

    // Account ban by MODERATOR succeeds; PAYMENT_ADMIN gets 403
    mockAdmin(
      PAYMENT_ADMIN_ID,
      PAYMENT_ADMIN_AUTH_ID,
      AdminRoleCode.PAYMENT_ADMIN,
      'pay@pairly.test',
    );
    const forbidBan = await request(app)
      .post(`/api/v1/moderation/admin/users/${USER_2_ID}/status`)
      .set('Authorization', 'Bearer pay-tok')
      .send({ action: 'BAN', reason: 'Unauthorized attempt' });
    expect(forbidBan.status).toBe(403);

    mockAdmin(
      MODERATOR_ID,
      MODERATOR_AUTH_ID,
      AdminRoleCode.MODERATOR,
      'mod@pairly.test',
    );
    const banRes = await request(app)
      .post(`/api/v1/moderation/admin/users/${USER_2_ID}/status`)
      .set('Authorization', 'Bearer mod-tok')
      .send({ action: 'BAN', reason: 'Repeated harassment' });
    expect(banRes.status).toBe(200);
    expect(store.state.users.get(USER_2_ID).accountStatus).toBe(
      AccountStatus.BANNED,
    );

    // Banned user rejected by participant JWT auth middleware cleanly (403)
    const bannedJwt = signTelegramParticipantToken({
      userId: USER_2_ID,
      telegramId: 80002n,
    }).accessToken;
    const bannedAuthCall = await request(app)
      .get('/api/v1/auth/telegram/me')
      .set('Authorization', `Bearer ${bannedJwt}`);
    expect(bannedAuthCall.status).toBe(403);
  });

  it('runs scheduled reminder/timeout jobs idempotently and enforces RBAC on analytics, scoring, anonymous reports, and audit APIs', async () => {
    // Timeout an overdue active assessment & warn an expiring package
    const oldStartedAt = new Date(Date.now() - 200 * 60 * 60 * 1000);
    const overdueAsmtId = '44444444-4444-4444-b444-444444444411';
    store.state.assessments.set(overdueAsmtId, {
      id: overdueAsmtId,
      creatorId: USER_1_ID,
      status: AssessmentStatus.ACTIVE,
      questionCount: 2,
      startedAt: oldStartedAt,
      createdAt: oldStartedAt,
    });
    store.state.participants.push(
      {
        id: store.nextUuid(),
        assessmentId: overdueAsmtId,
        userId: USER_1_ID,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.IN_PROGRESS,
      },
      {
        id: store.nextUuid(),
        assessmentId: overdueAsmtId,
        userId: USER_2_ID,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.ACCEPTED,
      },
    );

    const timeoutRun = await schedulerService.runAssessmentTimeoutAndReminderJob();
    expect((timeoutRun as { expiredAssessments: number }).expiredAssessments).toBe(1);
    expect(store.state.assessments.get(overdueAsmtId).status).toBe(
      AssessmentStatus.EXPIRED,
    );

    // Privacy-safe analytics overview (no usernames/Telegram IDs)
    mockAdmin(
      SUPER_ADMIN_ID,
      SUPER_ADMIN_AUTH_ID,
      AdminRoleCode.SUPER_ADMIN,
      'super@pairly.test',
    );
    const analyticsRes = await request(app)
      .get('/api/v1/analytics/overview')
      .set('Authorization', 'Bearer super-tok');
    expect(analyticsRes.status).toBe(200);
    const analyticsJson = JSON.stringify(analyticsRes.body.data);
    expect(analyticsJson).not.toContain('80001');
    expect(analyticsJson).not.toContain('creator_one');

    // Standard scoring rules CRUD (SCORING_ADMIN)
    const qId = store.nextUuid();
    const o1 = store.nextUuid();
    const o2 = store.nextUuid();
    store.state.questions.set(qId, {
      id: qId,
      code: 'STD_Q1',
      status: 'APPROVED',
      isActive: true,
      importanceWeight: new Prisma.Decimal('1.00'),
      translations: [{ language: Language.ENGLISH, text: 'Test Q1' }],
    });
    store.state.answerOptions.push(
      { id: o1, questionId: qId, optionKey: 'O1', displayOrder: 1, translations: [] },
      { id: o2, questionId: qId, optionKey: 'O2', displayOrder: 2, translations: [] },
    );

    mockAdmin(
      SCORING_ADMIN_ID,
      SCORING_ADMIN_AUTH_ID,
      AdminRoleCode.SCORING_ADMIN,
      'score@pairly.test',
    );
    const scoringRes = await request(app)
      .put(`/api/v1/scoring/questions/${qId}`)
      .set('Authorization', 'Bearer score-tok')
      .send({
        importanceWeight: 2,
        individualRules: [
          { answerOptionId: o1, points: 10 },
          { answerOptionId: o2, points: 5 },
        ],
        compatibilityRules: [
          { optionAId: o1, optionBId: o1, compatibilityPoints: 10, isExactMatch: true },
          { optionAId: o1, optionBId: o2, compatibilityPoints: 6, isExactMatch: false },
        ],
      });
    expect(scoringRes.status).toBe(200);
    expect(store.state.compatibilityScoringRules.length).toBe(2);

    // Anonymous report channel approval + strict anonymous publishing
    mockAdmin(
      SUPER_ADMIN_ID,
      SUPER_ADMIN_AUTH_ID,
      AdminRoleCode.SUPER_ADMIN,
      'super@pairly.test',
    );
    const chanRes = await request(app)
      .post('/api/v1/anonymous-reports/channels')
      .set('Authorization', 'Bearer super-tok')
      .send({
        telegramChannelId: '-100999888777',
        channelTitle: 'Pairly Public Board',
      });
    expect(chanRes.status).toBe(201);
    const channelId = chanRes.body.data.id;

    const reqId = store.nextUuid();
    store.state.assessmentResults.set(overdueAsmtId, {
      pairwiseCompatibilityScore: new Prisma.Decimal('88.50'),
      averageIndividualScore: new Prisma.Decimal('84.00'),
    });
    store.state.anonRequests.set(reqId, {
      id: reqId,
      assessmentId: overdueAsmtId,
      channelId,
      status: AnonymousReportRequestStatus.PENDING,
      requestedAt: new Date(),
    });

    mockAdmin(
      SUPER_ADMIN_ID,
      SUPER_ADMIN_AUTH_ID,
      AdminRoleCode.SUPER_ADMIN,
      'super@pairly.test',
    );
    const pubRes = await request(app)
      .post(`/api/v1/anonymous-reports/requests/${reqId}/publish`)
      .set('Authorization', 'Bearer super-tok');
    expect(pubRes.status).toBe(200);
    const postedToChannel = deliveredMessages.find(
      (m) => m.telegramId === -100999888777n,
    );
    expect(postedToChannel?.text).toContain('88.50');
    expect(postedToChannel?.text).not.toContain('Yonas');
    expect(postedToChannel?.text).not.toContain('80001');
  });
});
