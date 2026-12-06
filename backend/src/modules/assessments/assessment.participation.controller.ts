import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { assessmentParticipationService } from './assessment.participation.service';
import {
  cancelActiveAssessmentBodySchema,
  participationAssessmentIdParamSchema,
  requestAnonymousReportBodySchema,
  submitAnswersBodySchema,
  updateVisibilityBodySchema,
} from './assessment.participation.validation';

function requireParticipantActor(req: Request) {
  if (!req.participantUser) {
    throw new AppError('Telegram participant authentication required', 401);
  }
  return req.participantUser;
}

/**
 * Rejects any client attempt to supply `userId` or `telegramId` in query or body
 * so caller identity is derived strictly from the signed authentication token.
 */
function assertNoIdentityOverride(req: Request): void {
  const body =
    req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : {};
  const query =
    req.query && typeof req.query === 'object'
      ? (req.query as Record<string, unknown>)
      : {};

  if (
    'userId' in body ||
    'telegramId' in body ||
    'userId' in query ||
    'telegramId' in query
  ) {
    throw new AppError(
      'Caller identity cannot be overridden via request parameters or body',
      403,
    );
  }
}

export async function submitAssessmentAnswers(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const { answers } = submitAnswersBodySchema.parse(req.body);
  const submission = await assessmentParticipationService.submitAnswers({
    assessmentId: id,
    userId: actor.id,
    answers,
  });
  res.status(200).json({ status: 'ok', data: { submission } });
}

export async function getOwnAssessmentAnswers(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const answers = await assessmentParticipationService.getOwnAnswers(
    id,
    actor.id,
  );
  res.status(200).json({ status: 'ok', data: { answers } });
}

export async function getAssessmentSubmissionStatus(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const status =
    await assessmentParticipationService.getParticipantSubmissionStatus(
      id,
      actor.id,
    );
  res.status(200).json({ status: 'ok', data: { submissionStatus: status } });
}

export async function getAssessmentResults(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const result = await assessmentParticipationService.getAssessmentResults(
    id,
    actor.id,
  );
  res.status(200).json({ status: 'ok', data: { result } });
}

export async function updateAnswerVisibility(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const { shareAnswersWithPartner } = updateVisibilityBodySchema.parse(req.body);
  const visibility =
    await assessmentParticipationService.updateAnswerVisibilityPreference(
      id,
      actor.id,
      shareAnswersWithPartner,
    );
  res.status(200).json({ status: 'ok', data: { visibility } });
}

export async function getPartnerRevealedAnswers(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const partnerAnswers =
    await assessmentParticipationService.getPartnerRevealedAnswers(id, actor.id);
  res.status(200).json({ status: 'ok', data: partnerAnswers });
}

export async function deleteParticipantAssessmentCopy(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const deletion =
    await assessmentParticipationService.deleteParticipantAssessmentCopy(
      id,
      actor.id,
    );
  res.status(200).json({ status: 'ok', data: { deletion } });
}

export async function requestAnonymousReport(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const parsed = requestAnonymousReportBodySchema.parse(req.body ?? {});
  const reportRequest =
    await assessmentParticipationService.requestAnonymousReport({
      assessmentId: id,
      userId: actor.id,
      ...(parsed.channelId ? { channelId: parsed.channelId } : {}),
    });
  res.status(201).json({ status: 'ok', data: { reportRequest } });
}

export async function cancelActiveAssessment(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  assertNoIdentityOverride(req);
  const { id } = participationAssessmentIdParamSchema.parse(req.params);
  const body = cancelActiveAssessmentBodySchema.parse(req.body ?? {});
  const cancellation =
    await assessmentParticipationService.cancelActiveAssessment(
      id,
      actor.id,
      body.reason,
    );
  res.status(200).json({ status: 'ok', data: { cancellation } });
}

export async function listActiveAnonymousChannels(
  req: Request,
  res: Response,
): Promise<void> {
  requireParticipantActor(req);
  const channels =
    await assessmentParticipationService.listActiveAnonymousChannels();
  res.status(200).json({ status: 'ok', data: { channels } });
}
