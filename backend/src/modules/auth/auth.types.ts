import type { AccountStatus, AdminRoleCode, Language } from '@prisma/client';

export interface AuthenticatedAdmin {
  id: string;
  supabaseAuthId: string;
  email: string | null;
  displayName: string;
  role: AdminRoleCode;
  permissions: string[];
  isActive: boolean;
}

export interface AuthenticatedParticipant {
  id: string;
  telegramId: bigint;
  displayName: string;
  preferredLanguage: Language;
  accountStatus: AccountStatus;
}

declare module 'express-serve-static-core' {
  interface Request {
    admin?: AuthenticatedAdmin;
    participantUser?: AuthenticatedParticipant;
  }
}
