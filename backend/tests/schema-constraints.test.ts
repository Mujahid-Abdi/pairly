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
    expect(hasUniqueIndex('PaymentSubmission', ['paymentMethodId', 'transactionId'])).toBe(true);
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
  });
});
