-- Add INVITATION_MAX_MESSAGE_LENGTH enum value and nullable Invitation.personalMessage column

-- AlterEnum
ALTER TYPE "SystemSettingKey" ADD VALUE 'INVITATION_MAX_MESSAGE_LENGTH';

-- AlterTable
ALTER TABLE "Invitation" ADD COLUMN "personalMessage" TEXT;
