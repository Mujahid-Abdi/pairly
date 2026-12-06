import type {
  AllowanceTransactionType,
  AllowanceType,
  DuplicateFlagStatus,
  NotificationDeliveryStatus,
  NotificationType,
  PaymentSubmissionStatus,
  PurchaseStatus,
  UserPackageStatus,
} from '@prisma/client';

export interface PackageAndAllowanceConfig {
  welcomeAllowanceCount: number;
  monthlyFreeAllowanceCount: number;
  lowBalanceThreshold: number;
}

export interface PaidPackageBalanceItem {
  userPackageId: string;
  bucketId: string;
  packageId: string;
  packageCode: string;
  packageName: string;
  status: UserPackageStatus;
  initialAmount: number;
  remainingAmount: number;
  activatedAt: Date | null;
  expiresAt: Date | null;
}

export interface AllowanceBalanceSummaryDto {
  userId: string;
  welcomeRemaining: number;
  monthlyRemaining: number;
  monthlyPeriodStart: Date | null;
  monthlyPeriodEnd: Date | null;
  paidPackagesRemaining: number;
  adminAdjustmentRemaining: number;
  totalRemaining: number;
  paidPackages: PaidPackageBalanceItem[];
}

export interface AllowanceTransactionDto {
  id: string;
  userId: string;
  bucketId: string;
  transactionType: AllowanceTransactionType;
  delta: number;
  assessmentId: string | null;
  invitationId: string | null;
  adminUserId: string | null;
  reason: string | null;
  createdAt: Date;
}

export interface AdjustAllowanceInput {
  userId: string;
  delta: number;
  reason: string;
  allowanceType?: AllowanceType;
}

export interface UserHistoryDto {
  balances: AllowanceBalanceSummaryDto;
  allowanceTransactions: AllowanceTransactionDto[];
  userPackages: PaidPackageBalanceItem[];
  purchases: Array<{
    id: string;
    purchaseReference: string;
    packageId: string;
    packageName: string;
    amountEtb: string;
    currency: string;
    status: PurchaseStatus;
    approvedAt: Date | null;
    createdAt: Date;
  }>;
  paymentSubmissions: Array<{
    id: string;
    purchaseId: string;
    purchaseReference: string;
    paymentMethodId: string;
    paymentMethodName: string;
    transactionId: string;
    amountPaidEtb: string;
    status: PaymentSubmissionStatus;
    rejectionReason: string | null;
    isDuplicateFlagged: boolean;
    duplicateFlagReason: string | null;
    submittedAt: Date;
    reviewedAt: Date | null;
  }>;
  duplicateFlags: Array<{
    id: string;
    purchaseId: string;
    submittedTransactionId: string;
    status: DuplicateFlagStatus;
    flagReason: string;
    createdAt: Date;
  }>;
  notifications: Array<{
    id: string;
    type: NotificationType;
    status: NotificationDeliveryStatus;
    title: string;
    message: string;
    sentAt: Date | null;
    createdAt: Date;
  }>;
}
