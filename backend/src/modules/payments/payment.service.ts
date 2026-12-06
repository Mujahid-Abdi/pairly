import crypto from 'node:crypto';
import {
  AdminRoleCode,
  AllowanceTransactionType,
  AllowanceType,
  Currency,
  DuplicateFlagStatus,
  NotificationType,
  PaymentSubmissionStatus,
  Prisma,
  PurchaseStatus,
  UserPackageStatus,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { getBotMessages } from '../../bot/i18n';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import { notificationService } from '../notifications/notification.service';
import type {
  AdminSubmissionDto,
  CreatePaymentMethodInput,
  DuplicateFlagDto,
  ParticipantSubmissionDto,
  PaymentMethodDto,
  PurchaseDto,
  SubmitPaymentProofInput,
  UpdatePaymentMethodInput,
} from './payment.types';
import { paymentProofStorage } from './paymentProof.storage';

const NO_REFUND_POLICY =
  'All purchases are priced in ETB and are non-refundable once payment is verified and activated.';

function assertSuperAdmin(actor: AuthenticatedAdmin): void {
  if (!actor.isActive || actor.role !== AdminRoleCode.SUPER_ADMIN) {
    throw new AppError(
      'Only SUPER_ADMIN can configure payment methods',
      403,
    );
  }
}

function assertPaymentVerifier(actor: AuthenticatedAdmin): void {
  const allowed =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.PAYMENTS_VERIFY));
  if (!allowed) {
    throw new AppError(
      'Insufficient permissions to view or verify payment submissions',
      403,
    );
  }
}

function mapPaymentMethodDto(row: {
  id: string;
  code: string;
  name: string;
  methodType: PaymentMethodDto['methodType'];
  accountName: string;
  accountNumber: string;
  instructions: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): PaymentMethodDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    methodType: row.methodType,
    accountName: row.accountName,
    accountNumber: row.accountNumber,
    instructions: row.instructions,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function generatePurchaseReference(now: Date): string {
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `PAIR-${datePart}-${randomPart}`;
}

export const paymentService = {
  // ============================================================================
  // PAYMENT METHODS
  // ============================================================================

  async listActivePaymentMethods(): Promise<PaymentMethodDto[]> {
    const methods = await prisma.paymentMethod.findMany({
      where: { isActive: true },
      orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
    });
    return methods.map(mapPaymentMethodDto);
  },

  async listAllPaymentMethodsAdmin(
    actor: AuthenticatedAdmin,
  ): Promise<PaymentMethodDto[]> {
    assertPaymentVerifier(actor);
    const methods = await prisma.paymentMethod.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return methods.map(mapPaymentMethodDto);
  },

  async createPaymentMethod(
    actor: AuthenticatedAdmin,
    input: CreatePaymentMethodInput,
    ipAddress?: string,
  ): Promise<PaymentMethodDto> {
    assertSuperAdmin(actor);
    const code = input.code.trim().toUpperCase();

    return prisma.$transaction(async (tx) => {
      const existing = await tx.paymentMethod.findUnique({
        where: { code },
        select: { id: true },
      });
      if (existing) {
        throw new AppError(`Payment method code ${code} already exists`, 409);
      }

      const created = await tx.paymentMethod.create({
        data: {
          code,
          name: input.name.trim(),
          methodType: input.methodType,
          accountName: input.accountName.trim(),
          accountNumber: input.accountNumber.trim(),
          instructions: input.instructions ?? null,
          isActive: input.isActive ?? true,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PAYMENT_METHOD_CREATED',
          entityType: 'PaymentMethod',
          entityId: created.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            code: created.code,
            name: created.name,
            methodType: created.methodType,
            isActive: created.isActive,
          },
        },
      });

      return mapPaymentMethodDto(created);
    });
  },

  async updatePaymentMethod(
    actor: AuthenticatedAdmin,
    paymentMethodId: string,
    input: UpdatePaymentMethodInput,
    ipAddress?: string,
  ): Promise<PaymentMethodDto> {
    assertSuperAdmin(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.paymentMethod.findUnique({
        where: { id: paymentMethodId },
      });
      if (!existing) {
        throw new AppError('Payment method not found', 404);
      }

      const updated = await tx.paymentMethod.update({
        where: { id: paymentMethodId },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.methodType !== undefined
            ? { methodType: input.methodType }
            : {}),
          ...(input.accountName !== undefined
            ? { accountName: input.accountName.trim() }
            : {}),
          ...(input.accountNumber !== undefined
            ? { accountNumber: input.accountNumber.trim() }
            : {}),
          ...(input.instructions !== undefined
            ? { instructions: input.instructions }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PAYMENT_METHOD_UPDATED',
          entityType: 'PaymentMethod',
          entityId: updated.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            code: updated.code,
            isActive: updated.isActive,
          },
        },
      });

      return mapPaymentMethodDto(updated);
    });
  },

  // ============================================================================
  // PARTICIPANT PURCHASES & PAYMENT SUBMISSION
  // ============================================================================

  async createPurchase(userId: string, packageId: string): Promise<PurchaseDto> {
    const now = new Date();

    const [user, pkg] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, accountStatus: true },
      }),
      prisma.package.findUnique({
        where: { id: packageId },
      }),
    ]);

    if (!user) {
      throw new AppError('User not found', 404);
    }
    if (user.accountStatus !== 'ACTIVE') {
      throw new AppError('Inactive accounts cannot purchase packages', 403);
    }
    if (!pkg || !pkg.isActive) {
      throw new AppError('Selected package is unavailable', 404);
    }

    let createdPurchase:
      | (Awaited<ReturnType<typeof prisma.purchase.create>> & {
          package: typeof pkg;
        })
      | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const ref = generatePurchaseReference(now);
      try {
        createdPurchase = await prisma.purchase.create({
          data: {
            userId,
            packageId: pkg.id,
            purchaseReference: ref,
            amountEtb: pkg.priceEtb,
            currency: Currency.ETB,
            status: PurchaseStatus.PENDING_PAYMENT,
          },
          include: { package: true },
        });
        break;
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          continue;
        }
        throw err;
      }
    }

    if (!createdPurchase) {
      throw new AppError('Could not allocate unique purchase reference', 500);
    }

    return {
      id: createdPurchase.id,
      userId: createdPurchase.userId,
      packageId: createdPurchase.packageId,
      packageCode: createdPurchase.package.code,
      packageName: createdPurchase.package.name,
      assessmentCredits: createdPurchase.package.assessmentCredits,
      validityDays: createdPurchase.package.validityDays,
      purchaseReference: createdPurchase.purchaseReference,
      amountEtb: createdPurchase.amountEtb.toFixed(2),
      currency: 'ETB',
      status: createdPurchase.status,
      noRefundPolicy: NO_REFUND_POLICY,
      approvedAt: createdPurchase.approvedAt,
      createdAt: createdPurchase.createdAt,
      updatedAt: createdPurchase.updatedAt,
    };
  },

  async listUserPurchases(userId: string): Promise<
    Array<
      PurchaseDto & {
        submissions: ParticipantSubmissionDto[];
      }
    >
  > {
    const purchases = await prisma.purchase.findMany({
      where: { userId },
      include: {
        package: true,
        submissions: {
          include: { paymentMethod: { select: { name: true } } },
          orderBy: { submittedAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return purchases.map((p) => ({
      id: p.id,
      userId: p.userId,
      packageId: p.packageId,
      packageCode: p.package.code,
      packageName: p.package.name,
      assessmentCredits: p.package.assessmentCredits,
      validityDays: p.package.validityDays,
      purchaseReference: p.purchaseReference,
      amountEtb: p.amountEtb.toFixed(2),
      currency: 'ETB',
      status: p.status,
      noRefundPolicy: NO_REFUND_POLICY,
      approvedAt: p.approvedAt,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      submissions: p.submissions.map((s) => ({
        id: s.id,
        purchaseId: s.purchaseId,
        purchaseReference: p.purchaseReference,
        paymentMethodId: s.paymentMethodId,
        paymentMethodName: s.paymentMethod.name,
        transactionId: s.transactionId,
        amountPaidEtb: s.amountPaidEtb.toFixed(2),
        hasReceiptProof: Boolean(s.receiptFileUrl || s.receiptTelegramFileId),
        status: s.status,
        rejectionReason: s.rejectionReason,
        submittedAt: s.submittedAt,
        reviewedAt: s.reviewedAt,
      })),
    }));
  },

  async submitPaymentProof(
    userId: string,
    input: SubmitPaymentProofInput,
  ): Promise<ParticipantSubmissionDto> {
    const now = new Date();
    const trimmedTx = input.transactionId.trim();
    const normalizedTx = trimmedTx.toLowerCase();

    let storedProofRef: string | null = null;
    if (input.receiptFileContentBase64 && input.receiptMimeType) {
      storedProofRef = await paymentProofStorage.storePrivateReceipt({
        base64Content: input.receiptFileContentBase64,
        mimeType: input.receiptMimeType,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const [user, purchase, paymentMethod] = await Promise.all([
        tx.user.findUnique({
          where: { id: userId },
          select: { id: true, telegramId: true, accountStatus: true },
        }),
        tx.purchase.findUnique({
          where: { id: input.purchaseId },
          include: { package: true },
        }),
        tx.paymentMethod.findUnique({
          where: { id: input.paymentMethodId },
        }),
      ]);

      if (!user || user.accountStatus !== 'ACTIVE') {
        throw new AppError('User account is not eligible for payment submission', 403);
      }
      if (!purchase) {
        throw new AppError('Purchase not found', 404);
      }
      if (purchase.userId !== userId) {
        throw new AppError('You do not own this purchase', 403);
      }
      if (purchase.status === PurchaseStatus.APPROVED) {
        throw new AppError('Purchase has already been approved', 409);
      }
      if (
        purchase.status === PurchaseStatus.CANCELLED ||
        purchase.status === PurchaseStatus.EXPIRED
      ) {
        throw new AppError(
          `Cannot submit payment for a ${purchase.status} purchase`,
          409,
        );
      }

      if (!paymentMethod || !paymentMethod.isActive) {
        throw new AppError('Selected payment method is inactive or missing', 400);
      }

      const existingPendingForPurchase = await tx.paymentSubmission.findFirst({
        where: {
          purchaseId: purchase.id,
          status: PaymentSubmissionStatus.PENDING,
        },
        select: { id: true },
      });
      if (existingPendingForPurchase) {
        throw new AppError(
          'A payment submission for this purchase is already pending review',
          409,
        );
      }

      const matchingSubmissions = await tx.paymentSubmission.findMany({
        where: {
          transactionId: { equals: trimmedTx, mode: 'insensitive' },
        },
        orderBy: { submittedAt: 'asc' },
      });

      const approvedMatch = matchingSubmissions.find(
        (m) => m.status === PaymentSubmissionStatus.APPROVED,
      );
      const sameMethodMatch = matchingSubmissions.find(
        (m) =>
          m.paymentMethodId === paymentMethod.id &&
          !(
            m.status === PaymentSubmissionStatus.REJECTED &&
            m.submittedByUserId === userId
          ),
      );

      if (approvedMatch || sameMethodMatch) {
        const referenceMatch = approvedMatch ?? sameMethodMatch!;
        const flagReason = approvedMatch
          ? 'Duplicate transaction ID matches an already-approved payment'
          : 'Duplicate transaction ID submitted for the same payment method';

        const flag = await tx.duplicatePaymentFlag.create({
          data: {
            purchaseId: purchase.id,
            flaggedByUserId: userId,
            paymentMethodId: paymentMethod.id,
            submittedTransactionId: trimmedTx,
            normalizedTransactionId: normalizedTx,
            existingSubmissionId: referenceMatch.id,
            amountPaidEtb: new Prisma.Decimal(input.amountPaidEtb.toFixed(2)),
            receiptFileUrl: storedProofRef,
            receiptTelegramFileId: input.receiptTelegramFileId ?? null,
            status: DuplicateFlagStatus.OPEN,
            flagReason,
          },
        });

        return {
          blockedDuplicate: true as const,
          flagId: flag.id,
          isApprovedDuplicate: Boolean(approvedMatch),
        };
      }

      const otherMethodMatch =
        matchingSubmissions.find(
          (m) =>
            m.paymentMethodId !== paymentMethod.id &&
            !(
              m.status === PaymentSubmissionStatus.REJECTED &&
              m.submittedByUserId === userId
            ),
        ) ?? null;
      const isDuplicateFlagged = Boolean(otherMethodMatch);
      const duplicateFlagReason = otherMethodMatch
        ? `Transaction ID "${trimmedTx}" matches an existing submission (${otherMethodMatch.id}) on another payment method`
        : null;

      const createdSubmission = await tx.paymentSubmission.create({
        data: {
          purchaseId: purchase.id,
          submittedByUserId: userId,
          paymentMethodId: paymentMethod.id,
          transactionId: trimmedTx,
          amountPaidEtb: new Prisma.Decimal(input.amountPaidEtb.toFixed(2)),
          receiptFileUrl: storedProofRef,
          receiptTelegramFileId: input.receiptTelegramFileId ?? null,
          status: PaymentSubmissionStatus.PENDING,
          isDuplicateFlagged,
          duplicateFlagReason,
          submittedAt: now,
        },
        include: {
          paymentMethod: { select: { name: true } },
        },
      });

      if (otherMethodMatch) {
        await tx.duplicatePaymentFlag.create({
          data: {
            purchaseId: purchase.id,
            flaggedByUserId: userId,
            paymentMethodId: paymentMethod.id,
            submittedTransactionId: trimmedTx,
            normalizedTransactionId: normalizedTx,
            existingSubmissionId: otherMethodMatch.id,
            flaggedSubmissionId: createdSubmission.id,
            amountPaidEtb: new Prisma.Decimal(input.amountPaidEtb.toFixed(2)),
            receiptFileUrl: storedProofRef,
            receiptTelegramFileId: input.receiptTelegramFileId ?? null,
            status: DuplicateFlagStatus.OPEN,
            flagReason: duplicateFlagReason!,
          },
        });
      }

      await tx.purchase.update({
        where: { id: purchase.id },
        data: { status: PurchaseStatus.UNDER_REVIEW },
      });

      const notif = await notificationService.createPendingNotification(tx, {
        userId,
        telegramId: user.telegramId,
        type: NotificationType.PAYMENT_SUBMISSION_RECEIVED,
        title: 'Payment Proof Received',
        message: `Your payment submission for ${purchase.package.name} (${purchase.purchaseReference}, ${input.amountPaidEtb.toFixed(2)} ETB) has been received and queued for manual verification.`,
        idempotencyKey: `notif:pay-submit:${createdSubmission.id}`,
        metadata: {
          purchaseId: purchase.id,
          submissionId: createdSubmission.id,
          purchaseReference: purchase.purchaseReference,
        },
      });

      return {
        blockedDuplicate: false as const,
        submission: {
          id: createdSubmission.id,
          purchaseId: purchase.id,
          purchaseReference: purchase.purchaseReference,
          paymentMethodId: paymentMethod.id,
          paymentMethodName: createdSubmission.paymentMethod.name,
          transactionId: createdSubmission.transactionId,
          amountPaidEtb: createdSubmission.amountPaidEtb.toFixed(2),
          hasReceiptProof: Boolean(
            createdSubmission.receiptFileUrl ||
              createdSubmission.receiptTelegramFileId,
          ),
          status: createdSubmission.status,
          rejectionReason: createdSubmission.rejectionReason,
          submittedAt: createdSubmission.submittedAt,
          reviewedAt: createdSubmission.reviewedAt,
        } satisfies ParticipantSubmissionDto,
        notifications: notif ? [notif] : [],
      };
    });

    if (result.blockedDuplicate) {
      throw new AppError(
        result.isApprovedDuplicate
          ? 'This transaction ID was already verified and approved on another purchase.'
          : 'This transaction ID has already been submitted and was flagged for duplicate investigation.',
        409,
        {
          code: result.isApprovedDuplicate
            ? 'DUPLICATE_APPROVED_TRANSACTION'
            : 'DUPLICATE_TRANSACTION_FLAGGED',
          flagId: result.flagId,
        },
      );
    }

    await notificationService.deliverNotifications(result.notifications, now);
    return result.submission;
  },

  // ============================================================================
  // ADMIN PAYMENT VERIFICATION & DUPLICATE INVESTIGATION
  // ============================================================================

  async listAdminSubmissions(
    actor: AuthenticatedAdmin,
    filters: {
      status?: PaymentSubmissionStatus;
      duplicateOnly?: boolean;
    },
  ): Promise<AdminSubmissionDto[]> {
    assertPaymentVerifier(actor);

    const rows = await prisma.paymentSubmission.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.duplicateOnly ? { isDuplicateFlagged: true } : {}),
      },
      include: {
        submittedByUser: {
          select: { id: true, displayName: true, telegramId: true },
        },
        paymentMethod: { select: { name: true } },
        purchase: {
          include: {
            package: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: [{ status: 'asc' }, { submittedAt: 'asc' }],
      take: 200,
    });

    return rows.map((s) => ({
      id: s.id,
      purchaseId: s.purchaseId,
      purchaseReference: s.purchase.purchaseReference,
      paymentMethodId: s.paymentMethodId,
      paymentMethodName: s.paymentMethod.name,
      transactionId: s.transactionId,
      amountPaidEtb: s.amountPaidEtb.toFixed(2),
      hasReceiptProof: Boolean(s.receiptFileUrl || s.receiptTelegramFileId),
      status: s.status,
      rejectionReason: s.rejectionReason,
      submittedAt: s.submittedAt,
      reviewedAt: s.reviewedAt,
      submittedByUserId: s.submittedByUserId,
      userDisplayName: s.submittedByUser.displayName,
      userTelegramId: s.submittedByUser.telegramId.toString(),
      packageId: s.purchase.package.id,
      packageCode: s.purchase.package.code,
      packageName: s.purchase.package.name,
      expectedAmountEtb: s.purchase.amountEtb.toFixed(2),
      internalVerificationNote: s.internalVerificationNote,
      isDuplicateFlagged: s.isDuplicateFlagged,
      duplicateFlagReason: s.duplicateFlagReason,
      reviewedByAdminId: s.reviewedByAdminId,
      hasLocalFileProof: Boolean(s.receiptFileUrl),
      hasTelegramFileProof: Boolean(s.receiptTelegramFileId),
    }));
  },

  async getAdminSubmissionProof(
    actor: AuthenticatedAdmin,
    submissionId: string,
  ): Promise<
    | { kind: 'file'; buffer: Buffer; mimeType: string; fileName: string }
    | { kind: 'telegram_file_id'; telegramFileId: string }
  > {
    assertPaymentVerifier(actor);

    const submission = await prisma.paymentSubmission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        receiptFileUrl: true,
        receiptTelegramFileId: true,
      },
    });

    if (!submission) {
      throw new AppError('Payment submission not found', 404);
    }

    if (submission.receiptFileUrl) {
      const fileData = await paymentProofStorage.readPrivateReceipt(
        submission.receiptFileUrl,
      );
      return { kind: 'file', ...fileData };
    }

    if (submission.receiptTelegramFileId) {
      return {
        kind: 'telegram_file_id',
        telegramFileId: submission.receiptTelegramFileId,
      };
    }

    throw new AppError('No receipt proof attached to this submission', 404);
  },

  async updateInternalVerificationNote(
    actor: AuthenticatedAdmin,
    submissionId: string,
    note: string,
    ipAddress?: string,
  ): Promise<{ id: string; internalVerificationNote: string }> {
    assertPaymentVerifier(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.paymentSubmission.findUnique({
        where: { id: submissionId },
        select: { id: true },
      });
      if (!existing) {
        throw new AppError('Payment submission not found', 404);
      }

      const updated = await tx.paymentSubmission.update({
        where: { id: submissionId },
        data: { internalVerificationNote: note },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PAYMENT_VERIFICATION_NOTE_UPDATED',
          entityType: 'PaymentSubmission',
          entityId: submissionId,
          ipAddress: ipAddress ?? null,
          metadata: { noteLength: note.length },
        },
      });

      return {
        id: updated.id,
        internalVerificationNote: updated.internalVerificationNote ?? note,
      };
    });
  },

  /**
   * Atomically approves a pending, non-duplicate-flagged payment submission,
   * starts package validity from approval time, and credits the allowance bucket.
   */
  async approveSubmission(
    actor: AuthenticatedAdmin,
    submissionId: string,
    input: { verificationNote?: string },
    ipAddress?: string,
  ): Promise<{
    submissionId: string;
    purchaseId: string;
    userPackageId: string;
    bucketId: string;
    activatedAt: Date;
    expiresAt: Date | null;
    creditsGranted: number;
  }> {
    assertPaymentVerifier(actor);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const submission = await tx.paymentSubmission.findUnique({
        where: { id: submissionId },
        include: {
          submittedByUser: {
            select: { id: true, telegramId: true, preferredLanguage: true },
          },
          purchase: {
            include: { package: true },
          },
        },
      });

      if (!submission) {
        throw new AppError('Payment submission not found', 404);
      }
      if (submission.status === PaymentSubmissionStatus.APPROVED) {
        throw new AppError(
          'Payment submission has already been approved',
          409,
        );
      }
      if (submission.status === PaymentSubmissionStatus.REJECTED) {
        throw new AppError(
          'Rejected payment submissions cannot be approved; user must submit a new payment attempt',
          409,
        );
      }
      if (submission.isDuplicateFlagged) {
        throw new AppError(
          'Cannot approve a duplicate-flagged payment submission until its duplicate flag is resolved',
          409,
        );
      }

      const unresolvedFlags = await tx.duplicatePaymentFlag.count({
        where: {
          OR: [
            { flaggedSubmissionId: submission.id },
            {
              normalizedTransactionId: submission.transactionId
                .trim()
                .toLowerCase(),
              purchaseId: submission.purchaseId,
            },
          ],
          status: {
            in: [DuplicateFlagStatus.OPEN],
          },
        },
      });
      if (unresolvedFlags > 0) {
        throw new AppError(
          'Unresolved duplicate payment flags block approval for this submission',
          409,
        );
      }

      const conflictingApproved = await tx.paymentSubmission.findFirst({
        where: {
          id: { not: submission.id },
          status: PaymentSubmissionStatus.APPROVED,
          transactionId: {
            equals: submission.transactionId.trim(),
            mode: 'insensitive',
          },
        },
        select: { id: true },
      });
      if (conflictingApproved) {
        throw new AppError(
          'Another approved submission already uses this transaction ID',
          409,
        );
      }

      if (submission.amountPaidEtb.lessThan(submission.purchase.amountEtb)) {
        throw new AppError(
          `Paid amount (${submission.amountPaidEtb.toFixed(2)} ETB) is less than required package price (${submission.purchase.amountEtb.toFixed(2)} ETB). Reject with a clear reason instead.`,
          409,
        );
      }

      if (submission.purchase.status === PurchaseStatus.APPROVED) {
        throw new AppError('Purchase has already been approved', 409);
      }

      const updatedSub = await tx.paymentSubmission.updateMany({
        where: {
          id: submission.id,
          status: PaymentSubmissionStatus.PENDING,
          isDuplicateFlagged: false,
        },
        data: {
          status: PaymentSubmissionStatus.APPROVED,
          reviewedByAdminId: actor.id,
          reviewedAt: now,
          ...(input.verificationNote
            ? { internalVerificationNote: input.verificationNote }
            : {}),
        },
      });
      if (updatedSub.count !== 1) {
        throw new AppError(
          'Payment submission was concurrently reviewed or modified',
          409,
        );
      }

      const updatedPurchase = await tx.purchase.updateMany({
        where: {
          id: submission.purchaseId,
          status: { not: PurchaseStatus.APPROVED },
        },
        data: {
          status: PurchaseStatus.APPROVED,
          approvedAt: now,
          approvedByAdminId: actor.id,
        },
      });
      if (updatedPurchase.count !== 1) {
        throw new AppError('Purchase was already concurrently approved', 409);
      }

      const pkg = submission.purchase.package;
      const expiresAt = pkg.validityDays
        ? new Date(now.getTime() + pkg.validityDays * 24 * 60 * 60 * 1000)
        : null;

      const userPackage = await tx.userPackage.create({
        data: {
          userId: submission.submittedByUserId,
          packageId: pkg.id,
          purchaseId: submission.purchaseId,
          initialCredits: pkg.assessmentCredits,
          status: UserPackageStatus.ACTIVE,
          purchasedAt: submission.purchase.createdAt,
          activatedAt: now,
          expiresAt,
        },
      });

      const bucket = await tx.allowanceBucket.create({
        data: {
          userId: submission.submittedByUserId,
          allowanceType: AllowanceType.PAID_PACKAGE,
          userPackageId: userPackage.id,
          expiresAt,
          initialAmount: pkg.assessmentCredits,
          remainingAmount: pkg.assessmentCredits,
          isActive: true,
        },
      });

      await tx.allowanceTransaction.create({
        data: {
          userId: submission.submittedByUserId,
          bucketId: bucket.id,
          transactionType: AllowanceTransactionType.GRANT,
          delta: pkg.assessmentCredits,
          adminUserId: actor.id,
          idempotencyKey: `pkg-grant:${userPackage.id}`,
          reason: `Manual payment verified for purchase ${submission.purchase.purchaseReference} (${pkg.code})`,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PAYMENT_APPROVED',
          entityType: 'PaymentSubmission',
          entityId: submission.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            purchaseId: submission.purchaseId,
            purchaseReference: submission.purchase.purchaseReference,
            userId: submission.submittedByUserId,
            packageId: pkg.id,
            creditsGranted: pkg.assessmentCredits,
            amountPaidEtb: submission.amountPaidEtb.toFixed(2),
            activatedAt: now.toISOString(),
            expiresAt: expiresAt ? expiresAt.toISOString() : null,
          },
        },
      });

      const payUserMessages = getBotMessages(
        submission.submittedByUser.preferredLanguage,
      );
      const approvedNotif = await notificationService.createPendingNotification(
        tx,
        {
          userId: submission.submittedByUserId,
          telegramId: submission.submittedByUser.telegramId,
          type: NotificationType.PAYMENT_APPROVED,
          title: payUserMessages.notifPaymentApprovedTitle,
          message: payUserMessages.notifPaymentApprovedBody(
            pkg.name,
            pkg.assessmentCredits,
            expiresAt ? expiresAt.toISOString().slice(0, 10) : null,
          ),
          idempotencyKey: `notif:pay-approved:${submission.id}`,
          metadata: {
            purchaseId: submission.purchaseId,
            submissionId: submission.id,
          },
        },
      );

      const activatedNotif = await notificationService.createPendingNotification(
        tx,
        {
          userId: submission.submittedByUserId,
          telegramId: submission.submittedByUser.telegramId,
          type: NotificationType.PACKAGE_ACTIVATED,
          title: payUserMessages.notifPaymentApprovedTitle,
          message: payUserMessages.notifPaymentApprovedBody(
            pkg.name,
            pkg.assessmentCredits,
            expiresAt ? expiresAt.toISOString().slice(0, 10) : null,
          ),
          idempotencyKey: `notif:pkg-active:${userPackage.id}`,
          metadata: {
            userPackageId: userPackage.id,
            packageId: pkg.id,
            credits: pkg.assessmentCredits,
          },
        },
      );

      return {
        submissionId: submission.id,
        purchaseId: submission.purchaseId,
        userPackageId: userPackage.id,
        bucketId: bucket.id,
        activatedAt: now,
        expiresAt,
        creditsGranted: pkg.assessmentCredits,
        notifications: [approvedNotif, activatedNotif],
      };
    });

    await notificationService.deliverNotifications(result.notifications, now);
    return {
      submissionId: result.submissionId,
      purchaseId: result.purchaseId,
      userPackageId: result.userPackageId,
      bucketId: result.bucketId,
      activatedAt: result.activatedAt,
      expiresAt: result.expiresAt,
      creditsGranted: result.creditsGranted,
    };
  },

  /**
   * Rejects a pending payment submission with a mandatory user-facing rejection reason,
   * preserving full submission history and reopening the purchase for resubmission.
   */
  async rejectSubmission(
    actor: AuthenticatedAdmin,
    submissionId: string,
    input: { rejectionReason: string; verificationNote?: string },
    ipAddress?: string,
  ): Promise<{
    submissionId: string;
    purchaseId: string;
    status: PaymentSubmissionStatus;
    rejectionReason: string;
  }> {
    assertPaymentVerifier(actor);
    const now = new Date();
    const cleanReason = input.rejectionReason.trim();

    const result = await prisma.$transaction(async (tx) => {
      const submission = await tx.paymentSubmission.findUnique({
        where: { id: submissionId },
        include: {
          submittedByUser: {
            select: { id: true, telegramId: true, preferredLanguage: true },
          },
          purchase: { include: { package: true } },
        },
      });

      if (!submission) {
        throw new AppError('Payment submission not found', 404);
      }
      if (submission.status !== PaymentSubmissionStatus.PENDING) {
        throw new AppError(
          `Only PENDING submissions can be rejected (current: ${submission.status})`,
          409,
        );
      }

      const updatedSub = await tx.paymentSubmission.updateMany({
        where: {
          id: submission.id,
          status: PaymentSubmissionStatus.PENDING,
        },
        data: {
          status: PaymentSubmissionStatus.REJECTED,
          rejectionReason: cleanReason,
          reviewedByAdminId: actor.id,
          reviewedAt: now,
          ...(input.verificationNote
            ? { internalVerificationNote: input.verificationNote }
            : {}),
        },
      });
      if (updatedSub.count !== 1) {
        throw new AppError(
          'Payment submission was concurrently reviewed',
          409,
        );
      }

      // Allow user to submit a corrected proof on the purchase while preserving rejected history.
      await tx.purchase.updateMany({
        where: {
          id: submission.purchaseId,
          status: { not: PurchaseStatus.APPROVED },
        },
        data: {
          status: PurchaseStatus.PENDING_PAYMENT,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PAYMENT_REJECTED',
          entityType: 'PaymentSubmission',
          entityId: submission.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            purchaseId: submission.purchaseId,
            purchaseReference: submission.purchase.purchaseReference,
            userId: submission.submittedByUserId,
            rejectionReason: cleanReason,
          },
        },
      });

      const rejUserMessages = getBotMessages(
        submission.submittedByUser.preferredLanguage,
      );
      const notif = await notificationService.createPendingNotification(tx, {
        userId: submission.submittedByUserId,
        telegramId: submission.submittedByUser.telegramId,
        type: NotificationType.PAYMENT_REJECTED,
        title: rejUserMessages.notifPaymentRejectedTitle,
        message: rejUserMessages.notifPaymentRejectedBody(
          submission.purchase.purchaseReference,
          cleanReason,
        ),
        idempotencyKey: `notif:pay-rejected:${submission.id}`,
        metadata: {
          purchaseId: submission.purchaseId,
          submissionId: submission.id,
          rejectionReason: cleanReason,
        },
      });

      return {
        submissionId: submission.id,
        purchaseId: submission.purchaseId,
        status: PaymentSubmissionStatus.REJECTED,
        rejectionReason: cleanReason,
        notifications: notif ? [notif] : [],
      };
    });

    await notificationService.deliverNotifications(result.notifications, now);
    return {
      submissionId: result.submissionId,
      purchaseId: result.purchaseId,
      status: result.status,
      rejectionReason: result.rejectionReason,
    };
  },

  async listDuplicateFlags(
    actor: AuthenticatedAdmin,
    status?: DuplicateFlagStatus,
  ): Promise<DuplicateFlagDto[]> {
    assertPaymentVerifier(actor);

    const flags = await prisma.duplicatePaymentFlag.findMany({
      where: status ? { status } : undefined,
      include: {
        paymentMethod: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return flags.map((f) => ({
      id: f.id,
      purchaseId: f.purchaseId,
      flaggedByUserId: f.flaggedByUserId,
      paymentMethodId: f.paymentMethodId,
      paymentMethodName: f.paymentMethod.name,
      submittedTransactionId: f.submittedTransactionId,
      normalizedTransactionId: f.normalizedTransactionId,
      existingSubmissionId: f.existingSubmissionId,
      flaggedSubmissionId: f.flaggedSubmissionId,
      amountPaidEtb: f.amountPaidEtb.toFixed(2),
      status: f.status,
      flagReason: f.flagReason,
      investigationNote: f.investigationNote,
      resolution: f.resolution,
      resolvedByAdminId: f.resolvedByAdminId,
      resolvedAt: f.resolvedAt,
      createdAt: f.createdAt,
    }));
  },

  async resolveDuplicateFlag(
    actor: AuthenticatedAdmin,
    flagId: string,
    input: {
      status: DuplicateFlagStatus;
      resolution: string;
      investigationNote?: string;
    },
    ipAddress?: string,
  ): Promise<DuplicateFlagDto> {
    assertPaymentVerifier(actor);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const flag = await tx.duplicatePaymentFlag.findUnique({
        where: { id: flagId },
        include: { paymentMethod: { select: { name: true } } },
      });

      if (!flag) {
        throw new AppError('Duplicate payment flag not found', 404);
      }

      const isTerminal =
        input.status === DuplicateFlagStatus.RESOLVED ||
        input.status === DuplicateFlagStatus.DISMISSED;

      const updatedFlag = await tx.duplicatePaymentFlag.update({
        where: { id: flagId },
        data: {
          status: input.status,
          resolution: input.resolution,
          ...(input.investigationNote !== undefined
            ? { investigationNote: input.investigationNote }
            : {}),
          ...(isTerminal
            ? { resolvedByAdminId: actor.id, resolvedAt: now }
            : {}),
        },
        include: { paymentMethod: { select: { name: true } } },
      });

      const queuedNotifications = [];

      if (flag.flaggedSubmissionId && input.status === DuplicateFlagStatus.DISMISSED) {
        const remainingOpen = await tx.duplicatePaymentFlag.count({
          where: {
            flaggedSubmissionId: flag.flaggedSubmissionId,
            status: DuplicateFlagStatus.OPEN,
          },
        });
        if (remainingOpen === 0) {
          await tx.paymentSubmission.update({
            where: { id: flag.flaggedSubmissionId },
            data: { isDuplicateFlagged: false },
          });
        }
      } else if (
        flag.flaggedSubmissionId &&
        input.status === DuplicateFlagStatus.RESOLVED
      ) {
        const flaggedSub = await tx.paymentSubmission.findUnique({
          where: { id: flag.flaggedSubmissionId },
          include: {
            submittedByUser: { select: { id: true, telegramId: true } },
            purchase: { select: { id: true, purchaseReference: true } },
          },
        });
        if (flaggedSub && flaggedSub.status === PaymentSubmissionStatus.PENDING) {
          await tx.paymentSubmission.update({
            where: { id: flaggedSub.id },
            data: {
              status: PaymentSubmissionStatus.REJECTED,
              rejectionReason: input.resolution,
              reviewedByAdminId: actor.id,
              reviewedAt: now,
            },
          });
          await tx.purchase.updateMany({
            where: {
              id: flaggedSub.purchaseId,
              status: { not: PurchaseStatus.APPROVED },
            },
            data: { status: PurchaseStatus.PENDING_PAYMENT },
          });
          const notif = await notificationService.createPendingNotification(tx, {
            userId: flaggedSub.submittedByUserId,
            telegramId: flaggedSub.submittedByUser.telegramId,
            type: NotificationType.PAYMENT_REJECTED,
            title: 'Payment Rejected',
            message: `Your payment submission for ${flaggedSub.purchase.purchaseReference} was rejected: ${input.resolution}`,
            idempotencyKey: `notif:pay-rejected:${flaggedSub.id}`,
          });
          if (notif) queuedNotifications.push(notif);
        }
      }

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'DUPLICATE_PAYMENT_FLAG_UPDATED',
          entityType: 'DuplicatePaymentFlag',
          entityId: updatedFlag.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            status: updatedFlag.status,
            resolution: updatedFlag.resolution,
            flaggedSubmissionId: updatedFlag.flaggedSubmissionId,
          },
        },
      });

      return {
        dto: {
          id: updatedFlag.id,
          purchaseId: updatedFlag.purchaseId,
          flaggedByUserId: updatedFlag.flaggedByUserId,
          paymentMethodId: updatedFlag.paymentMethodId,
          paymentMethodName: updatedFlag.paymentMethod.name,
          submittedTransactionId: updatedFlag.submittedTransactionId,
          normalizedTransactionId: updatedFlag.normalizedTransactionId,
          existingSubmissionId: updatedFlag.existingSubmissionId,
          flaggedSubmissionId: updatedFlag.flaggedSubmissionId,
          amountPaidEtb: updatedFlag.amountPaidEtb.toFixed(2),
          status: updatedFlag.status,
          flagReason: updatedFlag.flagReason,
          investigationNote: updatedFlag.investigationNote,
          resolution: updatedFlag.resolution,
          resolvedByAdminId: updatedFlag.resolvedByAdminId,
          resolvedAt: updatedFlag.resolvedAt,
          createdAt: updatedFlag.createdAt,
        } satisfies DuplicateFlagDto,
        queuedNotifications,
      };
    });

    await notificationService.deliverNotifications(
      result.queuedNotifications,
      now,
    );
    return result.dto;
  },
};
