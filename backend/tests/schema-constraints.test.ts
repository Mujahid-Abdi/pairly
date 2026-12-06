import fs from 'fs';
import path from 'path';
import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';

const modelsByName = new Map(
  Prisma.dmmf.datamodel.models.map((model) => [model.name, model]),
);

const enumsByName = new Map(
  Prisma.dmmf.datamodel.enums.map((en) => [en.name, en]),
);

function getField(modelName: string, fieldName: string) {
  const model = modelsByName.get(modelName);
  expect(model, `Model ${modelName} should exist`).toBeDefined();
  const field = model!.fields.find((f) => f.name === fieldName);
  expect(field, `Field ${modelName}.${fieldName} should exist`).toBeDefined();
  return field!;
}

function hasUniqueIndex(modelName: string, fields: string[]): boolean {
  const model = modelsByName.get(modelName);
  expect(model, `Model ${modelName} should exist`).toBeDefined();
  return model!.uniqueIndexes.some(
    (idx) =>
      idx.fields.length === fields.length &&
      idx.fields.every((field, i) => field === fields[i]),
  );
}

describe('Prisma schema relational integrity and constraints', () => {
  it('preserves agreed core enums', () => {
    expect(enumsByName.get('Language')?.values.map((v) => v.name)).toEqual([
      'ENGLISH',
      'AFAN_OROMO',
      'AMHARIC',
    ]);
    expect(enumsByName.get('Religion')?.values.map((v) => v.name)).toEqual([
      'MUSLIM',
      'CHRISTIAN',
    ]);
    expect(enumsByName.get('Gender')?.values.map((v) => v.name)).toEqual([
      'MALE',
      'FEMALE',
    ]);
    expect(enumsByName.get('AdminRoleCode')?.values.map((v) => v.name)).toEqual([
      'SUPER_ADMIN',
      'QUESTION_ADMIN',
      'SCORING_ADMIN',
      'MODERATOR',
      'PAYMENT_ADMIN',
    ]);
    expect(enumsByName.get('Currency')?.values.map((v) => v.name)).toEqual(['ETB']);
  });

  it('does not store password fields on AdminUser and links via supabaseAuthId', () => {
    const adminModel = modelsByName.get('AdminUser');
    expect(adminModel).toBeDefined();
    const fieldNames = adminModel!.fields.map((f) => f.name.toLowerCase());
    expect(fieldNames).toContain('supabaseauthid');
    expect(fieldNames.some((n) => n.includes('password'))).toBe(false);
  });

  it('enforces compound foreign keys so AssessmentAnswer participant and question share assessmentId', () => {
    expect(hasUniqueIndex('AssessmentParticipant', ['assessmentId', 'id'])).toBe(true);
    expect(hasUniqueIndex('AssessmentQuestion', ['assessmentId', 'id'])).toBe(true);

    const answerParticipant = getField('AssessmentAnswer', 'participant');
    expect(answerParticipant.relationFromFields).toEqual(['assessmentId', 'participantId']);
    expect(answerParticipant.relationToFields).toEqual(['assessmentId', 'id']);

    const answerQuestion = getField('AssessmentAnswer', 'assessmentQuestion');
    expect(answerQuestion.relationFromFields).toEqual(['assessmentId', 'assessmentQuestionId']);
    expect(answerQuestion.relationToFields).toEqual(['assessmentId', 'id']);

    expect(hasUniqueIndex('AssessmentAnswer', ['participantId', 'assessmentQuestionId'])).toBe(true);
  });

  it('enforces compound foreign keys for AssessmentResult, AnswerVisibilityPreference, and AnonymousReport models', () => {
    const resultA = getField('AssessmentResult', 'participantA');
    expect(resultA.relationFromFields).toEqual(['assessmentId', 'participantAId']);
    expect(resultA.relationToFields).toEqual(['assessmentId', 'id']);

    const resultB = getField('AssessmentResult', 'participantB');
    expect(resultB.relationFromFields).toEqual(['assessmentId', 'participantBId']);
    expect(resultB.relationToFields).toEqual(['assessmentId', 'id']);

    const visibilityParticipant = getField('AnswerVisibilityPreference', 'participant');
    expect(visibilityParticipant.relationFromFields).toEqual(['assessmentId', 'participantId']);
    expect(visibilityParticipant.relationToFields).toEqual(['assessmentId', 'id']);

    const reportReqParticipant = getField('AnonymousReportRequest', 'requestedByParticipant');
    expect(reportReqParticipant.relationFromFields).toEqual([
      'assessmentId',
      'requestedByParticipantId',
    ]);
    expect(reportReqParticipant.relationToFields).toEqual(['assessmentId', 'id']);

    const consentParticipant = getField('AnonymousReportConsent', 'participant');
    expect(consentParticipant.relationFromFields).toEqual(['assessmentId', 'participantId']);
    expect(consentParticipant.relationToFields).toEqual(['assessmentId', 'id']);
  });

  it('enforces compound foreign keys for CustomQuestion in AssessmentQuestion and scoring rule AnswerOptions', () => {
    expect(hasUniqueIndex('CustomQuestion', ['assessmentId', 'id'])).toBe(true);
    const customQuestionRel = getField('AssessmentQuestion', 'customQuestion');
    expect(customQuestionRel.relationFromFields).toEqual(['assessmentId', 'customQuestionId']);
    expect(customQuestionRel.relationToFields).toEqual(['assessmentId', 'id']);

    expect(hasUniqueIndex('AnswerOption', ['questionId', 'id'])).toBe(true);

    const indivOption = getField('IndividualScoringRule', 'answerOption');
    expect(indivOption.relationFromFields).toEqual(['questionId', 'answerOptionId']);
    expect(indivOption.relationToFields).toEqual(['questionId', 'id']);

    const compatA = getField('CompatibilityScoringRule', 'optionA');
    expect(compatA.relationFromFields).toEqual(['questionId', 'optionAId']);
    expect(compatA.relationToFields).toEqual(['questionId', 'id']);

    const compatB = getField('CompatibilityScoringRule', 'optionB');
    expect(compatB.relationFromFields).toEqual(['questionId', 'optionBId']);
    expect(compatB.relationToFields).toEqual(['questionId', 'id']);
  });

  it('enforces participant, question, template, and payment uniqueness constraints', () => {
    expect(hasUniqueIndex('AssessmentParticipant', ['assessmentId', 'userId'])).toBe(true);
    expect(hasUniqueIndex('AssessmentParticipant', ['assessmentId', 'role'])).toBe(true);
    expect(hasUniqueIndex('AssessmentQuestion', ['assessmentId', 'standardQuestionId'])).toBe(true);
    expect(hasUniqueIndex('AssessmentQuestion', ['assessmentId', 'customQuestionId'])).toBe(true);
    expect(hasUniqueIndex('CustomQuestion', ['assessmentId', 'slotNumber'])).toBe(true);
    expect(hasUniqueIndex('TemplateCustomQuestion', ['templateId', 'slotNumber'])).toBe(true);
    expect(getField('Purchase', 'purchaseReference').isUnique).toBe(true);
  });

  it('includes SQL CHECK constraints and partial unique indexes in migration scripts', () => {
    const initSql = fs.readFileSync(
      path.resolve(__dirname, '../prisma/migrations/0001_init/migration.sql'),
      'utf8',
    );
    const constraintsSql = fs.readFileSync(
      path.resolve(__dirname, '../prisma/migrations/0002_integrity_constraints/migration.sql'),
      'utf8',
    );

    expect(initSql).toContain(
      'FOREIGN KEY ("assessmentId", "participantId") REFERENCES "AssessmentParticipant"("assessmentId", "id")',
    );
    expect(initSql).toContain(
      'FOREIGN KEY ("questionId", "optionAId") REFERENCES "AnswerOption"("questionId", "id")',
    );

    expect(constraintsSql).toContain('UserBlock_no_self_block_chk');
    expect(constraintsSql).toContain('AssessmentResult_distinct_participants_chk');
    expect(constraintsSql).toContain('AssessmentQuestion_source_consistency_chk');
    expect(constraintsSql).toContain('CustomQuestion_slotNumber_range_chk');
    expect(constraintsSql).toContain('TemplateCustomQuestion_slotNumber_range_chk');
    expect(constraintsSql).toContain('Package_non_negative_values_chk');
    expect(constraintsSql).toContain('IndividualScoringRule_points_non_negative_chk');
    expect(constraintsSql).toContain('CompatibilityScoringRule_points_non_negative_chk');
    expect(constraintsSql).toContain('CompatibilityScoringRule_unscoped_unique_idx');
    expect(constraintsSql).toContain('ProhibitedTerm_global_term_unique_idx');
    expect(constraintsSql).toContain('ProhibitedTerm_scoped_term_unique_idx');
    expect(constraintsSql).toContain('PaymentSubmission_method_normalized_tx_unique_idx');

    const remediationSql = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0010_audit_remediation_constraints/migration.sql',
      ),
      'utf8',
    );
    expect(remediationSql).toContain('PaymentSubmission_method_tx_active_unique_idx');
    expect(remediationSql).toContain('PaymentSubmission_method_norm_tx_active_unique_idx');
    expect(remediationSql).toContain('UserReport_target_or_category_chk');
  });

  it('enforces compound FKs and CHECK constraints for TelegramAuthCode and custom question scoring rules', () => {
    expect(hasUniqueIndex('CustomAnswerOption', ['customQuestionId', 'id'])).toBe(true);
    expect(
      hasUniqueIndex('CustomIndividualScoringRule', ['customQuestionId', 'customAnswerOptionId']),
    ).toBe(true);
    expect(
      hasUniqueIndex('CustomCompatibilityScoringRule', ['customQuestionId', 'optionAId', 'optionBId']),
    ).toBe(true);
    expect(getField('TelegramAuthCode', 'codeHash').isUnique).toBe(true);

    const customIndivOpt = getField('CustomIndividualScoringRule', 'customAnswerOption');
    expect(customIndivOpt.relationFromFields).toEqual([
      'customQuestionId',
      'customAnswerOptionId',
    ]);
    expect(customIndivOpt.relationToFields).toEqual(['customQuestionId', 'id']);

    const customCompatA = getField('CustomCompatibilityScoringRule', 'optionA');
    expect(customCompatA.relationFromFields).toEqual(['customQuestionId', 'optionAId']);
    expect(customCompatA.relationToFields).toEqual(['customQuestionId', 'id']);

    const migration7 = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0007_telegram_auth_and_custom_scoring/migration.sql',
      ),
      'utf8',
    );
    expect(migration7).toContain('TelegramAuthCode_expires_after_created_chk');
    expect(migration7).toContain('CustomIndividualScoringRule_points_non_negative_chk');
    expect(migration7).toContain('CustomCompatibilityScoringRule_points_non_negative_chk');

    const migration8 = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0008_allowances_packages_payments_notifications/migration.sql',
      ),
      'utf8',
    );
    expect(migration8).toContain('AllowanceBucket_remainingAmount_non_negative_chk');
    expect(migration8).toContain('DuplicatePaymentFlag_amountPaidEtb_non_negative_chk');
    expect(migration8).toContain('Notification_title_non_empty_chk');
    expect(getField('AllowanceBucket', 'remainingAmount').default).toBe(0);
    expect(getField('DuplicatePaymentFlag', 'normalizedTransactionId').type).toBe('String');
    expect(getField('Notification', 'idempotencyKey').isUnique).toBe(true);

    const migration9 = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0009_moderation_automation_finalization/migration.sql',
      ),
      'utf8',
    );
    expect(migration9).toContain('BANNED');
    expect(migration9).toContain('MODERATION_REPORT_UPDATED');
    expect(migration9).toContain('Notification_retryCount_non_negative_chk');
    expect(getField('Notification', 'retryCount').default).toBe(0);

    const migration11 = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0011_bot_session_state/migration.sql',
      ),
      'utf8',
    );
    expect(migration11).toContain('BotSessionState_telegramId_flowKind_key');
    expect(migration11).toContain('BotSessionState_expiresAt_idx');
    expect(hasUniqueIndex('BotSessionState', ['telegramId', 'flowKind'])).toBe(true);

    const migration12 = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0012_ai_generation_and_assessment_types/migration.sql',
      ),
      'utf8',
    );
    expect(migration12).toContain('GETTING_TO_KNOW_EACH_OTHER');
    expect(migration12).toContain('AI_GENERATION_CONFIG');
    expect(migration12).toContain('AiGenerationBatch_target_type_createdAt_idx');
    expect(enumsByName.get('AssessmentType')?.values.map((v) => v.name)).toEqual([
      'PARTNERS',
      'GIRLFRIEND_BOYFRIEND',
      'GETTING_TO_KNOW_EACH_OTHER',
    ]);
    expect(getField('UserProfile', 'userId').isUnique).toBe(true);
    expect(getField('AiGeneratedQuestion', 'approvedQuestionId').isUnique).toBe(true);
    expect(getField('Assessment', 'assessmentType').default).toBe('PARTNERS');
    expect(getField('AssessmentResult', 'participantAIndividualScore').isRequired).toBe(false);
    expect(getField('AssessmentResult', 'pairwiseCompatibilityScore').isRequired).toBe(false);

    const migration13 = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0013_question_categories_and_personalized_ai/migration.sql',
      ),
      'utf8',
    );
    expect(migration13).toContain('AssessmentGenerationMode');
    expect(migration13).toContain('PersonalizedQuestion');
    expect(migration13).toContain('PersonalizedAnswerOption_pqId_displayOrder_key');

    const migration14 = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0014_personalized_ai_constraints/migration.sql',
      ),
      'utf8',
    );
    expect(migration14).toContain('PERSONALIZED_AI');
    expect(migration14).toContain('AssessmentQuestion_source_consistency_chk');
    expect(enumsByName.get('AssessmentGenerationMode')?.values.map((v) => v.name)).toEqual([
      'PREGENERATED',
      'PERSONALIZED_AI',
    ]);
    expect(getField('Assessment', 'generationMode').default).toBe('PREGENERATED');
    expect(hasUniqueIndex('PersonalizedQuestion', ['assessmentId', 'id'])).toBe(true);

    const migration15 = fs.readFileSync(
      path.resolve(
        __dirname,
        '../prisma/migrations/0015_translation_activation_and_answer_types/migration.sql',
      ),
      'utf8',
    );
    expect(migration15).toContain('QuestionAnswerType');
    expect(migration15).toContain('AssessmentAnswerSelection');
    expect(migration15).toContain('QuestionTranslation_questionId_isActive_idx');
    expect(enumsByName.get('QuestionAnswerType')?.values.map((v) => v.name)).toEqual([
      'YES_NO',
      'MULTIPLE_CHOICE',
      'MULTIPLE_SELECT',
      'CUSTOM',
    ]);
    expect(getField('Question', 'answerType').default).toBe('YES_NO');
    expect(getField('QuestionTranslation', 'isActive').default).toBe(true);
    expect(getField('AnswerOptionTranslation', 'isActive').default).toBe(true);
    expect(getField('AssessmentQuestion', 'answerType').default).toBe('YES_NO');
  });
});
