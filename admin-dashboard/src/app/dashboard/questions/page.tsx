'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';

interface QuestionCategoryDto {
  id: string;
  code: string;
  nameEn: string;
  nameOm: string;
  nameAm: string;
  description: string | null;
  isActive: boolean;
  displayOrder: number;
}

interface LanguageAvailabilityDto {
  language: 'ENGLISH' | 'AFAN_OROMO' | 'AMHARIC';
  isActive: boolean;
}

type QuestionAnswerTypeKey =
  | 'YES_NO'
  | 'MULTIPLE_CHOICE'
  | 'MULTIPLE_SELECT'
  | 'CUSTOM';

interface OptionDraftRow {
  localId: string;
  existingId?: string;
  optionKey: string;
  en: string;
  om: string;
  am: string;
  isActive: boolean;
}

interface QuestionRow {
  id: string;
  code: string | null;
  categoryId?: string | null;
  category?: {
    id: string;
    code: string;
    nameEn: string;
    nameOm: string;
    nameAm: string;
  } | null;
  answerType?: QuestionAnswerTypeKey;
  importanceWeight: string;
  status: string;
  isActive: boolean;
  generationSource?: string;
  applicableAssessmentType?: string | null;
  translations: Array<{
    language: string;
    text: string;
    helpText: string | null;
    isActive?: boolean;
  }>;
  answerOptions: Array<{
    id: string;
    optionKey: string;
    displayOrder: number;
    isActive?: boolean;
    translations: Array<{ language: string; label: string; isActive?: boolean }>;
  }>;
  applicabilities: Array<{
    religionCombinationCode: string;
    isApplicable: boolean;
  }>;
}

const DEFAULT_YES_NO_OPTIONS: OptionDraftRow[] = [
  {
    localId: 'yes-1',
    optionKey: 'YES',
    en: 'Yes',
    om: 'Eeyyee',
    am: 'አዎ',
    isActive: true,
  },
  {
    localId: 'no-2',
    optionKey: 'NO',
    en: 'No',
    om: 'Lakki',
    am: 'አይ',
    isActive: true,
  },
];

function formatLangLabel(lang: string): string {
  if (lang === 'AFAN_OROMO') return 'Afaan Oromo';
  if (lang === 'AMHARIC') return 'Amharic';
  return 'English';
}

interface ReligionCombo {
  id: string;
  code: string;
  religionA: string;
  religionB: string;
  questionProportion: string;
  isActive: boolean;
}

export default function QuestionsPage() {
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [categories, setCategories] = useState<QuestionCategoryDto[]>([]);
  const [languageAvailability, setLanguageAvailability] = useState<
    LanguageAvailabilityDto[]
  >([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [combos, setCombos] = useState<ReligionCombo[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDeleteQuestion, setPendingDeleteQuestion] =
    useState<QuestionRow | null>(null);

  // Create category state
  const [catCode, setCatCode] = useState('');
  const [catEn, setCatEn] = useState('');
  const [catOm, setCatOm] = useState('');
  const [catAm, setCatAm] = useState('');

  // Create question state (ENGLISH, AFAN_OROMO, AMHARIC)
  const [code, setCode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [answerType, setAnswerType] = useState<QuestionAnswerTypeKey>('YES_NO');
  const [applicableType, setApplicableType] = useState('');
  const [importanceWeight, setImportanceWeight] = useState('1');
  const [textEn, setTextEn] = useState('');
  const [textOm, setTextOm] = useState('');
  const [textAm, setTextAm] = useState('');
  const [optionRows, setOptionRows] = useState<OptionDraftRow[]>(DEFAULT_YES_NO_OPTIONS);

  // Edit question state
  const [editingQuestion, setEditingQuestion] = useState<QuestionRow | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editAnswerType, setEditAnswerType] =
    useState<QuestionAnswerTypeKey>('YES_NO');
  const [editApplicableType, setEditApplicableType] = useState('');
  const [editWeight, setEditWeight] = useState('1');
  const [editStatus, setEditStatus] = useState('APPROVED');
  const [editTextEn, setEditTextEn] = useState('');
  const [editTextOm, setEditTextOm] = useState('');
  const [editTextAm, setEditTextAm] = useState('');
  const [editOptionRows, setEditOptionRows] = useState<OptionDraftRow[]>([]);
  const [editApplicability, setEditApplicability] = useState<Record<string, boolean>>({});
  const [newOptEn, setNewOptEn] = useState('');
  const [newOptOm, setNewOptOm] = useState('');
  const [newOptAm, setNewOptAm] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qQuery = categoryFilter ? `?categoryId=${categoryFilter}` : '';
      const [qRes, cRes, catRes, langRes] = await Promise.all([
        apiRequest<{ questions: QuestionRow[] }>(`/api/v1/questions${qQuery}`),
        apiRequest<{ combinations: ReligionCombo[] }>(
          '/api/v1/questions/religion-combinations',
        ),
        apiRequest<{ categories: QuestionCategoryDto[] }>(
          '/api/v1/questions/categories?includeInactive=true',
        ).catch(() => ({ categories: [] as QuestionCategoryDto[] })),
        apiRequest<{ languages: LanguageAvailabilityDto[] }>(
          '/api/v1/questions/languages',
        ).catch(() => ({ languages: [] as LanguageAvailabilityDto[] })),
      ]);
      setQuestions(Array.isArray(qRes?.questions) ? qRes.questions : []);
      setCombos(Array.isArray(cRes?.combinations) ? cRes.combinations : []);
      setCategories(Array.isArray(catRes?.categories) ? catRes.categories : []);
      setLanguageAvailability(
        Array.isArray(langRes?.languages) ? langRes.languages : [],
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load questions');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/questions/categories', {
        method: 'POST',
        body: {
          code: catCode.trim(),
          nameEn: catEn.trim(),
          nameOm: catOm.trim(),
          nameAm: catAm.trim(),
        },
      });
      setCatCode('');
      setCatEn('');
      setCatOm('');
      setCatAm('');
      setFeedback('Question category created.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Category creation failed');
    }
  };

  const handleToggleCategory = async (cat: QuestionCategoryDto) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/questions/categories/${cat.id}`, {
        method: 'PATCH',
        body: { isActive: !cat.isActive },
      });
      setFeedback(`Category ${cat.code} ${!cat.isActive ? 'activated' : 'deactivated'}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update category');
    }
  };

  const handleToggleGlobalLanguage = async (lang: LanguageAvailabilityDto) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/questions/languages/${lang.language}`, {
        method: 'PATCH',
        body: { isActive: !lang.isActive },
      });
      setFeedback(
        `${formatLangLabel(lang.language)} ${!lang.isActive ? 'activated' : 'deactivated'} globally.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle language');
    }
  };

  const handleToggleTranslation = async (
    q: QuestionRow,
    language: string,
    currentlyActive: boolean,
  ) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(
        `/api/v1/questions/${q.id}/translations/${language}/activation`,
        {
          method: 'PATCH',
          body: { isActive: !currentlyActive },
        },
      );
      setFeedback(
        `${formatLangLabel(language)} translation ${!currentlyActive ? 'activated' : 'deactivated'} (content preserved).`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to toggle translation activation',
      );
    }
  };

  const handleAnswerTypeChange = (nextType: QuestionAnswerTypeKey) => {
    setAnswerType(nextType);
    if (nextType === 'YES_NO') {
      setOptionRows(DEFAULT_YES_NO_OPTIONS);
    }
  };

  const handleAddOptionRow = () => {
    setOptionRows((prev) => [
      ...prev,
      {
        localId: `opt-${Date.now()}-${prev.length + 1}`,
        optionKey: `OPT_${prev.length + 1}`,
        en: '',
        om: '',
        am: '',
        isActive: true,
      },
    ]);
  };

  const handleRemoveOptionRow = (localId: string) => {
    setOptionRows((prev) => {
      if (prev.length <= 2) return prev;
      return prev.filter((row) => row.localId !== localId);
    });
  };

  const handleUpdateOptionRow = (
    localId: string,
    field: 'en' | 'om' | 'am' | 'optionKey',
    value: string,
  ) => {
    setOptionRows((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, [field]: value } : row)),
    );
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      if (optionRows.length < 2) {
        setError('At least 2 answer options are required.');
        return;
      }
      if (answerType === 'YES_NO' && optionRows.length !== 2) {
        setError('Yes / No questions require exactly 2 answer options.');
        return;
      }
      for (let i = 0; i < optionRows.length; i += 1) {
        const r = optionRows[i]!;
        if (!r.en.trim() || !r.om.trim() || !r.am.trim()) {
          setError(
            `Option #${i + 1} must include English, Afaan Oromo, and Amharic labels.`,
          );
          return;
        }
      }

      const parsedOptions = optionRows.map((row, idx) => ({
        optionKey: row.optionKey.trim() || `OPT_${idx + 1}`,
        displayOrder: idx + 1,
        translations: [
          { language: 'ENGLISH', label: row.en.trim() },
          { language: 'AFAN_OROMO', label: row.om.trim() },
          { language: 'AMHARIC', label: row.am.trim() },
        ],
      }));

      await apiRequest('/api/v1/questions', {
        method: 'POST',
        body: {
          code: code.trim() || undefined,
          answerType,
          ...(categoryId ? { categoryId } : {}),
          ...(applicableType ? { applicableAssessmentType: applicableType } : {}),
          importanceWeight: Number(importanceWeight) || 1,
          status: 'APPROVED',
          isActive: true,
          translations: [
            { language: 'ENGLISH', text: textEn.trim() },
            { language: 'AFAN_OROMO', text: textOm.trim() },
            { language: 'AMHARIC', text: textAm.trim() },
          ],
          options: parsedOptions,
          applicabilities: combos.map((c) => ({
            religionCombinationCode: c.code,
            isApplicable: true,
          })),
        },
      });

      setCode('');
      setTextEn('');
      setTextOm('');
      setTextAm('');
      setAnswerType('YES_NO');
      setOptionRows(DEFAULT_YES_NO_OPTIONS);
      setFeedback('Standard question created with trilingual translations & options.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Question creation failed');
    }
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!pendingDeleteQuestion) return;
    setFeedback(null);
    setError(null);
    try {
      const res = await apiRequest<{
        action: 'DELETED' | 'ARCHIVED';
        questionId: string;
        referenceCount: number;
      }>(`/api/v1/questions/${pendingDeleteQuestion.id}`, {
        method: 'DELETE',
      });
      setPendingDeleteQuestion(null);
      if (editingQuestion?.id === res.questionId) {
        setEditingQuestion(null);
      }
      setFeedback(
        res.action === 'DELETED'
          ? 'Unused question permanently deleted.'
          : `Question safely archived (removed from bank while preserving ${res.referenceCount} historical assessment reference(s)).`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete question');
    }
  };

  const handleToggleActive = async (q: QuestionRow) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/questions/${q.id}/activation`, {
        method: 'PATCH',
        body: { isActive: !q.isActive },
      });
      setFeedback(`Question ${q.code ?? q.id} ${!q.isActive ? 'activated' : 'deactivated'}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle question');
    }
  };

  const handleUpdateProportion = async (combo: ReligionCombo, prop: string) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/questions/religion-combinations/${combo.code}`, {
        method: 'PATCH',
        body: { questionProportion: Number(prop), isActive: combo.isActive },
      });
      setFeedback(`Updated proportion for ${combo.code}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update proportion');
    }
  };

  const openQuestionEditor = (q: QuestionRow) => {
    setEditingQuestion(q);
    setEditCode(q.code ?? '');
    setEditCategoryId(q.categoryId ?? '');
    setEditAnswerType(q.answerType ?? 'YES_NO');
    setEditApplicableType(q.applicableAssessmentType ?? '');
    setEditWeight(String(q.importanceWeight));
    setEditStatus(q.status);
    setEditTextEn(q.translations.find((t) => t.language === 'ENGLISH')?.text ?? '');
    setEditTextOm(q.translations.find((t) => t.language === 'AFAN_OROMO')?.text ?? '');
    setEditTextAm(q.translations.find((t) => t.language === 'AMHARIC')?.text ?? '');
    setEditOptionRows(
      [...q.answerOptions]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((opt) => ({
          localId: opt.id,
          existingId: opt.id,
          optionKey: opt.optionKey,
          en: opt.translations.find((t) => t.language === 'ENGLISH')?.label ?? '',
          om: opt.translations.find((t) => t.language === 'AFAN_OROMO')?.label ?? '',
          am: opt.translations.find((t) => t.language === 'AMHARIC')?.label ?? '',
          isActive: opt.isActive ?? true,
        })),
    );
    const appMap: Record<string, boolean> = {};
    for (const c of combos) {
      const found = q.applicabilities.find((a) => a.religionCombinationCode === c.code);
      appMap[c.code] = found?.isApplicable ?? false;
    }
    setEditApplicability(appMap);
  };

  const handleRemoveExistingOption = async (optionId: string) => {
    if (!editingQuestion) return;
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(
        `/api/v1/questions/${editingQuestion.id}/options/${optionId}`,
        { method: 'DELETE' },
      );
      setEditOptionRows((prev) => prev.filter((r) => r.existingId !== optionId));
      setFeedback('Answer option deleted.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove option');
    }
  };

  const handleSaveQuestionEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion) return;
    setFeedback(null);
    setError(null);
    try {
      for (const row of editOptionRows) {
        if (row.existingId && row.en.trim() && row.om.trim() && row.am.trim()) {
          await apiRequest(
            `/api/v1/questions/${editingQuestion.id}/options/${row.existingId}`,
            {
              method: 'PATCH',
              body: {
                optionKey: row.optionKey.trim() || undefined,
                translations: [
                  { language: 'ENGLISH', label: row.en.trim() },
                  { language: 'AFAN_OROMO', label: row.om.trim() },
                  { language: 'AMHARIC', label: row.am.trim() },
                ],
              },
            },
          );
        }
      }

      await apiRequest(`/api/v1/questions/${editingQuestion.id}`, {
        method: 'PATCH',
        body: {
          code: editCode.trim() || undefined,
          categoryId: editCategoryId || null,
          answerType: editAnswerType,
          applicableAssessmentType: editApplicableType || null,
          importanceWeight: Number(editWeight) || 1,
          status: editStatus,
        },
      });

      const translationPairs: Array<{ lang: string; text: string }> = [
        { lang: 'ENGLISH', text: editTextEn.trim() },
        { lang: 'AFAN_OROMO', text: editTextOm.trim() },
        { lang: 'AMHARIC', text: editTextAm.trim() },
      ];
      for (const pair of translationPairs) {
        if (!pair.text) continue;
        const exists = editingQuestion.translations.some(
          (t) => t.language === pair.lang,
        );
        if (exists) {
          await apiRequest(
            `/api/v1/questions/${editingQuestion.id}/translations/${pair.lang}`,
            { method: 'PATCH', body: { text: pair.text } },
          );
        } else {
          await apiRequest(
            `/api/v1/questions/${editingQuestion.id}/translations`,
            { method: 'POST', body: { language: pair.lang, text: pair.text } },
          );
        }
      }

      for (const c of combos) {
        const nextApplicable = Boolean(editApplicability[c.code]);
        const exists = editingQuestion.applicabilities.some(
          (a) => a.religionCombinationCode === c.code,
        );
        if (exists) {
          await apiRequest(
            `/api/v1/questions/${editingQuestion.id}/applicability/${c.code}`,
            { method: 'PATCH', body: { isApplicable: nextApplicable } },
          );
        } else {
          await apiRequest(
            `/api/v1/questions/${editingQuestion.id}/applicability`,
            {
              method: 'POST',
              body: {
                religionCombinationCode: c.code,
                isApplicable: nextApplicable,
              },
            },
          );
        }
      }

      if (newOptEn.trim()) {
        const nextOrder =
          editingQuestion.answerOptions.reduce(
            (m, o) => Math.max(m, o.displayOrder),
            0,
          ) + 1;
        await apiRequest(`/api/v1/questions/${editingQuestion.id}/options`, {
          method: 'POST',
          body: {
            optionKey: `OPT_${nextOrder}`,
            displayOrder: nextOrder,
            translations: [
              { language: 'ENGLISH', label: newOptEn.trim() },
              {
                language: 'AFAN_OROMO',
                label: newOptOm.trim() || newOptEn.trim(),
              },
              {
                language: 'AMHARIC',
                label: newOptAm.trim() || newOptEn.trim(),
              },
            ],
          },
        });
        setNewOptEn('');
        setNewOptOm('');
        setNewOptAm('');
      }

      setEditingQuestion(null);
      setFeedback('Question metadata, translations & applicability updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update question');
    }
  };

  return (
    <DashboardShell
      title="Question Bank & Translations"
      subtitle="Manage standard questions, EN/OM/AM translations, options, applicability, and religion combination proportions"
      requiredPermission="questions:manage"
    >
      <div className="space-y-6">
        {feedback && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {/* Religion Combinations Proportions */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Religion Combination Proportions
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {combos.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-slate-200 p-3 text-sm"
              >
                <p className="font-semibold text-slate-900">{c.code}</p>
                <p className="text-xs text-slate-500">
                  {c.religionA} + {c.religionB}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="1"
                    defaultValue={c.questionProportion}
                    onBlur={(e) => void handleUpdateProportion(c, e.target.value)}
                    className="w-24 rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                  <span className="text-xs text-slate-500">% specific</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Global Language Activation Controls */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Independent Translation Language Activation Controls
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Activate or deactivate English, Amharic, or Afaan Oromo independently across the platform. Deactivated languages preserve existing translation content and completed assessment snapshots.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {languageAvailability.map((lang) => (
              <div
                key={lang.language}
                className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-800">
                  {formatLangLabel(lang.language)}
                </span>
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    lang.isActive
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {lang.isActive ? 'ACTIVE' : 'INACTIVE'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleToggleGlobalLanguage(lang)}
                  className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                >
                  {lang.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Delete Confirmation Dialog */}
        {pendingDeleteQuestion && (
          <section
            role="dialog"
            aria-label="Confirm question deletion"
            className="rounded-xl border border-rose-300 bg-rose-50 p-5 shadow-sm"
          >
            <h2 className="text-sm font-bold text-rose-900">
              Confirm Delete Question ({pendingDeleteQuestion.code ?? pendingDeleteQuestion.id.slice(0, 8)})
            </h2>
            <p className="mt-1 text-xs text-rose-800">
              If this question has never been used in an assessment, it will be permanently deleted. If referenced by existing assessments, it will be safely archived and removed from new selection while preserving all historical snapshots and reports.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => void handleConfirmDeleteQuestion()}
                className="rounded bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setPendingDeleteQuestion(null)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
            </div>
          </section>
        )}

        {/* Question Categories */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Question Categories ({categories.length})
          </h2>
          <form onSubmit={handleCreateCategory} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5">
            <input
              type="text"
              required
              value={catCode}
              onChange={(e) => setCatCode(e.target.value)}
              placeholder="Code (e.g. FAITH)"
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              required
              value={catEn}
              onChange={(e) => setCatEn(e.target.value)}
              placeholder="English Name"
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              required
              value={catOm}
              onChange={(e) => setCatOm(e.target.value)}
              placeholder="Afan Oromo Name"
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              required
              value={catAm}
              onChange={(e) => setCatAm(e.target.value)}
              placeholder="Amharic Name"
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Add Category
            </button>
          </form>
          {categories.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold text-slate-800">
                    {cat.nameEn} ({cat.code})
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleToggleCategory(cat)}
                    className="rounded border border-slate-300 px-2 py-0.5 text-[11px] text-slate-600"
                  >
                    {cat.isActive ? 'Active' : 'Inactive'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Create Question Form */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Create Trilingual Question
          </h2>
          <form onSubmit={handleCreateQuestion} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Question Code (e.g. FAMILY_VALUES_1)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                aria-label="Answer type"
                value={answerType}
                onChange={(e) =>
                  handleAnswerTypeChange(e.target.value as QuestionAnswerTypeKey)
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="YES_NO">Yes / No</option>
                <option value="MULTIPLE_CHOICE">Multiple Choice (Single)</option>
                <option value="MULTIPLE_SELECT">Multiple Select (Multi)</option>
                <option value="CUSTOM">Custom Options</option>
              </select>
              <select
                aria-label="Question category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Uncategorized</option>
                {categories
                  .filter((c) => c.isActive)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn} ({c.code})
                    </option>
                  ))}
              </select>
              <select
                aria-label="Applicable assessment type"
                value={applicableType}
                onChange={(e) => setApplicableType(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">All Assessment Types</option>
                <option value="PARTNERS">Partners</option>
                <option value="GIRLFRIEND_BOYFRIEND">Girlfriend & Boyfriend</option>
                <option value="GETTING_TO_KNOW_EACH_OTHER">
                  Getting to Know Each Other
                </option>
              </select>
              <input
                type="number"
                step="0.1"
                value={importanceWeight}
                onChange={(e) => setImportanceWeight(e.target.value)}
                placeholder="Importance Weight (e.g. 1.0)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <input
              type="text"
              required
              value={textEn}
              onChange={(e) => setTextEn(e.target.value)}
              placeholder="English Question Text"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={textOm}
              onChange={(e) => setTextOm(e.target.value)}
              placeholder="Afan Oromo Question Text"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={textAm}
              onChange={(e) => setTextAm(e.target.value)}
              placeholder="Amharic Question Text (አማርኛ)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Answer Options ({answerType}) — EN / OM / AM
                </label>
                {answerType !== 'YES_NO' && (
                  <button
                    type="button"
                    onClick={handleAddOptionRow}
                    className="rounded border border-teal-600 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50"
                  >
                    + Add Option
                  </button>
                )}
              </div>
              {optionRows.map((row, idx) => (
                <div
                  key={row.localId}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-5"
                >
                  <input
                    type="text"
                    value={row.optionKey}
                    onChange={(e) =>
                      handleUpdateOptionRow(row.localId, 'optionKey', e.target.value)
                    }
                    placeholder={`Key ${idx + 1}`}
                    className="rounded border border-slate-300 px-2 py-1.5 font-mono text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={row.en}
                    onChange={(e) =>
                      handleUpdateOptionRow(row.localId, 'en', e.target.value)
                    }
                    placeholder={`Option ${idx + 1} (English)`}
                    className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={row.om}
                    onChange={(e) =>
                      handleUpdateOptionRow(row.localId, 'om', e.target.value)
                    }
                    placeholder={`Option ${idx + 1} (Afaan Oromo)`}
                    className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={row.am}
                    onChange={(e) =>
                      handleUpdateOptionRow(row.localId, 'am', e.target.value)
                    }
                    placeholder={`Option ${idx + 1} (Amharic)`}
                    className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  {answerType !== 'YES_NO' && optionRows.length > 2 ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveOptionRow(row.localId)}
                      className="rounded border border-rose-300 px-2 py-1 text-xs text-rose-700 hover:bg-rose-50"
                    >
                      Remove
                    </button>
                  ) : (
                    <span className="self-center text-[11px] text-slate-400">
                      #{idx + 1}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Create Question
            </button>
          </form>
        </section>

        {/* Edit Existing Question Panel */}
        {editingQuestion && (
          <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Edit Question ({editingQuestion.code ?? editingQuestion.id.slice(0, 8)})
              </h2>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="text-xs text-slate-600"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSaveQuestionEdit} className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
                <input
                  type="text"
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  placeholder="Question code"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <select
                  aria-label="Edit answer type"
                  value={editAnswerType}
                  onChange={(e) =>
                    setEditAnswerType(e.target.value as QuestionAnswerTypeKey)
                  }
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="YES_NO">YES_NO</option>
                  <option value="MULTIPLE_CHOICE">MULTIPLE_CHOICE</option>
                  <option value="MULTIPLE_SELECT">MULTIPLE_SELECT</option>
                  <option value="CUSTOM">CUSTOM</option>
                </select>
                <select
                  aria-label="Edit category"
                  value={editCategoryId}
                  onChange={(e) => setEditCategoryId(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Edit applicable assessment type"
                  value={editApplicableType}
                  onChange={(e) => setEditApplicableType(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Types</option>
                  <option value="PARTNERS">PARTNERS</option>
                  <option value="GIRLFRIEND_BOYFRIEND">GIRLFRIEND_BOYFRIEND</option>
                  <option value="GETTING_TO_KNOW_EACH_OTHER">
                    GETTING_TO_KNOW_EACH_OTHER
                  </option>
                </select>
                <input
                  type="number"
                  step="0.1"
                  value={editWeight}
                  onChange={(e) => setEditWeight(e.target.value)}
                  placeholder="Weight"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <select
                  aria-label="Edit question status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="PENDING_REVIEW">PENDING_REVIEW</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="REJECTED">REJECTED</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </div>
              <input
                type="text"
                value={editTextEn}
                onChange={(e) => setEditTextEn(e.target.value)}
                placeholder="English text"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={editTextOm}
                onChange={(e) => setEditTextOm(e.target.value)}
                placeholder="Afan Oromo text"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={editTextAm}
                onChange={(e) => setEditTextAm(e.target.value)}
                placeholder="Amharic text"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />

              <div className="flex flex-wrap gap-3 text-xs">
                <span className="font-semibold text-slate-700">Applicable to:</span>
                {combos.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(editApplicability[c.code])}
                      onChange={(e) =>
                        setEditApplicability((prev) => ({
                          ...prev,
                          [c.code]: e.target.checked,
                        }))
                      }
                    />
                    {c.code}
                  </label>
                ))}
              </div>

              {editOptionRows.length > 0 && (
                <div className="space-y-2 rounded border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold text-slate-700">
                    Existing Answer Options
                  </p>
                  {editOptionRows.map((row) => (
                    <div
                      key={row.localId}
                      className="grid grid-cols-1 gap-2 sm:grid-cols-5"
                    >
                      <input
                        type="text"
                        value={row.optionKey}
                        onChange={(e) =>
                          setEditOptionRows((prev) =>
                            prev.map((r) =>
                              r.localId === row.localId
                                ? { ...r, optionKey: e.target.value }
                                : r,
                            ),
                          )
                        }
                        className="rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                      />
                      <input
                        type="text"
                        value={row.en}
                        onChange={(e) =>
                          setEditOptionRows((prev) =>
                            prev.map((r) =>
                              r.localId === row.localId
                                ? { ...r, en: e.target.value }
                                : r,
                            ),
                          )
                        }
                        placeholder="EN"
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={row.om}
                        onChange={(e) =>
                          setEditOptionRows((prev) =>
                            prev.map((r) =>
                              r.localId === row.localId
                                ? { ...r, om: e.target.value }
                                : r,
                            ),
                          )
                        }
                        placeholder="OM"
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={row.am}
                        onChange={(e) =>
                          setEditOptionRows((prev) =>
                            prev.map((r) =>
                              r.localId === row.localId
                                ? { ...r, am: e.target.value }
                                : r,
                            ),
                          )
                        }
                        placeholder="AM"
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      {editOptionRows.length > 2 && row.existingId && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveExistingOption(row.existingId!)}
                          className="rounded border border-rose-300 px-2 py-1 text-xs text-rose-700"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={newOptEn}
                  onChange={(e) => setNewOptEn(e.target.value)}
                  placeholder="Optional new option (EN)"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={newOptOm}
                  onChange={(e) => setNewOptOm(e.target.value)}
                  placeholder="Optional new option (OM)"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={newOptAm}
                  onChange={(e) => setNewOptAm(e.target.value)}
                  placeholder="Optional new option (AM)"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>

              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Save Question Changes
              </button>
            </form>
          </section>
        )}

        {/* Questions Catalog */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Standard Questions ({questions.length})
            </h2>
            <select
              aria-label="Filter questions by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameEn} ({c.code})
                </option>
              ))}
            </select>
          </div>
          {loading ? (
            <p className="mt-3 text-sm text-slate-500">Loading question bank...</p>
          ) : questions.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No questions created yet.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {questions.map((q) => {
                const en = q.translations.find((t) => t.language === 'ENGLISH')?.text;
                return (
                  <div
                    key={q.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          {q.code ?? q.id.slice(0, 8)}
                        </span>
                        {q.category && (
                          <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                            {q.category.nameEn}
                          </span>
                        )}
                        {q.applicableAssessmentType && (
                          <span className="rounded bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                            {q.applicableAssessmentType}
                          </span>
                        )}
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium">
                          {q.answerType ?? 'YES_NO'}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium">
                          {q.status}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                            q.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {q.isActive ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-slate-900">
                        {en ?? 'No English translation'}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Weight: {q.importanceWeight} · Options:{' '}
                        {q.answerOptions.length}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {q.translations.map((tr) => {
                          const trActive = tr.isActive ?? true;
                          return (
                            <button
                              key={tr.language}
                              type="button"
                              onClick={() =>
                                void handleToggleTranslation(q, tr.language, trActive)
                              }
                              className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                                trActive
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                  : 'border-amber-300 bg-amber-50 text-amber-800'
                              }`}
                            >
                              {formatLangLabel(tr.language)}:{' '}
                              {trActive ? 'Active' : 'Inactive'}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openQuestionEditor(q)}
                        className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(q)}
                        className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {q.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteQuestion(q)}
                        className="rounded border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
