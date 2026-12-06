import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { packageService } from './package.service';
import {
  createPackageSchema,
  manualAssignPackageSchema,
  packageIdParamSchema,
  updatePackageSchema,
  updatePackageStatusSchema,
} from './package.validation';

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

function requireParticipantActor(req: Request) {
  if (!req.participantUser) {
    throw new AppError('Participant authentication required', 401);
  }
  return req.participantUser;
}

export async function listActivePackages(
  req: Request,
  res: Response,
): Promise<void> {
  requireParticipantActor(req);
  const packages = await packageService.listActivePackages();
  res.status(200).json({
    status: 'ok',
    data: {
      currency: 'ETB',
      noRefundPolicy:
        'All package purchases are priced in ETB and are non-refundable once payment is verified and activated.',
      packages,
    },
  });
}

export async function getMyPackages(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const packages = await packageService.getParticipantPackages(actor.id);
  res.status(200).json({ status: 'ok', data: { packages } });
}

export async function listAllPackagesAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const packages = await packageService.listAllPackagesAdmin(actor);
  res.status(200).json({ status: 'ok', data: { packages } });
}

export async function listAdminPackagePurchases(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const purchases = await packageService.listAdminPackagePurchases(actor);
  res.status(200).json({ status: 'ok', data: { purchases } });
}

export async function createPackage(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const body = createPackageSchema.parse(req.body);
  const data = await packageService.createPackage(actor, body, req.ip);
  res.status(201).json({ status: 'ok', data });
}

export async function updatePackage(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { packageId } = packageIdParamSchema.parse(req.params);
  const body = updatePackageSchema.parse(req.body);
  const data = await packageService.updatePackage(
    actor,
    packageId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function updatePackageStatus(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { packageId } = packageIdParamSchema.parse(req.params);
  const { isActive } = updatePackageStatusSchema.parse(req.body);
  const data = await packageService.setPackageActiveStatus(
    actor,
    packageId,
    isActive,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function manuallyAssignPackage(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const body = manualAssignPackageSchema.parse(req.body);
  const data = await packageService.manuallyAssignPackage(actor, body, req.ip);
  res.status(201).json({ status: 'ok', data });
}
