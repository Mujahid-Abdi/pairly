import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { languageSettingsService } from './languageSettings.service';
import { questionService } from './question.service';
import {
  categoryIdParamSchema,
  createAnswerOptionSchema,
  createAnswerOptionTranslationSchema,
  createQuestionApplicabilitySchema,
  createQuestionCategorySchema,
  createQuestionSchema,
  createQuestionTranslationSchema,
  languageParamSchema,
  listQuestionsQuerySchema,
  questionApplicabilityParamSchema,
  questionIdParamSchema,
  questionLanguageParamSchema,
  questionOptionLanguageParamSchema,
  questionOptionParamSchema,
  religionCombinationCodeParamSchema,
  setLanguageActivationSchema,
  setQuestionActivationSchema,
  setTranslationActivationSchema,
  updateAnswerOptionSchema,
  updateAnswerOptionTranslationSchema,
  updateQuestionApplicabilitySchema,
  updateQuestionCategorySchema,
  updateQuestionSchema,
  updateQuestionTranslationSchema,
  updateReligionCombinationSchema,
} from './question.validation';

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

export async function createQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const input = createQuestionSchema.parse(req.body);
  const question = await questionService.createQuestion(actor, input, req.ip);
  res.status(201).json({ status: 'ok', data: { question } });
}

export async function listQuestions(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const filter = listQuestionsQuerySchema.parse(req.query);
  const questions = await questionService.listQuestions(actor, filter);
  res.status(200).json({ status: 'ok', data: { questions } });
}

export async function getQuestionById(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = questionIdParamSchema.parse(req.params);
  const question = await questionService.getQuestionById(actor, id);
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function updateQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = questionIdParamSchema.parse(req.params);
  const input = updateQuestionSchema.parse(req.body);
  const question = await questionService.updateQuestion(actor, id, input, req.ip);
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function setQuestionActivation(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = questionIdParamSchema.parse(req.params);
  const { isActive } = setQuestionActivationSchema.parse(req.body);
  const question = await questionService.setQuestionActivation(
    actor,
    id,
    isActive,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function deleteQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = questionIdParamSchema.parse(req.params);
  const result = await questionService.deleteOrArchiveQuestion(actor, id, req.ip);
  res.status(200).json({ status: 'ok', data: result });
}

export async function setQuestionTranslationActivation(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id, language } = questionLanguageParamSchema.parse(req.params);
  const { isActive } = setTranslationActivationSchema.parse(req.body);
  const translation = await questionService.setQuestionTranslationActivation(
    actor,
    id,
    language,
    isActive,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { translation } });
}

export async function createQuestionTranslation(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = questionIdParamSchema.parse(req.params);
  const input = createQuestionTranslationSchema.parse(req.body);
  const translation = await questionService.createQuestionTranslation(
    actor,
    id,
    input,
    req.ip,
  );
  res.status(201).json({ status: 'ok', data: { translation } });
}

export async function updateQuestionTranslation(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id, language } = questionLanguageParamSchema.parse(req.params);
  const input = updateQuestionTranslationSchema.parse(req.body);
  const translation = await questionService.updateQuestionTranslation(
    actor,
    id,
    language,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { translation } });
}

export async function addAnswerOption(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = questionIdParamSchema.parse(req.params);
  const input = createAnswerOptionSchema.parse(req.body);
  const option = await questionService.addAnswerOption(actor, id, input, req.ip);
  res.status(201).json({ status: 'ok', data: { option } });
}

export async function updateAnswerOption(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id, optionId } = questionOptionParamSchema.parse(req.params);
  const input = updateAnswerOptionSchema.parse(req.body);
  const option = await questionService.updateAnswerOption(
    actor,
    id,
    optionId,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { option } });
}

export async function removeAnswerOption(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id, optionId } = questionOptionParamSchema.parse(req.params);
  const result = await questionService.removeAnswerOption(
    actor,
    id,
    optionId,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: result });
}

export async function createAnswerOptionTranslation(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id, optionId } = questionOptionParamSchema.parse(req.params);
  const input = createAnswerOptionTranslationSchema.parse(req.body);
  const translation = await questionService.createAnswerOptionTranslation(
    actor,
    id,
    optionId,
    input,
    req.ip,
  );
  res.status(201).json({ status: 'ok', data: { translation } });
}

export async function updateAnswerOptionTranslation(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id, optionId, language } = questionOptionLanguageParamSchema.parse(
    req.params,
  );
  const input = updateAnswerOptionTranslationSchema.parse(req.body);
  const translation = await questionService.updateAnswerOptionTranslation(
    actor,
    id,
    optionId,
    language,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { translation } });
}

export async function listReligionCombinations(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const combinations = await questionService.listReligionCombinations(actor);
  res.status(200).json({ status: 'ok', data: { combinations } });
}

export async function updateReligionCombination(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { code } = religionCombinationCodeParamSchema.parse(req.params);
  const input = updateReligionCombinationSchema.parse(req.body);
  const combination = await questionService.updateReligionCombination(
    actor,
    code,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { combination } });
}

export async function getQuestionApplicabilities(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = questionIdParamSchema.parse(req.params);
  const applicabilities = await questionService.getQuestionApplicabilities(actor, id);
  res.status(200).json({ status: 'ok', data: { applicabilities } });
}

export async function createQuestionApplicability(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = questionIdParamSchema.parse(req.params);
  const input = createQuestionApplicabilitySchema.parse(req.body);
  const applicability = await questionService.createQuestionApplicability(
    actor,
    id,
    input,
    req.ip,
  );
  res.status(201).json({ status: 'ok', data: { applicability } });
}

export async function updateQuestionApplicability(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id, combinationCode } = questionApplicabilityParamSchema.parse(
    req.params,
  );
  const input = updateQuestionApplicabilitySchema.parse(req.body);
  const applicability = await questionService.updateQuestionApplicability(
    actor,
    id,
    combinationCode,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { applicability } });
}

export async function listPublicCategories(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.participantUser) {
    throw new AppError('Telegram participant authentication required', 401);
  }
  const categories = await questionService.listCategories(false);
  res.status(200).json({ status: 'ok', data: { categories } });
}

export async function listCategoriesAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const categories = await questionService.listCategories(true);
  res.status(200).json({ status: 'ok', data: { categories } });
}

export async function createCategory(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const input = createQuestionCategorySchema.parse(req.body);
  const category = await questionService.createCategory(actor, input, req.ip);
  res.status(201).json({ status: 'ok', data: { category } });
}

export async function updateCategory(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { categoryId } = categoryIdParamSchema.parse(req.params);
  const input = updateQuestionCategorySchema.parse(req.body);
  const category = await questionService.updateCategory(
    actor,
    categoryId,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { category } });
}

export async function listPublicLanguages(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.participantUser) {
    throw new AppError('Telegram participant authentication required', 401);
  }
  const languages = await languageSettingsService.listLanguageAvailability();
  res.status(200).json({ status: 'ok', data: { languages } });
}

export async function listLanguagesAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const languages = await languageSettingsService.listLanguageAvailability();
  res.status(200).json({ status: 'ok', data: { languages } });
}

export async function setLanguageActivation(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { language } = languageParamSchema.parse(req.params);
  const { isActive } = setLanguageActivationSchema.parse(req.body);
  const languages = await languageSettingsService.setLanguageActivation(
    actor,
    language,
    isActive,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { languages } });
}
