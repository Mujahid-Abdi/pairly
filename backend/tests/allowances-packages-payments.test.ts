import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  AccountStatus,
  AdminRoleCode,
  AllowanceTransactionType,
  AllowanceType,
  AssessmentStatus,
  Currency,
  DuplicateFlagStatus,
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
  SystemSettingKey,
  UserPackageStatus,
} from '@prisma/client';
import request from 'supertest';
import type { Context } from 'telegraf';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  TEST_PROOF_DIR,
  mockGetUser,
  mockAdminFindUnique,
  store,
  mockPrisma,
} = vi.hoisted(() => {
  const proofDir = `${process.env.TEMP ?? process.env.TMPDIR ?? '/tmp'}/pairly-test-proofs-${process.pid}`;
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `00000000-0000-4000-a000-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    userBlocks: [] as any[],
    accountChangeRequests: [] as any[],
    systemSettings: new Map<SystemSettingKey, any>(),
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
    invitations: new Map<string, any>(),
    registrationProgresses: new Map<bigint, any>(),
    auditLogs: [] as any[],
  };

  function cloneMap<K, V extends Record<string, any>>(m: Map<K, V>): Map<K, V> {
    return new Map([...m.entries()].map(([k, v]) => [k, { ...v }]));
  }

  function cloneState() {
    return {
      users: cloneMap(state.users),
      systemSettings: cloneMap(state.systemSettings),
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
      registrationProgresses: cloneMap(state.registrationProgresses),
      auditLogs: [...state.auditLogs],
    };
  }

  function restoreState(snap: ReturnType<typeof cloneState>) {
    state.users = snap.users;
    state.systemSettings = snap.systemSettings;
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
    state.registrationProgresses = snap.registrationProgresses;
    state.auditLogs = snap.auditLogs;
  }

  function toDecimal(val: any): Prisma.Decimal {
    if (val instanceof Prisma.Decimal) return val;
    return new Prisma.Decimal(val ?? 0);
  }

  const getUser = vi.fn();
  const adminFindUnique = vi.fn();
  let txQueue: Promise<unknown> = Promise.resolve();

  const db: any = {
    adminUser: { findUnique: adminFindUnique },
    registrationProgress: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.registrationProgresses.get(where.telegramId) ?? null;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const existed = state.registrationProgresses.delete(where.telegramId);
        return { count: existed ? 1 : 0 };
      }),
    },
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
      findMany: vi.fn(async ({ where }: any) => {
        return [...state.users.values()].filter((u) => {
          if (where?.id && u.id !== where.id) return false;
          if (where?.accountStatus && u.accountStatus !== where.accountStatus) {
            return false;
          }
          return true;
        });
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.users.set(created.id, created);
        return created;
      }),
    },
    userBlock: {
      findFirst: vi.fn(async () => null),
    },
    userAccountChangeRequest: {
      findFirst: vi.fn(async () => null),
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
    package: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return state.packages.get(where.id) ?? null;
        if (where.code) {
          for (const p of state.packages.values()) {
            if (p.code === where.code) return p;
          }
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.packages.values()]
          .filter((p) =>
            where?.isActive !== undefined ? p.isActive === where.isActive : true,
          )
          .sort((a, b) => a.displayOrder - b.displayOrder);
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          ...data,
          priceEtb: toDecimal(data.priceEtb),
          createdAt: now,
          updatedAt: now,
        };
        state.packages.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = state.packages.get(where.id);
        if (!existing) throw new Error('Package not found');
        const updated = {
          ...existing,
          ...data,
          ...(data.priceEtb !== undefined
            ? { priceEtb: toDecimal(data.priceEtb) }
            : {}),
          updatedAt: new Date(),
        };
        state.packages.set(where.id, updated);
        return updated;
      }),
    },
    userPackage: {
      findMany: vi.fn(async ({ where, include }: any = {}) => {
        const rows = [...state.userPackages.values()].filter((up) => {
          if (where?.userId && up.userId !== where.userId) return false;
          if (where?.status && up.status !== where.status) return false;
          if (where?.expiresAt?.not === null && up.expiresAt === null) return false;
          if (
            where?.expiresAt?.lte &&
            (!up.expiresAt || up.expiresAt.getTime() > where.expiresAt.lte.getTime())
          ) {
            return false;
          }
          return true;
        });
        return rows.map((up) => ({
          ...up,
          ...(include?.user ? { user: state.users.get(up.userId) } : {}),
          ...(include?.package ? { package: state.packages.get(up.packageId) } : {}),
          ...(include?.purchase
            ? { purchase: state.purchases.get(up.purchaseId) }
            : {}),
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
        const created = {
          id: nextUuid(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.userPackages.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = state.userPackages.get(where.id);
        if (!existing) throw new Error('UserPackage not found');
        const updated = { ...existing, ...data, updatedAt: new Date() };
        state.userPackages.set(where.id, updated);
        return updated;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, up] of state.userPackages.entries()) {
          if (where.id && up.id !== where.id) continue;
          if (where.status && up.status !== where.status) continue;
          state.userPackages.set(id, { ...up, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    allowanceBucket: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const b = state.allowanceBuckets.get(where.id);
        if (!b) return null;
        return {
          ...b,
          ...(include?.userPackage
            ? {
                userPackage: b.userPackageId
                  ? state.userPackages.get(b.userPackageId) ?? null
                  : null,
              }
            : {}),
        };
      }),
      findMany: vi.fn(async ({ where, include }: any) => {
        const rows = [...state.allowanceBuckets.values()].filter((b) => {
          if (where?.userId && b.userId !== where.userId) return false;
          if (where?.allowanceType !== undefined) {
            if (typeof where.allowanceType === 'string') {
              if (b.allowanceType !== where.allowanceType) return false;
            } else if (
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
          if (where?.expiresAt?.not === null && b.expiresAt === null) return false;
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
        });

        return rows.map((b) => {
          const out: any = { ...b };
          if (include?.userPackage) {
            const up = b.userPackageId
              ? state.userPackages.get(b.userPackageId) ?? null
              : null;
            out.userPackage = up
              ? {
                  ...up,
                  ...(include.userPackage.include?.package
                    ? { package: state.packages.get(up.packageId) }
                    : {}),
                }
              : null;
          }
          return out;
        });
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
        if (!b) throw new Error('Bucket not found');
        const updated = { ...b };
        if (data.remainingAmount?.increment !== undefined) {
          updated.remainingAmount += data.remainingAmount.increment;
        } else if (typeof data.remainingAmount === 'number') {
          updated.remainingAmount = data.remainingAmount;
        }
        if (data.isActive !== undefined) updated.isActive = data.isActive;
        updated.updatedAt = new Date();
        state.allowanceBuckets.set(b.id, updated);
        return updated;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, b] of state.allowanceBuckets.entries()) {
          if (where.id && b.id !== where.id) continue;
          if (where.isActive !== undefined && b.isActive !== where.isActive) {
            continue;
          }
          if (
            where.remainingAmount?.gte !== undefined &&
            b.remainingAmount < where.remainingAmount.gte
          ) {
            continue;
          }
          const updated = { ...b, updatedAt: new Date() };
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
      findMany: vi.fn(async ({ where }: any) => {
        return state.allowanceTransactions
          .filter((t) => (!where?.userId ? true : t.userId === where.userId))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      }),
      create: vi.fn(async ({ data }: any) => {
        if (
          data.idempotencyKey &&
          state.allowanceTransactions.some(
            (t) => t.idempotencyKey === data.idempotencyKey,
          )
        ) {
          throw new Error('Duplicate idempotencyKey');
        }
        const created = {
          id: nextUuid(),
          assessmentId: null,
          invitationId: null,
          adminUserId: null,
          reason: null,
          idempotencyKey: null,
          ...data,
          createdAt: new Date(),
        };
        state.allowanceTransactions.push(created);
        return created;
      }),
    },
    paymentMethod: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return state.paymentMethods.get(where.id) ?? null;
        if (where.code) {
          for (const pm of state.paymentMethods.values()) {
            if (pm.code === where.code) return pm;
          }
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.paymentMethods.values()].filter((pm) =>
          where?.isActive !== undefined ? pm.isActive === where.isActive : true,
        );
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          instructions: null,
          isActive: true,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.paymentMethods.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const pm = state.paymentMethods.get(where.id);
        if (!pm) throw new Error('PaymentMethod not found');
        const updated = { ...pm, ...data, updatedAt: new Date() };
        state.paymentMethods.set(pm.id, updated);
        return updated;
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
      findMany: vi.fn(async ({ where, include }: any) => {
        return [...state.purchases.values()]
          .filter((p) => (!where?.userId ? true : p.userId === where.userId))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((p) => ({
            ...p,
            ...(include?.package
              ? { package: state.packages.get(p.packageId) }
              : {}),
            ...(include?.submissions
              ? {
                  submissions: [...state.paymentSubmissions.values()]
                    .filter((s) => s.purchaseId === p.id)
                    .map((s) => ({
                      ...s,
                      paymentMethod: state.paymentMethods.get(s.paymentMethodId),
                    })),
                }
              : {}),
          }));
      }),
      create: vi.fn(async ({ data, include }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          approvedAt: null,
          approvedByAdminId: null,
          ...data,
          amountEtb: toDecimal(data.amountEtb),
          createdAt: now,
          updatedAt: now,
        };
        state.purchases.set(created.id, created);
        return {
          ...created,
          ...(include?.package
            ? { package: state.packages.get(created.packageId) }
            : {}),
        };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = state.purchases.get(where.id);
        if (!p) throw new Error('Purchase not found');
        const updated = { ...p, ...data, updatedAt: new Date() };
        state.purchases.set(p.id, updated);
        return updated;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, p] of state.purchases.entries()) {
          if (where.id && p.id !== where.id) continue;
          if (where.status?.not && p.status === where.status.not) continue;
          state.purchases.set(id, { ...p, ...data, updatedAt: new Date() });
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
          out.purchase = p
            ? {
                ...p,
                ...(include.purchase.include?.package
                  ? { package: state.packages.get(p.packageId) }
                  : {}),
              }
            : null;
        }
        return out;
      }),
      findMany: vi.fn(async ({ where, include }: any) => {
        return [...state.paymentSubmissions.values()]
          .filter((s) => {
            if (
              where?.submittedByUserId &&
              s.submittedByUserId !== where.submittedByUserId
            ) {
              return false;
            }
            if (where?.status && s.status !== where.status) return false;
            if (
              where?.isDuplicateFlagged !== undefined &&
              s.isDuplicateFlagged !== where.isDuplicateFlagged
            ) {
              return false;
            }
            if (
              where?.transactionId?.equals &&
              s.transactionId.trim().toLowerCase() !==
                where.transactionId.equals.trim().toLowerCase()
            ) {
              return false;
            }
            return true;
          })
          .map((s) => {
            const out: any = { ...s };
            if (include?.submittedByUser) {
              out.submittedByUser = state.users.get(s.submittedByUserId);
            }
            if (include?.paymentMethod) {
              out.paymentMethod = state.paymentMethods.get(s.paymentMethodId);
            }
            if (include?.purchase) {
              const p = state.purchases.get(s.purchaseId);
              out.purchase = p
                ? {
                    ...p,
                    ...(include.purchase.include?.package
                      ? { package: state.packages.get(p.packageId) }
                      : {}),
                  }
                : null;
            }
            return out;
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
      update: vi.fn(async ({ where, data }: any) => {
        const s = state.paymentSubmissions.get(where.id);
        if (!s) throw new Error('Submission not found');
        const updated = { ...s, ...data, updatedAt: new Date() };
        state.paymentSubmissions.set(s.id, updated);
        return updated;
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
          state.paymentSubmissions.set(id, {
            ...s,
            ...data,
            updatedAt: new Date(),
          });
          count += 1;
        }
        return { count };
      }),
    },
    duplicatePaymentFlag: {
      count: vi.fn(async ({ where }: any) => {
        return [...state.duplicatePaymentFlags.values()].filter((f) => {
          if (where.status) {
            if (typeof where.status === 'string' && f.status !== where.status) {
              return false;
            }
            if (where.status.in && !where.status.in.includes(f.status)) {
              return false;
            }
          }
          if (
            where.flaggedSubmissionId &&
            f.flaggedSubmissionId !== where.flaggedSubmissionId
          ) {
            return false;
          }
          if (where.OR) {
            const matched = where.OR.some((c: any) => {
              if (c.flaggedSubmissionId) {
                return f.flaggedSubmissionId === c.flaggedSubmissionId;
              }
              if (c.normalizedTransactionId && c.purchaseId) {
                return (
                  f.normalizedTransactionId === c.normalizedTransactionId &&
                  f.purchaseId === c.purchaseId
                );
              }
              return false;
            });
            if (!matched) return false;
          }
          return true;
        }).length;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const f = state.duplicatePaymentFlags.get(where.id);
        if (!f) return null;
        return {
          ...f,
          ...(include?.paymentMethod
            ? { paymentMethod: state.paymentMethods.get(f.paymentMethodId) }
            : {}),
        };
      }),
      findMany: vi.fn(async ({ where, include }: any = {}) => {
        return [...state.duplicatePaymentFlags.values()]
          .filter((f) => {
            if (
              where?.flaggedByUserId &&
              f.flaggedByUserId !== where.flaggedByUserId
            ) {
              return false;
            }
            if (where?.status && f.status !== where.status) return false;
            return true;
          })
          .map((f) => ({
            ...f,
            ...(include?.paymentMethod
              ? { paymentMethod: state.paymentMethods.get(f.paymentMethodId) }
              : {}),
          }));
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          flaggedSubmissionId: null,
          investigationNote: null,
          resolution: null,
          resolvedByAdminId: null,
          resolvedAt: null,
          ...data,
          amountPaidEtb: toDecimal(data.amountPaidEtb),
          createdAt: now,
          updatedAt: now,
        };
        state.duplicatePaymentFlags.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data, include }: any) => {
        const f = state.duplicatePaymentFlags.get(where.id);
        if (!f) throw new Error('Flag not found');
        const updated = { ...f, ...data, updatedAt: new Date() };
        state.duplicatePaymentFlags.set(f.id, updated);
        return {
          ...updated,
          ...(include?.paymentMethod
            ? { paymentMethod: state.paymentMethods.get(updated.paymentMethodId) }
            : {}),
        };
      }),
    },
    notification: {
      findUnique: vi.fn(async ({ where }: any) => {
        return (
          state.notifications.find((n) => n.idempotencyKey === where.idempotencyKey) ??
          null
        );
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return state.notifications
          .filter((n) => (!where?.userId ? true : n.userId === where.userId))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: nextUuid(),
          sentAt: null,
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
          state.notifications[idx] = { ...state.notifications[idx], ...data };
          return state.notifications[idx];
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
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, a] of state.assessments.entries()) {
          if (where.id && a.id !== where.id) continue;
          if (where.status && a.status !== where.status) continue;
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
            (!where.role || p.role === where.role) &&
            (!where.status || p.status === where.status)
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
          if (where.expiresAt?.gt && inv.expiresAt.getTime() <= where.expiresAt.gt.getTime()) {
            continue;
          }
          state.invitations.set(id, { ...inv, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    adminAuditLog: {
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
    PAYMENT_PROOF_STORAGE_DIR: TEST_PROOF_DIR,
  },
}));

vi.mock('../src/database/prisma', () => ({
  prisma: mockPrisma,
  disconnectDatabase: vi.fn(),
}));

import { app } from '../src/app';
import {
  clearBillingDraft,
  handleBillingMediaInput,
  handleBillingWizardTextInput,
  handleBuyPackageAction,
  handleHistoryCommand,
  handleMyPlanCommand,
  handlePlansCommand,
  handleSelectPaymentMethodAction,
  handleStartPaymentAction,
} from '../src/bot/billingHandlers';
import { setNotificationSenderForTesting } from '../src/bot/notifications';
import { registrationService } from '../src/bot/registration.service';
import { allowanceService } from '../src/modules/allowances/allowance.service';
import { signTelegramParticipantToken } from '../src/modules/auth/telegramAuth.token';
import { invitationService } from '../src/modules/invitations/invitation.service';

const SUPER_ADMIN_ID = '55555555-5555-4555-9555-555555555501';
const SUPER_ADMIN_AUTH_ID = '66666666-6666-4666-9666-666666666601';
const PAYMENT_ADMIN_ID = '55555555-5555-4555-9555-555555555502';
const PAYMENT_ADMIN_AUTH_ID = '66666666-6666-4666-9666-666666666602';

const USER_A_ID = '11111111-1111-4111-9111-111111111101';
const USER_B_ID = '22222222-2222-4222-9222-222222222202';
const PARTNER_ID = '33333333-3333-4333-9333-333333333303';

const PNG_1X1_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]).toString('base64');

const sentNotifications: Array<{ telegramId: bigint; text: string }> = [];

function authSuperAdmin() {
  mockGetUser.mockResolvedValueOnce({
    data: { user: { id: SUPER_ADMIN_AUTH_ID } },
    error: null,
  });
  mockAdminFindUnique.mockResolvedValueOnce({
    id: SUPER_ADMIN_ID,
    supabaseAuthId: SUPER_ADMIN_AUTH_ID,
    email: 'super@pairly.test',
    displayName: 'Super Admin',
    role: {
      code: AdminRoleCode.SUPER_ADMIN,
      rolePermissions: [],
    },
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

function authPaymentAdmin() {
  mockGetUser.mockResolvedValueOnce({
    data: { user: { id: PAYMENT_ADMIN_AUTH_ID } },
    error: null,
  });
  mockAdminFindUnique.mockResolvedValueOnce({
    id: PAYMENT_ADMIN_ID,
    supabaseAuthId: PAYMENT_ADMIN_AUTH_ID,
    email: 'payadmin@pairly.test',
    displayName: 'Payment Admin',
    role: {
      code: AdminRoleCode.PAYMENT_ADMIN,
      rolePermissions: [],
    },
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

function makeParticipantToken(user: {
  id: string;
  telegramId: bigint;
}) {
  return signTelegramParticipantToken({
    userId: user.id,
    telegramId: user.telegramId,
  }).accessToken;
}

function seedAssessmentDraft(assessmentId: string, creatorId: string, invitedId: string) {
  store.state.assessments.set(assessmentId, {
    id: assessmentId,
    creatorId,
    status: AssessmentStatus.DRAFT,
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
      userId: invitedId,
      role: ParticipantRole.INVITED,
      status: ParticipantStatus.PENDING,
    },
  );
}

function createBotCtx(telegramId: bigint, extraMsg?: Record<string, unknown>) {
  const replies: Array<{ text: string; extra?: unknown }> = [];
  const ctx = {
    from: {
      id: Number(telegramId),
      is_bot: false,
      first_name: 'Tester',
    },
    message: extraMsg,
    reply: vi.fn(async (text: string, extra?: unknown) => {
      replies.push({ text, extra });
      return {};
    }),
  } as unknown as Context;
  return { ctx, replies };
}

describe('Allowances, Packages & Manual ETB Payment System', () => {
  afterAll(async () => {
    await fs.rm(TEST_PROOF_DIR, { recursive: true, force: true }).catch(() => undefined);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    sentNotifications.length = 0;
    setNotificationSenderForTesting(async (telegramId, text) => {
      sentNotifications.push({ telegramId, text });
    });

    clearBillingDraft(70001n);
    store.state.users.clear();
    store.state.systemSettings.clear();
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
    store.state.registrationProgresses.clear();
    store.state.auditLogs = [];

    store.state.systemSettings.set(SystemSettingKey.INVITATION_EXPIRY, {
      id: store.nextUuid(),
      key: SystemSettingKey.INVITATION_EXPIRY,
      value: { expiryHours: 48 },
    });
    store.state.systemSettings.set(SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH, {
      id: store.nextUuid(),
      key: SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH,
      value: { maxLength: 200 },
    });

    const anchorDate = new Date('2026-01-31T10:00:00.000Z');
    store.state.users.set(USER_A_ID, {
      id: USER_A_ID,
      telegramId: 70001n,
      telegramUsername: 'user_a',
      displayName: 'Dawit',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-05-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: anchorDate,
      updatedAt: anchorDate,
    });
    store.state.users.set(USER_B_ID, {
      id: USER_B_ID,
      telegramId: 70002n,
      telegramUsername: 'user_b',
      displayName: 'Abebe',
      preferredLanguage: Language.AMHARIC,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1995-02-10T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: anchorDate,
      updatedAt: anchorDate,
    });
    store.state.users.set(PARTNER_ID, {
      id: PARTNER_ID,
      telegramId: 70003n,
      telegramUsername: 'partner_f',
      displayName: 'Sara',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1997-04-12T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: anchorDate,
      updatedAt: anchorDate,
    });
  });

  it('grants separate welcome & monthly allowances on registration and prevents non-SUPER_ADMIN config changes', async () => {
    authPaymentAdmin();
    const deniedRes = await request(app)
      .put('/api/v1/allowances/config')
      .set('Authorization', 'Bearer pay-token')
      .send({
        welcomeAllowanceCount: 2,
        monthlyFreeAllowanceCount: 1,
        lowBalanceThreshold: 1,
      });
    expect(deniedRes.status).toBe(403);

    authSuperAdmin();
    const configRes = await request(app)
      .put('/api/v1/allowances/config')
      .set('Authorization', 'Bearer super-token')
      .send({
        welcomeAllowanceCount: 2,
        monthlyFreeAllowanceCount: 1,
        lowBalanceThreshold: 1,
      });
    expect(configRes.status).toBe(200);
    expect(configRes.body.data).toEqual({
      welcomeAllowanceCount: 2,
      monthlyFreeAllowanceCount: 1,
      lowBalanceThreshold: 1,
    });
    expect(store.state.auditLogs.some((l) => l.action === 'SYSTEM_SETTING_UPDATED')).toBe(
      true,
    );

    const newTgId = 71001n;
    store.state.registrationProgresses.set(newTgId, {
      telegramId: newTgId,
      telegramUsername: 'newly_registered',
      preferredLanguage: Language.AFAN_OROMO,
      displayName: 'Bonsa',
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      currentStep: 'DATE_OF_BIRTH',
    });

    const regResult = await registrationService.completeRegistrationWithDob(
      newTgId,
      '1996-06-15',
      'newly_registered',
    );
    expect(regResult.ok).toBe(true);
    if (!regResult.ok) return;

    const summary = await allowanceService.getUserBalanceSummary(
      regResult.user.id,
      regResult.user.createdAt,
    );
    expect(summary.welcomeRemaining).toBe(2);
    expect(summary.monthlyRemaining).toBe(1);
    expect(summary.paidPackagesRemaining).toBe(0);
    expect(summary.totalRemaining).toBe(3);

    // Re-running registration grant helper stays strictly idempotent
    await mockPrisma.$transaction((tx: any) =>
      allowanceService.grantInitialRegistrationAllowancesInTx(tx, {
        id: regResult.user.id,
        telegramId: regResult.user.telegramId,
        displayName: regResult.user.displayName,
        preferredLanguage: regResult.user.preferredLanguage,
        createdAt: regResult.user.createdAt,
      }),
    );
    const summaryAfter = await allowanceService.getUserBalanceSummary(
      regResult.user.id,
      regResult.user.createdAt,
    );
    expect(summaryAfter.totalRemaining).toBe(3);
  });

  it('renews monthly allowance idempotently on calendar anniversary with zero rollover and expires unused prior balance', async () => {
    const userA = store.state.users.get(USER_A_ID);
    await mockPrisma.$transaction((tx: any) =>
      allowanceService.grantInitialRegistrationAllowancesInTx(
        tx,
        userA,
        new Date('2026-01-31T10:00:00.000Z'),
      ),
    );

    // At 2026-02-28T10:00:00Z (1 month anniversary for Jan 31 user), old monthly expires (no rollover)
    const feb28 = new Date('2026-02-28T10:00:00.000Z');
    const summaryFeb = await allowanceService.getUserBalanceSummary(USER_A_ID, feb28);
    expect(summaryFeb.welcomeRemaining).toBe(1);
    expect(summaryFeb.monthlyRemaining).toBe(1);
    expect(summaryFeb.totalRemaining).toBe(2);

    const expiryTxs = store.state.allowanceTransactions.filter(
      (t) => t.transactionType === AllowanceTransactionType.EXPIRY,
    );
    const renewalTxs = store.state.allowanceTransactions.filter(
      (t) => t.transactionType === AllowanceTransactionType.MONTHLY_RENEWAL,
    );
    expect(expiryTxs.length).toBe(1);
    expect(expiryTxs[0]?.delta).toBe(-1);
    expect(renewalTxs.length).toBe(1);
    expect(
      store.state.notifications.some(
        (n) =>
          n.type === NotificationType.MONTHLY_ALLOWANCE_RENEWAL &&
          n.status === NotificationDeliveryStatus.SENT,
      ),
    ).toBe(true);

    // Calling sync/renewal again within the same period (2026-03-05) must NOT double grant period 1
    await allowanceService.renewDueMonthlyAllowances(
      {
        id: SUPER_ADMIN_ID,
        supabaseAuthId: SUPER_ADMIN_AUTH_ID,
        email: 'super@pairly.test',
        displayName: 'Super Admin',
        role: AdminRoleCode.SUPER_ADMIN,
        permissions: [],
        isActive: true,
      },
      USER_A_ID,
      new Date('2026-03-05T10:00:00.000Z'),
    );

    const summaryMid = await allowanceService.getUserBalanceSummary(
      USER_A_ID,
      new Date('2026-03-05T10:00:00.000Z'),
    );
    expect(summaryMid.monthlyRemaining).toBe(1);
    expect(
      store.state.allowanceTransactions.filter(
        (t) => t.transactionType === AllowanceTransactionType.MONTHLY_RENEWAL,
      ).length,
    ).toBe(1);

    // Calling HTTP renew endpoint twice at current wall-clock time is likewise idempotent per period
    authSuperAdmin();
    await request(app)
      .post('/api/v1/allowances/admin/renew-monthly')
      .set('Authorization', 'Bearer super-token')
      .send({ userId: USER_A_ID });
    const countAfterFirstHttp = store.state.allowanceTransactions.filter(
      (t) => t.transactionType === AllowanceTransactionType.MONTHLY_RENEWAL,
    ).length;

    authSuperAdmin();
    await request(app)
      .post('/api/v1/allowances/admin/renew-monthly')
      .set('Authorization', 'Bearer super-token')
      .send({ userId: USER_A_ID });
    expect(
      store.state.allowanceTransactions.filter(
        (t) => t.transactionType === AllowanceTransactionType.MONTHLY_RENEWAL,
      ).length,
    ).toBe(countAfterFirstHttp);
  });

  it('consumes allowances in strict priority order (welcome -> monthly -> earliest-expiry paid -> other paid), refunds only pre-acceptance, and never charges invitee', async () => {
    const now = new Date();
    store.state.systemSettings.set(SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG, {
      id: store.nextUuid(),
      key: SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG,
      value: {
        welcomeAllowanceCount: 1,
        monthlyFreeAllowanceCount: 1,
        lowBalanceThreshold: 1,
      },
    });
    const userA = {
      ...store.state.users.get(USER_A_ID),
      createdAt: now,
    };
    store.state.users.set(USER_A_ID, userA);

    await mockPrisma.$transaction((tx: any) =>
      allowanceService.grantInitialRegistrationAllowancesInTx(tx, userA, now),
    );

    const pkgLaterId = store.nextUuid();
    const pkgSoonId = store.nextUuid();
    store.state.packages.set(pkgLaterId, {
      id: pkgLaterId,
      code: 'PACK_LATER',
      name: 'Later Pack',
      assessmentCredits: 1,
      priceEtb: new Prisma.Decimal('200.00'),
      validityDays: 60,
      isActive: true,
      displayOrder: 2,
    });
    store.state.packages.set(pkgSoonId, {
      id: pkgSoonId,
      code: 'PACK_SOON',
      name: 'Soon Pack',
      assessmentCredits: 1,
      priceEtb: new Prisma.Decimal('150.00'),
      validityDays: 10,
      isActive: true,
      displayOrder: 1,
    });

    // Manually grant PACK_LATER first (expires in 60d), then PACK_SOON (expires in 10d)
    authSuperAdmin();
    await request(app)
      .post('/api/v1/packages/admin/assign')
      .set('Authorization', 'Bearer super-token')
      .send({ userId: USER_A_ID, packageId: pkgLaterId, reason: 'Order test A' });

    authSuperAdmin();
    await request(app)
      .post('/api/v1/packages/admin/assign')
      .set('Authorization', 'Bearer super-token')
      .send({ userId: USER_A_ID, packageId: pkgSoonId, reason: 'Order test B' });

    const initialBal = await allowanceService.getUserBalanceSummary(USER_A_ID);
    expect(initialBal.totalRemaining).toBe(4);

    // Invitations 1..4 should consume: 1) WELCOME, 2) MONTHLY_FREE, 3) PACK_SOON, 4) PACK_LATER
    const invIds: string[] = [];
    const assIds: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const aId = `44444444-4444-4444-9444-44444444440${i}`;
      assIds.push(aId);
      seedAssessmentDraft(aId, USER_A_ID, PARTNER_ID);
      const created = await invitationService.createInvitation({
        assessmentId: aId,
        creatorUserId: USER_A_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
        personalMessage: `Hi ${i}`,
      });
      invIds.push(created.invitation.id);
    }

    const deductions = store.state.allowanceTransactions.filter(
      (t) => t.transactionType === AllowanceTransactionType.DEDUCTION,
    );
    expect(deductions.length).toBe(4);
    expect(
      store.state.allowanceBuckets.get(deductions[0]!.bucketId)!.allowanceType,
    ).toBe(AllowanceType.WELCOME);
    expect(
      store.state.allowanceBuckets.get(deductions[1]!.bucketId)!.allowanceType,
    ).toBe(AllowanceType.MONTHLY_FREE);
    const paidSoonBucket = store.state.allowanceBuckets.get(deductions[2]!.bucketId)!;
    const paidLaterBucket = store.state.allowanceBuckets.get(deductions[3]!.bucketId)!;
    expect(paidSoonBucket.allowanceType).toBe(AllowanceType.PAID_PACKAGE);
    expect(paidLaterBucket.allowanceType).toBe(AllowanceType.PAID_PACKAGE);
    expect(paidSoonBucket.expiresAt.getTime()).toBeLessThan(
      paidLaterBucket.expiresAt.getTime(),
    );

    // 5th invitation fails cleanly with 402 insufficient allowance
    const fifthAssId = '44444444-4444-4444-9444-444444444405';
    seedAssessmentDraft(fifthAssId, USER_A_ID, PARTNER_ID);
    await expect(
      invitationService.createInvitation({
        assessmentId: fifthAssId,
        creatorUserId: USER_A_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
      }),
    ).rejects.toMatchObject({ statusCode: 402 });

    // Pre-acceptance revocation refunds exactly 1 credit cleanly
    await invitationService.revokeInvitation(70001n, invIds[3]!);
    const afterRefundBal = await allowanceService.getUserBalanceSummary(USER_A_ID);
    expect(afterRefundBal.totalRemaining).toBe(1);
    expect(
      store.state.allowanceTransactions.filter(
        (t) => t.transactionType === AllowanceTransactionType.REFUND,
      ).length,
    ).toBe(1);

    // Invitee accepting invitation #1 is never charged and creator never refunded after acceptance
    const inv1 = store.state.invitations.get(invIds[0]!)!;
    await store.state.users.get(PARTNER_ID);
    // Give partner zero buckets before accepting — acceptance must still succeed!
    const rawToken = 'raw-test-token';
    inv1.inviteToken = (
      await import('../src/modules/invitations/invitation.token')
    ).hashInvitationToken(rawToken);
    store.state.invitations.set(inv1.id, inv1);
    const accepted = await invitationService.acceptInvitation(70003n, rawToken);
    expect(accepted.invitationStatus).toBe(InvitationStatus.ACCEPTED);
    const partnerBal = await allowanceService.getUserBalanceSummary(PARTNER_ID);
    expect(
      store.state.allowanceTransactions.some(
        (t) =>
          t.userId === PARTNER_ID &&
          t.transactionType === AllowanceTransactionType.DEDUCTION,
      ),
    ).toBe(false);
    expect(partnerBal.totalRemaining).toBeGreaterThanOrEqual(0);
  });

  it('enforces full manual payment workflow, private proof access, rejection+resubmission, duplicate flagging, non-retroactive package edits, and PAYMENT_ADMIN RBAC', async () => {
    const userAToken = makeParticipantToken(store.state.users.get(USER_A_ID));
    const userBToken = makeParticipantToken(store.state.users.get(USER_B_ID));

    // PAYMENT_ADMIN cannot create packages or payment methods
    authPaymentAdmin();
    const forbidPkg = await request(app)
      .post('/api/v1/packages/admin')
      .set('Authorization', 'Bearer pay-token')
      .send({
        code: 'STARTER_3',
        name: 'Starter 3',
        assessmentCredits: 3,
        priceEtb: 250,
        validityDays: 30,
      });
    expect(forbidPkg.status).toBe(403);

    authPaymentAdmin();
    const forbidMethod = await request(app)
      .post('/api/v1/payment-methods/admin')
      .set('Authorization', 'Bearer pay-token')
      .send({
        code: 'TELEBIRR_MAIN',
        name: 'Telebirr',
        methodType: PaymentMethodType.MOBILE_MONEY,
        accountName: 'Pairly PLC',
        accountNumber: '+251911000111',
      });
    expect(forbidMethod.status).toBe(403);

    // SUPER_ADMIN creates package and 2 payment methods
    authSuperAdmin();
    const pkgRes = await request(app)
      .post('/api/v1/packages/admin')
      .set('Authorization', 'Bearer super-token')
      .send({
        code: 'STARTER_3',
        name: 'Starter 3',
        assessmentCredits: 3,
        priceEtb: 250,
        validityDays: 30,
      });
    expect(pkgRes.status).toBe(201);
    const packageId = pkgRes.body.data.id;

    authSuperAdmin();
    const telebirrRes = await request(app)
      .post('/api/v1/payment-methods/admin')
      .set('Authorization', 'Bearer super-token')
      .send({
        code: 'TELEBIRR_MAIN',
        name: 'Telebirr',
        methodType: PaymentMethodType.MOBILE_MONEY,
        accountName: 'Pairly PLC',
        accountNumber: '+251911000111',
      });
    expect(telebirrRes.status).toBe(201);
    const telebirrId = telebirrRes.body.data.id;

    authSuperAdmin();
    const cbeRes = await request(app)
      .post('/api/v1/payment-methods/admin')
      .set('Authorization', 'Bearer super-token')
      .send({
        code: 'CBE_MAIN',
        name: 'Commercial Bank of Ethiopia',
        methodType: PaymentMethodType.BANK_TRANSFER,
        accountName: 'Pairly PLC',
        accountNumber: '1000123456789',
      });
    expect(cbeRes.status).toBe(201);
    const cbeId = cbeRes.body.data.id;

    // Participant A lists active packages & creates a purchase (server calculates ETB amount)
    const listPkgRes = await request(app)
      .get('/api/v1/packages')
      .set('Authorization', `Bearer ${userAToken}`);
    expect(listPkgRes.status).toBe(200);
    expect(listPkgRes.body.data.currency).toBe('ETB');

    const purchaseRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ packageId });
    expect(purchaseRes.status).toBe(201);
    expect(purchaseRes.body.data.amountEtb).toBe('250.00');
    expect(purchaseRes.body.data.currency).toBe(Currency.ETB);
    expect(purchaseRes.body.data.purchaseReference).toMatch(/^PAIR-/);
    const purchaseAId = purchaseRes.body.data.id;

    // User B cannot submit proof for User A's purchase (IDOR blocked)
    const idorRes = await request(app)
      .post('/api/v1/payments/submissions')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        purchaseId: purchaseAId,
        paymentMethodId: telebirrId,
        transactionId: 'TX-IDOR-1',
        amountPaidEtb: 250,
        receiptMimeType: 'image/png',
        receiptFileContentBase64: PNG_1X1_BASE64,
      });
    expect(idorRes.status).toBe(403);

    // User A submits underpaid amount first (200 ETB); no raw file path exposed in participant DTO
    const underpaidRes = await request(app)
      .post('/api/v1/payments/submissions')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        purchaseId: purchaseAId,
        paymentMethodId: telebirrId,
        transactionId: 'TX-SHORT-1',
        amountPaidEtb: 200,
        receiptMimeType: 'image/png',
        receiptFileContentBase64: PNG_1X1_BASE64,
      });
    expect(underpaidRes.status).toBe(201);
    expect(underpaidRes.body.data.hasReceiptProof).toBe(true);
    expect(underpaidRes.body.data.receiptFileUrl).toBeUndefined();
    const firstSubId = underpaidRes.body.data.id;

    // Participants (rejected by admin auth) and non-payment admins cannot view admin proof endpoint
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'Invalid Supabase token' },
    });
    const participantProofRes = await request(app)
      .get(`/api/v1/payments/admin/submissions/${firstSubId}/proof`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(participantProofRes.status).toBe(401);

    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: '77777777-7777-4777-9777-777777777703' } },
      error: null,
    });
    mockAdminFindUnique.mockResolvedValueOnce({
      id: '55555555-5555-4555-9555-555555555503',
      supabaseAuthId: '77777777-7777-4777-9777-777777777703',
      email: 'qadmin@pairly.test',
      displayName: 'Question Admin',
      role: { code: AdminRoleCode.QUESTION_ADMIN, rolePermissions: [] },
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const nonPaymentAdminProofRes = await request(app)
      .get(`/api/v1/payments/admin/submissions/${firstSubId}/proof`)
      .set('Authorization', 'Bearer qadmin-token');
    expect(nonPaymentAdminProofRes.status).toBe(403);

    // PAYMENT_ADMIN retrieves proof binary securely
    authPaymentAdmin();
    const adminProofRes = await request(app)
      .get(`/api/v1/payments/admin/submissions/${firstSubId}/proof`)
      .set('Authorization', `Bearer pay-token`);
    expect(adminProofRes.status).toBe(200);
    expect(adminProofRes.headers['content-type']).toContain('image/png');

    // PAYMENT_ADMIN cannot approve underpaid submission
    authPaymentAdmin();
    const failApproveRes = await request(app)
      .post(`/api/v1/payments/admin/submissions/${firstSubId}/approve`)
      .set('Authorization', `Bearer pay-token`)
      .send({});
    expect(failApproveRes.status).toBe(409);

    // PAYMENT_ADMIN adds internal verification note (hidden from participant) and rejects with reason
    authPaymentAdmin();
    const noteRes = await request(app)
      .patch(`/api/v1/payments/admin/submissions/${firstSubId}/note`)
      .set('Authorization', `Bearer pay-token`)
      .send({ internalVerificationNote: 'Internal check: paid 200 instead of 250' });
    expect(noteRes.status).toBe(200);

    authPaymentAdmin();
    const rejectRes = await request(app)
      .post(`/api/v1/payments/admin/submissions/${firstSubId}/reject`)
      .set('Authorization', `Bearer pay-token`)
      .send({ rejectionReason: 'Amount paid is 50 ETB short of package price' });
    expect(rejectRes.status).toBe(200);
    expect(
      sentNotifications.some((n) =>
        n.text.includes('Amount paid is 50 ETB short of package price'),
      ),
    ).toBe(true);
    expect(
      sentNotifications.some((n) => n.text.includes('Internal check:')),
    ).toBe(false);

    // Participant can resubmit corrected proof with full 250 ETB while rejected history remains intact
    const resubmitRes = await request(app)
      .post('/api/v1/payments/submissions')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        purchaseId: purchaseAId,
        paymentMethodId: telebirrId,
        transactionId: 'TX-VALID-250',
        amountPaidEtb: 250,
        receiptMimeType: 'image/png',
        receiptFileContentBase64: PNG_1X1_BASE64,
      });
    expect(resubmitRes.status).toBe(201);
    const secondSubId = resubmitRes.body.data.id;

    // Duplicate check across ANOTHER payment method with whitespace/case variations flags submission & blocks approval
    const purchaseBRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ packageId });
    const purchaseBId = purchaseBRes.body.data.id;

    const dupCrossMethodRes = await request(app)
      .post('/api/v1/payments/submissions')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        purchaseId: purchaseBId,
        paymentMethodId: cbeId,
        transactionId: ' tx-valid-250 ',
        amountPaidEtb: 250,
        receiptTelegramFileId: 'tg-file-proof-999',
      });
    expect(dupCrossMethodRes.status).toBe(201);
    const flaggedSubId = dupCrossMethodRes.body.data.id;

    authPaymentAdmin();
    const blockedApproveRes = await request(app)
      .post(`/api/v1/payments/admin/submissions/${flaggedSubId}/approve`)
      .set('Authorization', `Bearer pay-token`)
      .send({});
    expect(blockedApproveRes.status).toBe(409);

    authPaymentAdmin();
    const flagsRes = await request(app)
      .get('/api/v1/payments/admin/duplicates')
      .set('Authorization', `Bearer pay-token`);
    expect(flagsRes.status).toBe(200);
    expect(flagsRes.body.data.duplicateFlags.length).toBe(1);
    const flagId = flagsRes.body.data.duplicateFlags[0].id;

    authPaymentAdmin();
    const resolveFlagRes = await request(app)
      .patch(`/api/v1/payments/admin/duplicates/${flagId}`)
      .set('Authorization', `Bearer pay-token`)
      .send({
        status: DuplicateFlagStatus.RESOLVED,
        resolution: 'Confirmed reused transaction ID across accounts',
      });
    expect(resolveFlagRes.status).toBe(200);
    expect(store.state.paymentSubmissions.get(flaggedSubId)?.status).toBe(
      PaymentSubmissionStatus.REJECTED,
    );

    // PAYMENT_ADMIN approves User A's clean submission -> activates package from approval timestamp
    authPaymentAdmin();
    const approveRes = await request(app)
      .post(`/api/v1/payments/admin/submissions/${secondSubId}/approve`)
      .set('Authorization', `Bearer pay-token`)
      .send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.creditsGranted).toBe(3);

    // Double approval is strictly rejected (409), never double credits
    authPaymentAdmin();
    const doubleApproveRes = await request(app)
      .post(`/api/v1/payments/admin/submissions/${secondSubId}/approve`)
      .set('Authorization', `Bearer pay-token`)
      .send({});
    expect(doubleApproveRes.status).toBe(409);

    // Resubmitting an already-APPROVED transaction ID on same method creates an OPEN DuplicatePaymentFlag & returns 409
    const reuseApprovedRes = await request(app)
      .post('/api/v1/payments/submissions')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        purchaseId: purchaseBId,
        paymentMethodId: telebirrId,
        transactionId: 'TX-VALID-250',
        amountPaidEtb: 250,
        receiptTelegramFileId: 'tg-file-proof-888',
      });
    expect(reuseApprovedRes.status).toBe(409);
    expect(reuseApprovedRes.body.details?.code).toBe(
      'DUPLICATE_APPROVED_TRANSACTION',
    );

    // Updating package pricing/credits does NOT mutate already-activated UserPackage or bucket
    authSuperAdmin();
    await request(app)
      .patch(`/api/v1/packages/admin/${packageId}`)
      .set('Authorization', 'Bearer super-token')
      .send({ priceEtb: 500, assessmentCredits: 8 });

    const balRes = await request(app)
      .get('/api/v1/allowances/me')
      .set('Authorization', `Bearer ${userAToken}`);
    expect(balRes.status).toBe(200);
    expect(balRes.body.data.paidPackagesRemaining).toBe(3);

    // Manual allowance adjustment (positive & non-negative guard)
    authSuperAdmin();
    const negGuardRes = await request(app)
      .post('/api/v1/allowances/admin/adjust')
      .set('Authorization', 'Bearer super-token')
      .send({ userId: USER_A_ID, delta: -50, reason: 'Excessive deduction test' });
    expect(negGuardRes.status).toBe(409);

    authSuperAdmin();
    const posAdjRes = await request(app)
      .post('/api/v1/allowances/admin/adjust')
      .set('Authorization', 'Bearer super-token')
      .send({ userId: USER_A_ID, delta: 2, reason: 'Support goodwill credit' });
    expect(posAdjRes.status).toBe(200);
    expect(posAdjRes.body.data.balanceSummary.adminAdjustmentRemaining).toBe(2);

    // Swagger spec documents new allowance, package, purchase, and payment endpoints
    const swaggerRes = await request(app).get('/api/docs.json');
    expect(swaggerRes.status).toBe(200);
    expect(swaggerRes.body.paths['/api/v1/allowances/me']).toBeDefined();
    expect(swaggerRes.body.paths['/api/v1/packages']).toBeDefined();
    expect(swaggerRes.body.paths['/api/v1/purchases']).toBeDefined();
    expect(swaggerRes.body.paths['/api/v1/payments/submissions']).toBeDefined();
  });

  it('supports Telegram /myplan, /plans, /buy, /payment (including receipt media), and /history flows', async () => {
    const pkgId = store.nextUuid();
    store.state.packages.set(pkgId, {
      id: pkgId,
      code: 'PLUS_5',
      name: 'Plus 5',
      assessmentCredits: 5,
      priceEtb: new Prisma.Decimal('350.00'),
      validityDays: 45,
      isActive: true,
      displayOrder: 1,
    });
    const methodId = store.nextUuid();
    store.state.paymentMethods.set(methodId, {
      id: methodId,
      code: 'TELEBIRR_BOT',
      name: 'Telebirr',
      methodType: PaymentMethodType.TELEBIRR,
      accountName: 'Pairly',
      accountNumber: '+251911223344',
      instructions: 'Include purchase reference',
      isActive: true,
    });

    const planCtx = createBotCtx(70001n);
    await handleMyPlanCommand(planCtx.ctx, 70001n);
    expect(planCtx.replies[0]?.text).toContain('Welcome allowance:');

    const plansCtx = createBotCtx(70001n);
    await handlePlansCommand(plansCtx.ctx, 70001n);
    expect(plansCtx.replies[0]?.text).toContain('Plus 5');
    expect(plansCtx.replies[0]?.text).toContain('350.00 ETB');

    const buyCtx = createBotCtx(70001n);
    await handleBuyPackageAction(buyCtx.ctx, 70001n, pkgId);
    expect(buyCtx.replies[0]?.text).toContain('PAIR-');
    expect(buyCtx.replies[0]?.text).toContain('non-refundable');

    const purchase = [...store.state.purchases.values()][0]!;
    await handleStartPaymentAction(createBotCtx(70001n).ctx, 70001n, purchase.id);
    await handleSelectPaymentMethodAction(
      createBotCtx(70001n).ctx,
      70001n,
      methodId,
    );

    const txStep = createBotCtx(70001n);
    expect(await handleBillingWizardTextInput(txStep.ctx, 70001n, 'BOT-TX-555')).toBe(
      true,
    );
    const amtStep = createBotCtx(70001n);
    expect(await handleBillingWizardTextInput(amtStep.ctx, 70001n, '350')).toBe(true);

    const mediaStep = createBotCtx(70001n, {
      photo: [{ file_id: 'tg-photo-small' }, { file_id: 'tg-photo-hd' }],
    });
    expect(await handleBillingMediaInput(mediaStep.ctx, 70001n)).toBe(true);
    expect(mediaStep.replies[0]?.text).toContain('BOT-TX-555');

    const storedSub = [...store.state.paymentSubmissions.values()][0]!;
    expect(storedSub.receiptTelegramFileId).toBe('tg-photo-hd');
    expect(storedSub.status).toBe(PaymentSubmissionStatus.PENDING);

    const histCtx = createBotCtx(70001n);
    await handleHistoryCommand(histCtx.ctx, 70001n);
    expect(histCtx.replies[0]?.text).toContain('BOT-TX-555');
  });
});
