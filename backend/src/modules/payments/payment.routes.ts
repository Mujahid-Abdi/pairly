import { AdminRoleCode } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  authenticateAdmin,
  requirePermissions,
  requireRoles,
} from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import { authenticateTelegramParticipant } from '../auth/telegramAuth.middleware';
import {
  approvePaymentSubmission,
  createPaymentMethod,
  createPurchase,
  getAdminSubmissionProof,
  listActivePaymentMethods,
  listAdminSubmissions,
  listAllPaymentMethodsAdmin,
  listDuplicateFlags,
  listMyPurchases,
  rejectPaymentSubmission,
  resolveDuplicateFlag,
  submitPaymentProof,
  updatePaymentMethod,
  updateSubmissionInternalNote,
} from './payment.controller';

export const paymentMethodRouter = Router();
export const purchaseRouter = Router();
export const paymentRouter = Router();

// ============================================================================
// PAYMENT METHODS (/api/v1/payment-methods)
// ============================================================================

/**
 * @openapi
 * /api/v1/payment-methods:
 *   get:
 *     summary: List active manual payment methods (Telegram participant)
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Active ETB payment methods
 */
paymentMethodRouter.get(
  '/',
  authenticateTelegramParticipant,
  asyncHandler(listActivePaymentMethods),
);

/**
 * @openapi
 * /api/v1/payment-methods/admin:
 *   get:
 *     summary: List all configured payment methods (Admin / PAYMENT_ADMIN)
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: All payment methods
 */
paymentMethodRouter.get(
  '/admin',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.PAYMENTS_VERIFY),
  asyncHandler(listAllPaymentMethodsAdmin),
);

/**
 * @openapi
 * /api/v1/payment-methods/admin:
 *   post:
 *     summary: Create a manual ETB payment method (SUPER_ADMIN only)
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Payment method created
 */
paymentMethodRouter.post(
  '/admin',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(createPaymentMethod),
);

/**
 * @openapi
 * /api/v1/payment-methods/admin/{paymentMethodId}:
 *   patch:
 *     summary: Update or toggle a payment method (SUPER_ADMIN only)
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Payment method updated
 */
paymentMethodRouter.patch(
  '/admin/:paymentMethodId',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(updatePaymentMethod),
);

// ============================================================================
// PURCHASES (/api/v1/purchases)
// ============================================================================

/**
 * @openapi
 * /api/v1/purchases:
 *   post:
 *     summary: Create a pending package purchase with server-calculated ETB amount
 *     tags:
 *       - Purchases
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Pending purchase created
 */
purchaseRouter.post(
  '/',
  authenticateTelegramParticipant,
  asyncHandler(createPurchase),
);

/**
 * @openapi
 * /api/v1/purchases/me:
 *   get:
 *     summary: List authenticated participant's purchases and submission history
 *     tags:
 *       - Purchases
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Participant purchases
 */
purchaseRouter.get(
  '/me',
  authenticateTelegramParticipant,
  asyncHandler(listMyPurchases),
);

// ============================================================================
// PAYMENT SUBMISSIONS & ADMIN REVIEW (/api/v1/payments)
// ============================================================================

/**
 * @openapi
 * /api/v1/payments/submissions:
 *   post:
 *     summary: Submit manual payment transaction details and proof receipt
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Payment submission recorded
 */
paymentRouter.post(
  '/submissions',
  authenticateTelegramParticipant,
  asyncHandler(submitPaymentProof),
);

/**
 * @openapi
 * /api/v1/payments/admin/submissions:
 *   get:
 *     summary: List payment submissions for manual review (SUPER_ADMIN / PAYMENT_ADMIN)
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Payment submissions
 */
paymentRouter.get(
  '/admin/submissions',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.PAYMENTS_VERIFY),
  asyncHandler(listAdminSubmissions),
);

/**
 * @openapi
 * /api/v1/payments/admin/submissions/{submissionId}/proof:
 *   get:
 *     summary: Securely retrieve uploaded payment proof (SUPER_ADMIN / PAYMENT_ADMIN only)
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Proof binary or Telegram file ID metadata
 */
paymentRouter.get(
  '/admin/submissions/:submissionId/proof',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.PAYMENTS_VERIFY),
  asyncHandler(getAdminSubmissionProof),
);

/**
 * @openapi
 * /api/v1/payments/admin/submissions/{submissionId}/note:
 *   patch:
 *     summary: Add or update internal verification note on a submission
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Internal verification note saved
 */
paymentRouter.patch(
  '/admin/submissions/:submissionId/note',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.PAYMENTS_VERIFY),
  asyncHandler(updateSubmissionInternalNote),
);

/**
 * @openapi
 * /api/v1/payments/admin/submissions/{submissionId}/approve:
 *   post:
 *     summary: Atomically approve payment, activate package, and grant allowance bucket
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Payment approved and package activated
 */
paymentRouter.post(
  '/admin/submissions/:submissionId/approve',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.PAYMENTS_VERIFY),
  asyncHandler(approvePaymentSubmission),
);

/**
 * @openapi
 * /api/v1/payments/admin/submissions/{submissionId}/reject:
 *   post:
 *     summary: Reject payment submission with mandatory reason and allow resubmission
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Payment rejected
 */
paymentRouter.post(
  '/admin/submissions/:submissionId/reject',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.PAYMENTS_VERIFY),
  asyncHandler(rejectPaymentSubmission),
);

/**
 * @openapi
 * /api/v1/payments/admin/duplicates:
 *   get:
 *     summary: List flagged duplicate payment transaction attempts (SUPER_ADMIN / PAYMENT_ADMIN)
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Duplicate payment flags
 */
paymentRouter.get(
  '/admin/duplicates',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.PAYMENTS_VERIFY),
  asyncHandler(listDuplicateFlags),
);

/**
 * @openapi
 * /api/v1/payments/admin/duplicates/{flagId}:
 *   patch:
 *     summary: Investigate and resolve a duplicate payment flag (SUPER_ADMIN / PAYMENT_ADMIN)
 *     tags:
 *       - Payments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Duplicate flag updated
 */
paymentRouter.patch(
  '/admin/duplicates/:flagId',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.PAYMENTS_VERIFY),
  asyncHandler(resolveDuplicateFlag),
);
