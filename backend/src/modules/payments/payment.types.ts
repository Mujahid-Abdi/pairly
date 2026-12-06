import type {
  DuplicateFlagStatus,
  PaymentMethodType,
  PaymentSubmissionStatus,
  PurchaseStatus,
} from '@prisma/client';

export interface PaymentMethodDto {
  id: string;
  code: string;
  name: string;
  methodType: PaymentMethodType;
  accountName: string;
  accountNumber: string;
  instructions: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePaymentMethodInput {
  code: string;
  name: string;
  methodType: PaymentMethodType;
  accountName: string;
  accountNumber: string;
  instructions?: string | null;
  isActive?: boolean;
}

export interface UpdatePaymentMethodInput {
  name?: string;
  methodType?: PaymentMethodType;
  accountName?: string;
  accountNumber?: string;
  instructions?: string | null;
  isActive?: boolean;
}

export interface PurchaseDto {
  id: string;
  userId: string;
  packageId: string;
  packageCode: string;
  packageName: string;
  assessmentCredits: number;
  validityDays: number | null;
  purchaseReference: string;
  amountEtb: string;
  currency: 'ETB';
  status: PurchaseStatus;
  noRefundPolicy: string;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubmitPaymentProofInput {
  purchaseId: string;
  paymentMethodId: string;
  transactionId: string;
  amountPaidEtb: number;
  receiptTelegramFileId?: string;
  receiptMimeType?: string;
  receiptFileContentBase64?: string;
}

export interface ParticipantSubmissionDto {
  id: string;
  purchaseId: string;
  purchaseReference: string;
  paymentMethodId: string;
  paymentMethodName: string;
  transactionId: string;
  amountPaidEtb: string;
  hasReceiptProof: boolean;
  status: PaymentSubmissionStatus;
  rejectionReason: string | null;
  submittedAt: Date;
  reviewedAt: Date | null;
}

export interface AdminSubmissionDto extends ParticipantSubmissionDto {
  submittedByUserId: string;
  userDisplayName: string;
  userTelegramId: string;
  packageId: string;
  packageCode: string;
  packageName: string;
  expectedAmountEtb: string;
  internalVerificationNote: string | null;
  isDuplicateFlagged: boolean;
  duplicateFlagReason: string | null;
  reviewedByAdminId: string | null;
  hasLocalFileProof: boolean;
  hasTelegramFileProof: boolean;
}

export interface DuplicateFlagDto {
  id: string;
  purchaseId: string;
  flaggedByUserId: string;
  paymentMethodId: string;
  paymentMethodName: string;
  submittedTransactionId: string;
  normalizedTransactionId: string;
  existingSubmissionId: string;
  flaggedSubmissionId: string | null;
  amountPaidEtb: string;
  status: DuplicateFlagStatus;
  flagReason: string;
  investigationNote: string | null;
  resolution: string | null;
  resolvedByAdminId: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
}
