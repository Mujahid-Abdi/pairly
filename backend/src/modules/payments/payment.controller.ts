import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { paymentService } from './payment.service';
import {
  approveSubmissionSchema,
  createPaymentMethodSchema,
  createPurchaseSchema,
  duplicateFlagIdParamSchema,
  listAdminSubmissionsQuerySchema,
  listDuplicateFlagsQuerySchema,
  paymentMethodIdParamSchema,
  rejectSubmissionSchema,
  resolveDuplicateFlagSchema,
  submissionIdParamSchema,
  submitPaymentProofSchema,
  updateInternalNoteSchema,
  updatePaymentMethodSchema,
} from './payment.validation';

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

export async function listActivePaymentMethods(
  req: Request,
  res: Response,
): Promise<void> {
  requireParticipantActor(req);
  const paymentMethods = await paymentService.listActivePaymentMethods();
  res.status(200).json({ status: 'ok', data: { paymentMethods } });
}

export async function listAllPaymentMethodsAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const paymentMethods = await paymentService.listAllPaymentMethodsAdmin(actor);
  res.status(200).json({ status: 'ok', data: { paymentMethods } });
}

export async function createPaymentMethod(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const body = createPaymentMethodSchema.parse(req.body);
  const data = await paymentService.createPaymentMethod(actor, body, req.ip);
  res.status(201).json({ status: 'ok', data });
}

export async function updatePaymentMethod(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { paymentMethodId } = paymentMethodIdParamSchema.parse(req.params);
  const body = updatePaymentMethodSchema.parse(req.body);
  const data = await paymentService.updatePaymentMethod(
    actor,
    paymentMethodId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function createPurchase(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const { packageId } = createPurchaseSchema.parse(req.body);
  const data = await paymentService.createPurchase(actor.id, packageId);
  res.status(201).json({ status: 'ok', data });
}

export async function listMyPurchases(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const purchases = await paymentService.listUserPurchases(actor.id);
  res.status(200).json({ status: 'ok', data: { purchases } });
}

export async function submitPaymentProof(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const body = submitPaymentProofSchema.parse(req.body);
  const data = await paymentService.submitPaymentProof(actor.id, body);
  res.status(201).json({ status: 'ok', data });
}

export async function listAdminSubmissions(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const query = listAdminSubmissionsQuerySchema.parse(req.query);
  const submissions = await paymentService.listAdminSubmissions(actor, query);
  res.status(200).json({ status: 'ok', data: { submissions } });
}

export async function getAdminSubmissionProof(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { submissionId } = submissionIdParamSchema.parse(req.params);
  const proof = await paymentService.getAdminSubmissionProof(actor, submissionId);

  if (proof.kind === 'file') {
    res.setHeader('Content-Type', proof.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${proof.fileName}"`,
    );
    res.status(200).send(proof.buffer);
    return;
  }

  res.status(200).json({
    status: 'ok',
    data: {
      proofType: 'telegram_file_id',
      telegramFileId: proof.telegramFileId,
    },
  });
}

export async function updateSubmissionInternalNote(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { submissionId } = submissionIdParamSchema.parse(req.params);
  const { internalVerificationNote } = updateInternalNoteSchema.parse(req.body);
  const data = await paymentService.updateInternalVerificationNote(
    actor,
    submissionId,
    internalVerificationNote,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function approvePaymentSubmission(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { submissionId } = submissionIdParamSchema.parse(req.params);
  const body = approveSubmissionSchema.parse(req.body ?? {});
  const data = await paymentService.approveSubmission(
    actor,
    submissionId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function rejectPaymentSubmission(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { submissionId } = submissionIdParamSchema.parse(req.params);
  const body = rejectSubmissionSchema.parse(req.body);
  const data = await paymentService.rejectSubmission(
    actor,
    submissionId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function listDuplicateFlags(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { status } = listDuplicateFlagsQuerySchema.parse(req.query);
  const duplicateFlags = await paymentService.listDuplicateFlags(actor, status);
  res.status(200).json({ status: 'ok', data: { duplicateFlags } });
}

export async function resolveDuplicateFlag(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { flagId } = duplicateFlagIdParamSchema.parse(req.params);
  const body = resolveDuplicateFlagSchema.parse(req.body);
  const data = await paymentService.resolveDuplicateFlag(
    actor,
    flagId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}
