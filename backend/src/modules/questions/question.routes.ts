import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { authenticateAdmin, requirePermissions } from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import { authenticateTelegramParticipant } from '../auth/telegramAuth.middleware';
import {
  addAnswerOption,
  createAnswerOptionTranslation,
  createCategory,
  createQuestion,
  createQuestionApplicability,
  createQuestionTranslation,
  deleteQuestion,
  getQuestionApplicabilities,
  getQuestionById,
  listCategoriesAdmin,
  listLanguagesAdmin,
  listPublicCategories,
  listPublicLanguages,
  listQuestions,
  listReligionCombinations,
  removeAnswerOption,
  setLanguageActivation,
  setQuestionActivation,
  setQuestionTranslationActivation,
  updateAnswerOption,
  updateAnswerOptionTranslation,
  updateCategory,
  updateQuestion,
  updateQuestionApplicability,
  updateQuestionTranslation,
  updateReligionCombination,
} from './question.controller';

export const questionRouter = Router();

// Participant active question categories & languages (for Telegram / app assessment creation)
questionRouter.get(
  '/public/categories',
  authenticateTelegramParticipant,
  asyncHandler(listPublicCategories),
);
questionRouter.get(
  '/public/languages',
  authenticateTelegramParticipant,
  asyncHandler(listPublicLanguages),
);

questionRouter.use(authenticateAdmin);
questionRouter.use(requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE));

questionRouter.get('/languages', asyncHandler(listLanguagesAdmin));
questionRouter.patch('/languages/:language', asyncHandler(setLanguageActivation));
questionRouter.get('/categories', asyncHandler(listCategoriesAdmin));
questionRouter.post('/categories', asyncHandler(createCategory));
questionRouter.patch('/categories/:categoryId', asyncHandler(updateCategory));

/**
 * @openapi
 * /api/v1/questions/religion-combinations:
 *   get:
 *     summary: List religion combinations and configured question proportions
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of religion combinations
 *       401:
 *         description: Missing or invalid token
 *       403:
 *         description: Insufficient permissions
 */
questionRouter.get('/religion-combinations', asyncHandler(listReligionCombinations));

/**
 * @openapi
 * /api/v1/questions/religion-combinations/{code}:
 *   patch:
 *     summary: Update question proportion or active status for a religion combination
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *           enum: [MUSLIM_MUSLIM, CHRISTIAN_CHRISTIAN, MUSLIM_CHRISTIAN]
 *     responses:
 *       200:
 *         description: Religion combination updated
 */
questionRouter.patch('/religion-combinations/:code', asyncHandler(updateReligionCombination));

/**
 * @openapi
 * /api/v1/questions:
 *   get:
 *     summary: List standard questions with translations, answer options, and applicability
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of questions
 */
questionRouter.get('/', asyncHandler(listQuestions));

/**
 * @openapi
 * /api/v1/questions:
 *   post:
 *     summary: Create a standard question with translations and optional options/applicability
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Question created
 */
questionRouter.post('/', asyncHandler(createQuestion));

/**
 * @openapi
 * /api/v1/questions/{id}:
 *   get:
 *     summary: Retrieve a standard question by ID
 *     tags:
 *       - Questions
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
 *         description: Question details
 *       404:
 *         description: Question not found
 */
questionRouter.get('/:id', asyncHandler(getQuestionById));

/**
 * @openapi
 * /api/v1/questions/{id}:
 *   patch:
 *     summary: Update standard question metadata
 *     tags:
 *       - Questions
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
 *         description: Question updated
 */
questionRouter.patch('/:id', asyncHandler(updateQuestion));

questionRouter.delete('/:id', asyncHandler(deleteQuestion));

/**
 * @openapi
 * /api/v1/questions/{id}/activation:
 *   patch:
 *     summary: Activate or deactivate a standard question
 *     tags:
 *       - Questions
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
 *         description: Question activation updated
 */
questionRouter.patch('/:id/activation', asyncHandler(setQuestionActivation));

/**
 * @openapi
 * /api/v1/questions/{id}/translations:
 *   post:
 *     summary: Add a translation to a standard question
 *     tags:
 *       - Questions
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
 *         description: Translation created
 *       409:
 *         description: Duplicate language translation
 */
questionRouter.post('/:id/translations', asyncHandler(createQuestionTranslation));

/**
 * @openapi
 * /api/v1/questions/{id}/translations/{language}:
 *   patch:
 *     summary: Update a question translation for a specific language
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: language
 *         required: true
 *         schema:
 *           type: string
 *           enum: [ENGLISH, AFAN_OROMO, AMHARIC]
 *     responses:
 *       200:
 *         description: Translation updated
 */
questionRouter.patch(
  '/:id/translations/:language',
  asyncHandler(updateQuestionTranslation),
);

questionRouter.patch(
  '/:id/translations/:language/activation',
  asyncHandler(setQuestionTranslationActivation),
);

/**
 * @openapi
 * /api/v1/questions/{id}/options:
 *   post:
 *     summary: Add an answer option to a standard question
 *     tags:
 *       - Questions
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
 *         description: Answer option created
 */
questionRouter.post('/:id/options', asyncHandler(addAnswerOption));

/**
 * @openapi
 * /api/v1/questions/{id}/options/{optionId}:
 *   patch:
 *     summary: Update an answer option
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: optionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Answer option updated
 */
questionRouter.patch('/:id/options/:optionId', asyncHandler(updateAnswerOption));

/**
 * @openapi
 * /api/v1/questions/{id}/options/{optionId}:
 *   delete:
 *     summary: Remove an unreferenced answer option (rejects if referenced by assessments or scoring)
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: optionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Answer option deleted
 *       409:
 *         description: Answer option is referenced and cannot be deleted
 */
questionRouter.delete('/:id/options/:optionId', asyncHandler(removeAnswerOption));

/**
 * @openapi
 * /api/v1/questions/{id}/options/{optionId}/translations:
 *   post:
 *     summary: Add a translation to an answer option
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: optionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       201:
 *         description: Answer option translation created
 *       409:
 *         description: Duplicate language translation
 */
questionRouter.post(
  '/:id/options/:optionId/translations',
  asyncHandler(createAnswerOptionTranslation),
);

/**
 * @openapi
 * /api/v1/questions/{id}/options/{optionId}/translations/{language}:
 *   patch:
 *     summary: Update an answer option translation for a specific language
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: optionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: language
 *         required: true
 *         schema:
 *           type: string
 *           enum: [ENGLISH, AFAN_OROMO, AMHARIC]
 *     responses:
 *       200:
 *         description: Answer option translation updated
 */
questionRouter.patch(
  '/:id/options/:optionId/translations/:language',
  asyncHandler(updateAnswerOptionTranslation),
);

/**
 * @openapi
 * /api/v1/questions/{id}/applicability:
 *   get:
 *     summary: Retrieve religion applicability configuration for a question
 *     tags:
 *       - Questions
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
 *         description: Question applicability records
 */
questionRouter.get('/:id/applicability', asyncHandler(getQuestionApplicabilities));

/**
 * @openapi
 * /api/v1/questions/{id}/applicability:
 *   post:
 *     summary: Configure applicability for a religion combination on a question
 *     tags:
 *       - Questions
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
 *         description: Question applicability created
 *       409:
 *         description: Duplicate applicability record
 */
questionRouter.post(
  '/:id/applicability',
  asyncHandler(createQuestionApplicability),
);

/**
 * @openapi
 * /api/v1/questions/{id}/applicability/{combinationCode}:
 *   patch:
 *     summary: Update applicability or proportion weight for a religion combination on a question
 *     tags:
 *       - Questions
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: combinationCode
 *         required: true
 *         schema:
 *           type: string
 *           enum: [MUSLIM_MUSLIM, CHRISTIAN_CHRISTIAN, MUSLIM_CHRISTIAN]
 *     responses:
 *       200:
 *         description: Question applicability updated
 */
questionRouter.patch(
  '/:id/applicability/:combinationCode',
  asyncHandler(updateQuestionApplicability),
);
