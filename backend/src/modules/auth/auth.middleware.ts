import type { AdminRoleCode } from '@prisma/client';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import { resolveAdminPermissions } from './auth.permissions';
import { verifySupabaseAccessToken } from './supabaseAuth';

function extractBearerToken(authorizationHeader?: string): string {
  if (!authorizationHeader) {
    throw new AppError('Authentication token is missing', 401);
  }

  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
    throw new AppError('Invalid authorization header format', 401);
  }

  return parts[1];
}

/**
 * Verifies a Supabase Auth access token and loads the corresponding active AdminUser.
 */
export const authenticateAdmin: RequestHandler = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req.headers.authorization);
    const identity = await verifySupabaseAccessToken(token);

    const adminRecord = await prisma.adminUser.findUnique({
      where: { supabaseAuthId: identity.supabaseAuthId },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    if (!adminRecord) {
      throw new AppError('Administrator account not found or unauthorized', 403);
    }

    if (!adminRecord.isActive) {
      throw new AppError('Administrator account is inactive', 403);
    }

    const dbPermissionCodes = adminRecord.role.rolePermissions.map(
      (rp) => rp.permission.code,
    );

    req.admin = {
      id: adminRecord.id,
      supabaseAuthId: adminRecord.supabaseAuthId,
      email: adminRecord.email,
      displayName: adminRecord.displayName,
      role: adminRecord.role.code,
      permissions: resolveAdminPermissions(adminRecord.role.code, dbPermissionCodes),
      isActive: adminRecord.isActive,
    };

    next();
  },
);

/**
 * Authorizes requests only when the authenticated admin holds one of `allowedRoles`.
 */
export function requireRoles(...allowedRoles: AdminRoleCode[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.admin) {
      next(new AppError('Authentication required', 401));
      return;
    }

    if (!allowedRoles.includes(req.admin.role)) {
      next(new AppError('Insufficient administrator role permissions', 403));
      return;
    }

    next();
  };
}

/**
 * Authorizes requests only when the authenticated admin holds all `requiredPermissions`.
 */
export function requirePermissions(...requiredPermissions: string[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.admin) {
      next(new AppError('Authentication required', 401));
      return;
    }

    if (req.admin.role === 'SUPER_ADMIN') {
      next();
      return;
    }

    const hasAll = requiredPermissions.every((permission) =>
      req.admin!.permissions.includes(permission),
    );

    if (!hasAll) {
      next(new AppError('Insufficient administrator permissions', 403));
      return;
    }

    next();
  };
}
