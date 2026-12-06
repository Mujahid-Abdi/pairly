import type { PurchaseStatus, UserPackageStatus } from '@prisma/client';

export interface PackageDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  assessmentCredits: number;
  priceEtb: string;
  currency: 'ETB';
  validityDays: number | null;
  isActive: boolean;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePackageInput {
  code: string;
  name: string;
  description?: string | null;
  assessmentCredits: number;
  priceEtb: number;
  validityDays?: number | null;
  isActive?: boolean;
  displayOrder?: number;
}

export interface UpdatePackageInput {
  name?: string;
  description?: string | null;
  assessmentCredits?: number;
  priceEtb?: number;
  validityDays?: number | null;
  isActive?: boolean;
  displayOrder?: number;
}

export interface ManualAssignPackageInput {
  userId: string;
  packageId: string;
  reason: string;
}

export interface AdminUserPackagePurchaseView {
  id: string;
  userPackageId: string;
  userId: string;
  userDisplayName: string;
  userTelegramId: string;
  packageId: string;
  packageCode: string;
  packageName: string;
  purchaseReference: string;
  amountEtb: string;
  currency: string;
  purchaseStatus: PurchaseStatus;
  userPackageStatus: UserPackageStatus;
  initialCredits: number;
  remainingCredits: number;
  activatedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
}
