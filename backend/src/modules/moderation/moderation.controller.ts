import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { moderationService } from './moderation.service';
import {
  blockUserBodySchema,
  createProhibitedTermSchema,
  createReportBodySchema,
  customQuestionIdParamSchema,
  listAdminReportsQuerySchema,
  listCustomQuestionsQuerySchema,
  moderateUserAccountSchema,
  reportIdParamSchema,
  reviewCustomQuestionSchema,
  termIdParamSchema,
  updateAdminReportSchema,
  updateProhibitedTermSchema,
  userIdParamSchema,
} from './moderation.validation';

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

export async function createParticipantReport(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const body = createReportBodySchema.parse(req.body);
  const data = await moderationService.createUserReport(actor.id, body);
  res.status(201).json({ status: 'ok', data });
}

export async function blockUserParticipant(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const body = blockUserBodySchema.parse(req.body);
  const data = await moderationService.blockUser(actor.id, body);
  res.status(200).json({ status: 'ok', data });
}

export async function unblockUserParticipant(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const body = blockUserBodySchema.parse(req.body);
  const data = await moderationService.unblockUser(actor.id, body);
  res.status(200).json({ status: 'ok', data });
}

export async function listBlockedUsersParticipant(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const blockedUsers = await moderationService.listBlockedUsers(actor.id);
  res.status(200).json({ status: 'ok', data: { blockedUsers } });
}

export async function listProhibitedTerms(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const terms = await moderationService.listProhibitedTerms(actor);
  res.status(200).json({ status: 'ok', data: { terms } });
}

export async function createProhibitedTerm(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const body = createProhibitedTermSchema.parse(req.body);
  const data = await moderationService.createProhibitedTerm(
    actor,
    body,
    req.ip,
  );
  res.status(201).json({ status: 'ok', data });
}

export async function updateProhibitedTerm(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { termId } = termIdParamSchema.parse(req.params);
  const body = updateProhibitedTermSchema.parse(req.body);
  const data = await moderationService.updateProhibitedTerm(
    actor,
    termId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function deleteProhibitedTerm(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { termId } = termIdParamSchema.parse(req.params);
  const data = await moderationService.deleteProhibitedTerm(
    actor,
    termId,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function listReportsAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const query = listAdminReportsQuerySchema.parse(req.query);
  const reports = await moderationService.listReportsAdmin(actor, query);
  res.status(200).json({ status: 'ok', data: { reports } });
}

export async function updateReportAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { reportId } = reportIdParamSchema.parse(req.params);
  const body = updateAdminReportSchema.parse(req.body);
  const data = await moderationService.updateReportAdmin(
    actor,
    reportId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function listCustomQuestionsModerationAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const query = listCustomQuestionsQuerySchema.parse(req.query);
  const customQuestions = await moderationService.listCustomQuestionsAdmin(
    actor,
    query.status,
  );
  res.status(200).json({ status: 'ok', data: { customQuestions } });
}

export async function reviewCustomQuestionAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { customQuestionId } = customQuestionIdParamSchema.parse(req.params);
  const body = reviewCustomQuestionSchema.parse(req.body);
  const data = await moderationService.reviewCustomQuestion(
    actor,
    customQuestionId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function moderateUserAccountAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { userId } = userIdParamSchema.parse(req.params);
  const body = moderateUserAccountSchema.parse(req.body);
  const data = await moderationService.moderateUserAccount(
    actor,
    userId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}
