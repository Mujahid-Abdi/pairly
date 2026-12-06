import { AdminRoleCode } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  schedulerService,
  type ScheduledJobName,
} from '../../jobs/scheduler.service';
import { AppError } from '../../utils/AppError';
import { adminService } from './admin.service';
import {
  adminIdParamSchema,
  createAdminSchema,
  updateAdminRoleSchema,
} from './admin.validation';

export async function listAdmins(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const admins = await adminService.listAdmins(req.admin);
  res.status(200).json({ status: 'ok', data: { admins } });
}

export async function getAdminById(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { id } = adminIdParamSchema.parse(req.params);
  const admin = await adminService.getAdminById(req.admin, id);
  res.status(200).json({ status: 'ok', data: { admin } });
}

export async function createAdmin(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const input = createAdminSchema.parse(req.body);
  const admin = await adminService.createAdmin(req.admin, input, req.ip);
  res.status(201).json({ status: 'ok', data: { admin } });
}

export async function updateAdminRole(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { id } = adminIdParamSchema.parse(req.params);
  const input = updateAdminRoleSchema.parse(req.body);
  const admin = await adminService.updateAdminRole(req.admin, id, input, req.ip);
  res.status(200).json({ status: 'ok', data: { admin } });
}

const updateScheduleConfigSchema = z
  .object({
    invitationReminderHoursBeforeExpiry: z.number().int().min(1).max(720),
    assessmentReminderHoursBeforeExpiry: z.number().int().min(1).max(720),
    packageExpiryWarningHours: z.number().int().min(1).max(720),
    assessmentCompletionTimeoutHours: z.number().int().min(1).max(8760),
  })
  .strict();

export async function listAuditLogs(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  const auditLogs = await adminService.listAuditLogs(req.admin);
  res.status(200).json({ status: 'ok', data: { auditLogs } });
}

export async function getScheduleSettings(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  const data = await schedulerService.getReminderAndTimeoutConfig();
  res.status(200).json({ status: 'ok', data });
}

export async function updateScheduleSettings(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  const body = updateScheduleConfigSchema.parse(req.body);
  const data = await schedulerService.updateReminderAndTimeoutConfig(
    req.admin,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function getScheduledJobsStatus(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin || req.admin.role !== AdminRoleCode.SUPER_ADMIN) {
    throw new AppError('Requires SUPER_ADMIN role', 403);
  }
  const jobs = schedulerService.getJobStatuses();
  res.status(200).json({ status: 'ok', data: { jobs } });
}

export async function runScheduledJobNow(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin || req.admin.role !== AdminRoleCode.SUPER_ADMIN) {
    throw new AppError('Requires SUPER_ADMIN role', 403);
  }
  const { jobName } = z
    .object({
      jobName: z.enum([
        'monthly-allowances-and-packages',
        'invitations-expiry-and-reminders',
        'assessments-timeout-and-reminders',
        'notification-delivery-retries',
      ]),
    })
    .parse(req.params);

  const summary = await schedulerService.runJobByName(
    jobName as ScheduledJobName,
  );
  res.status(200).json({ status: 'ok', data: summary });
}

export async function removeAdmin(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { id } = adminIdParamSchema.parse(req.params);
  const admin = await adminService.removeAdmin(req.admin, id, req.ip);
  res.status(200).json({ status: 'ok', data: { admin } });
}
