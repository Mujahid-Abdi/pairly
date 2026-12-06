import { AdminRoleCode } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  authenticateAdmin,
  requirePermissions,
  requireRoles,
} from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import { authenticateTelegramParticipant } from '../auth/telegramAuth.middleware';
import {
  approveCustomQuestionScoring,
  configureCustomQuestionScoring,
  createAssessment,
  createTemplate,
  deleteTemplate,
  getAssessmentById,
  getCustomQuestionScoring,
  getCustomQuestionScoringConfig,
  getCustomQuestionWeightConfig,
  getQuestionQuantitiesConfig,
  getTemplateById,
  listAssessments,
  listAssessmentsAdmin,
  listTemplates,
  regenerateAssessmentQuestions,
  updateCustomQuestionScoringConfig,
  updateCustomQuestionWeightConfig,
  updateQuestionQuantitiesConfig,
  useTemplate,
} from './assessment.controller';
import {
  cancelActiveAssessment,
  deleteParticipantAssessmentCopy,
  getAssessmentResults,
  getAssessmentSubmissionStatus,
  getOwnAssessmentAnswers,
  getPartnerRevealedAnswers,
  listActiveAnonymousChannels,
  requestAnonymousReport,
  submitAssessmentAnswers,
  updateAnswerVisibility,
} from './assessment.participation.controller';

export const assessmentRouter = Router();

// ============================================================================
// ADMINISTRATOR CONFIGURATION & MANAGEMENT ROUTES
// ============================================================================

/**
 * @openapi
 * /api/v1/assessments/config/question-quantities:
 *   get:
 *     summary: Get administrator-configured question quantities
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Configured question quantities
 *       503:
 *         description: Question quantity configuration missing
 */
assessmentRouter.get(
  '/config/question-quantities',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(getQuestionQuantitiesConfig),
);

/**
 * @openapi
 * /api/v1/assessments/config/question-quantities:
 *   put:
 *     summary: Configure available standard question quantities (SUPER_ADMIN / SETTINGS_MANAGE)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Question quantities updated
 */
assessmentRouter.put(
  '/config/question-quantities',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(updateQuestionQuantitiesConfig),
);

/**
 * @openapi
 * /api/v1/assessments/config/custom-question-weight:
 *   get:
 *     summary: Get administrator-configured default weight for custom questions
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Custom question default weight
 */
assessmentRouter.get(
  '/config/custom-question-weight',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(getCustomQuestionWeightConfig),
);

/**
 * @openapi
 * /api/v1/assessments/config/custom-question-weight:
 *   put:
 *     summary: Configure default weight for custom questions (SUPER_ADMIN / SETTINGS_MANAGE)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Default custom question weight updated
 */
assessmentRouter.put(
  '/config/custom-question-weight',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(updateCustomQuestionWeightConfig),
);

/**
 * @openapi
 * /api/v1/assessments/config/custom-question-scoring:
 *   get:
 *     summary: Retrieve administrator-configured scoring rules for custom questions (SCORING_ADMIN / SUPER_ADMIN)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Configured custom question individual and compatibility scoring rules
 *       503:
 *         description: Custom question scoring configuration missing
 */
assessmentRouter.get(
  '/config/custom-question-scoring',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SCORING_MANAGE),
  asyncHandler(getCustomQuestionScoringConfig),
);

/**
 * @openapi
 * /api/v1/assessments/config/custom-question-scoring:
 *   put:
 *     summary: Configure individual and compatibility scoring rules for custom questions (SCORING_ADMIN / SUPER_ADMIN)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Custom question scoring configuration updated
 */
assessmentRouter.put(
  '/config/custom-question-scoring',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SCORING_MANAGE),
  asyncHandler(updateCustomQuestionScoringConfig),
);

/**
 * @openapi
 * /api/v1/assessments/custom-questions/{customQuestionId}/scoring:
 *   get:
 *     summary: Retrieve configured individual and compatibility scoring rules for a specific custom question (SCORING_ADMIN / SUPER_ADMIN)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: customQuestionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Custom question scoring rules
 */
assessmentRouter.get(
  '/custom-questions/:customQuestionId/scoring',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SCORING_MANAGE),
  asyncHandler(getCustomQuestionScoring),
);

/**
 * @openapi
 * /api/v1/assessments/custom-questions/{customQuestionId}/scoring:
 *   put:
 *     summary: Configure individual and compatibility scoring rules for a specific custom question (SCORING_ADMIN / SUPER_ADMIN)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: customQuestionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Custom question scoring rules updated
 */
assessmentRouter.put(
  '/custom-questions/:customQuestionId/scoring',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SCORING_MANAGE),
  asyncHandler(configureCustomQuestionScoring),
);

/**
 * @openapi
 * /api/v1/assessments/custom-questions/{customQuestionId}/approve-scoring:
 *   post:
 *     summary: Validate complete scoring coverage for all options and approve a custom question (SCORING_ADMIN / SUPER_ADMIN)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: customQuestionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Custom question validated and approved
 *       400:
 *         description: Missing required individual or compatibility scoring rules
 */
assessmentRouter.post(
  '/custom-questions/:customQuestionId/approve-scoring',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.SCORING_MANAGE),
  asyncHandler(approveCustomQuestionScoring),
);

/**
 * @openapi
 * /api/v1/assessments/templates:
 *   get:
 *     summary: List saved custom-question templates for an owner
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of saved templates
 */
assessmentRouter.get(
  '/templates',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(listTemplates),
);

/**
 * @openapi
 * /api/v1/assessments/templates:
 *   post:
 *     summary: Save a new immutable custom-question template
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Template saved
 */
assessmentRouter.post(
  '/templates',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(createTemplate),
);

/**
 * @openapi
 * /api/v1/assessments/templates/{templateId}:
 *   get:
 *     summary: Retrieve a saved template (owner check enforced)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: templateId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Template details
 *       403:
 *         description: Template belongs to another user
 */
assessmentRouter.get(
  '/templates/:templateId',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(getTemplateById),
);

/**
 * @openapi
 * /api/v1/assessments/templates/{templateId}:
 *   delete:
 *     summary: Delete a saved template without deleting assessments created from it
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: templateId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Template deleted
 */
assessmentRouter.delete(
  '/templates/:templateId',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(deleteTemplate),
);

/**
 * @openapi
 * /api/v1/assessments/templates/{templateId}/use:
 *   post:
 *     summary: Create a new independent assessment from a saved template
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: templateId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       201:
 *         description: Independent DRAFT assessment created from template
 */
assessmentRouter.post(
  '/templates/:templateId/use',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(useTemplate),
);

/**
 * @openapi
 * /api/v1/assessments:
 *   get:
 *     summary: List assessments created by a user
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of assessments
 */
assessmentRouter.get(
  '/',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(listAssessments),
);

/**
 * @openapi
 * /api/v1/assessments:
 *   post:
 *     summary: Create a new independent DRAFT assessment with randomized standard questions
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: DRAFT assessment created
 */
assessmentRouter.post(
  '/',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(createAssessment),
);

// ============================================================================
// TELEGRAM PARTICIPANT ROUTES (Authenticated via Telegram Participant JWT)
// ============================================================================

/**
 * @openapi
 * /api/v1/assessments/{id}/answers:
 *   post:
 *     summary: Submit answers independently as an authenticated assessment participant
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Answers recorded and completion status updated
 *       400:
 *         description: Invalid question or option selection
 *       401:
 *         description: Participant authentication required
 *       403:
 *         description: Not a participant in this assessment or impersonation attempt
 *       409:
 *         description: Duplicate answer submission or assessment not active
 */
assessmentRouter.post(
  '/:id/regenerate',
  authenticateTelegramParticipant,
  asyncHandler(regenerateAssessmentQuestions),
);

assessmentRouter.post(
  '/:id/answers',
  authenticateTelegramParticipant,
  asyncHandler(submitAssessmentAnswers),
);

/**
 * @openapi
 * /api/v1/assessments/{id}/answers:
 *   get:
 *     summary: Retrieve the authenticated participant's own submitted answers
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Authenticated participant's own submitted answers
 *       401:
 *         description: Participant authentication required
 *       403:
 *         description: Not a participant in this assessment
 */
assessmentRouter.get(
  '/:id/answers',
  authenticateTelegramParticipant,
  asyncHandler(getOwnAssessmentAnswers),
);

/**
 * @openapi
 * /api/v1/assessments/{id}/submission-status:
 *   get:
 *     summary: Retrieve the authenticated participant's submission status
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Participant submission status
 */
assessmentRouter.get(
  '/:id/submission-status',
  authenticateTelegramParticipant,
  asyncHandler(getAssessmentSubmissionStatus),
);

/**
 * @openapi
 * /api/v1/assessments/{id}/results:
 *   get:
 *     summary: Retrieve persisted results for a COMPLETED assessment (participant only)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Individual, pairwise compatibility, and average individual scores (no private answers)
 *       409:
 *         description: Assessment is not yet COMPLETED
 */
assessmentRouter.get(
  '/:id/results',
  authenticateTelegramParticipant,
  asyncHandler(getAssessmentResults),
);

/**
 * @openapi
 * /api/v1/assessments/{id}/visibility:
 *   patch:
 *     summary: Independently reveal or hide the authenticated participant's own answers
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Participant answer visibility preference updated
 */
assessmentRouter.patch(
  '/:id/visibility',
  authenticateTelegramParticipant,
  asyncHandler(updateAnswerVisibility),
);

/**
 * @openapi
 * /api/v1/assessments/{id}/partner-answers:
 *   get:
 *     summary: Retrieve the other participant's answers only if COMPLETED and explicitly revealed
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Partner's explicitly revealed answers
 *       403:
 *         description: Partner answers remain private
 */
assessmentRouter.get(
  '/:id/partner-answers',
  authenticateTelegramParticipant,
  asyncHandler(getPartnerRevealedAnswers),
);

/**
 * @openapi
 * /api/v1/assessments/{id}:
 *   delete:
 *     summary: Delete the authenticated participant's copy of a COMPLETED, CANCELLED, or EXPIRED assessment
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Participant copy deleted while preserving the other participant's records
 *       409:
 *         description: ACTIVE or non-deletable assessment cannot be deleted
 */
assessmentRouter.delete(
  '/:id',
  authenticateTelegramParticipant,
  asyncHandler(deleteParticipantAssessmentCopy),
);

/**
 * @openapi
 * /api/v1/assessments/{id}/anonymous-report-requests:
 *   post:
 *     summary: Independently request anonymous publication for a COMPLETED assessment
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       201:
 *         description: Anonymous report request created with sanitized public preview
 */
assessmentRouter.get(
  '/anonymous-channels',
  authenticateTelegramParticipant,
  asyncHandler(listActiveAnonymousChannels),
);

/**
 * @openapi
 * /api/v1/assessments/{id}/cancel:
 *   post:
 *     summary: Cancel an ACTIVE assessment as a participant (no allowance refund after acceptance)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Assessment cancelled
 *       409:
 *         description: Assessment is not ACTIVE
 */
assessmentRouter.post(
  '/:id/cancel',
  authenticateTelegramParticipant,
  asyncHandler(cancelActiveAssessment),
);

assessmentRouter.post(
  '/:id/anonymous-report-requests',
  authenticateTelegramParticipant,
  asyncHandler(requestAnonymousReport),
);

/**
 * @openapi
 * /api/v1/assessments/{id}:
 *   get:
 *     summary: Retrieve an independent assessment by ID (SUPER_ADMIN / MODERATOR)
 *     tags:
 *       - Assessments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Assessment details with question snapshots
 */
assessmentRouter.get(
  '/admin/list',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(listAssessmentsAdmin),
);

assessmentRouter.get(
  '/:id',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(getAssessmentById),
);
