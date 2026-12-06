'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';

type GameType =
  | 'QUICK_FIRE'
  | 'WOULD_YOU_RATHER'
  | 'WHO_IS_MORE_LIKELY'
  | 'DAILY_QUESTION'
  | 'DAILY_CHALLENGE';

type LanguageKey = 'ENGLISH' | 'AFAN_OROMO' | 'AMHARIC';
type ModerationStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'ARCHIVED';
type GameSource = 'ADMIN' | 'AI' | 'USER';
type GameTone = 'FUNNY_PLAYFUL' | 'THOUGHTFUL';
type GameDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

interface GameCategoryDto {
  id: string;
  code: string;
  nameEn: string;
  nameOm: string;
  nameAm: string;
  isActive: boolean;
}

interface GameQuestionTranslationDto {
  id: string;
  language: LanguageKey;
  text: string;
  promptHint: string | null;
  isActive: boolean;
}

interface GameQuestionChoiceDto {
  id: string;
  choiceKey: 'CHOICE_A' | 'CHOICE_B';
  displayOrder: number;
  isActive: boolean;
  translations: Array<{ id: string; language: LanguageKey; label: string }>;
}

interface GameModerationRecordDto {
  id: string;
  moderatorAdminId: string;
  moderatorName?: string | null;
  fromStatus: ModerationStatus;
  toStatus: ModerationStatus;
  reason: string | null;
  createdAt: string;
}

interface GameQuestionDto {
  id: string;
  gameType: GameType;
  categoryId: string;
  categoryCode: string | null;
  categoryNameEn: string | null;
  answerType: string;
  tone: GameTone;
  difficulty: GameDifficulty;
  tags: string[];
  source: GameSource;
  moderationStatus: ModerationStatus;
  isActive: boolean;
  hasProhibitedTermMatch: boolean;
  duplicateConflicts: Array<{
    existingQuestionId: string;
    similarity: number;
    existingText: string;
  }> | null;
  reviewNotes: string | null;
  translations: GameQuestionTranslationDto[];
  choices: GameQuestionChoiceDto[];
  languageCompleteness: 'COMPLETE_TRILINGUAL' | 'PARTIAL';
  availableLanguages: LanguageKey[];
  moderationRecords?: GameModerationRecordDto[];
  createdAt: string;
}

interface GameOverviewDto {
  totalQuestions: number;
  approvedQuestions: number;
  draftQuestions: number;
  pendingReviewQuestions: number;
  rejectedQuestions: number;
  archivedQuestions: number;
  activeApprovedQuestions: number;
  byGameType: Record<GameType, number>;
  byLanguage: Record<LanguageKey, number>;
  byTone: Record<GameTone, number>;
  funnyPlayfulPercent: number;
  thoughtfulPercent: number;
}

const GAME_TYPE_LABELS: Record<GameType, string> = {
  QUICK_FIRE: 'Quick Fire',
  WOULD_YOU_RATHER: 'Would You Rather?',
  WHO_IS_MORE_LIKELY: 'Who Is More Likely To...?',
  DAILY_QUESTION: 'Daily Question',
  DAILY_CHALLENGE: 'Daily Challenge',
};

type ActiveTab = 'OVERVIEW' | 'LIBRARY' | 'AI' | 'MODERATION';

function getTranslationText(q: GameQuestionDto, lang: LanguageKey): string {
  return q.translations.find((t) => t.language === lang)?.text ?? '';
}

function getChoiceLabel(
  q: GameQuestionDto,
  choiceKey: 'CHOICE_A' | 'CHOICE_B',
  lang: LanguageKey,
): string {
  const choice = q.choices.find((c) => c.choiceKey === choiceKey);
  return choice?.translations.find((t) => t.language === lang)?.label ?? '';
}

export default function GameContentPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('OVERVIEW');
  const [overview, setOverview] = useState<GameOverviewDto | null>(null);
  const [categories, setCategories] = useState<GameCategoryDto[]>([]);
  const [questions, setQuestions] = useState<GameQuestionDto[]>([]);
  const [selectedQuestion, setSelectedQuestion] = useState<GameQuestionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterGameType, setFilterGameType] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSource, setFilterSource] = useState('');
  const [filterCompleteness, setFilterCompleteness] = useState('');

  // Manual Creation State
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newGameType, setNewGameType] = useState<GameType>('QUICK_FIRE');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newTone, setNewTone] = useState<GameTone>('FUNNY_PLAYFUL');
  const [newDifficulty, setNewDifficulty] = useState<GameDifficulty>('EASY');
  const [newTags, setNewTags] = useState('');
  const [newTextEn, setNewTextEn] = useState('');
  const [newTextOm, setNewTextOm] = useState('');
  const [newTextAm, setNewTextAm] = useState('');
  const [choiceAEn, setChoiceAEn] = useState('');
  const [choiceAOm, setChoiceAOm] = useState('');
  const [choiceAAm, setChoiceAAm] = useState('');
  const [choiceBEn, setChoiceBEn] = useState('');
  const [choiceBOm, setChoiceBOm] = useState('');
  const [choiceBAm, setChoiceBAm] = useState('');
  const [submitForReviewOnCreate, setSubmitForReviewOnCreate] = useState(false);

  // Edit Question State
  const [editing, setEditing] = useState<GameQuestionDto | null>(null);
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editTone, setEditTone] = useState<GameTone>('FUNNY_PLAYFUL');
  const [editDifficulty, setEditDifficulty] = useState<GameDifficulty>('EASY');
  const [editTags, setEditTags] = useState('');
  const [editEn, setEditEn] = useState('');
  const [editOm, setEditOm] = useState('');
  const [editAm, setEditAm] = useState('');
  const [editChoiceAEn, setEditChoiceAEn] = useState('');
  const [editChoiceAOm, setEditChoiceAOm] = useState('');
  const [editChoiceAAm, setEditChoiceAAm] = useState('');
  const [editChoiceBEn, setEditChoiceBEn] = useState('');
  const [editChoiceBOm, setEditChoiceBOm] = useState('');
  const [editChoiceBAm, setEditChoiceBAm] = useState('');

  // AI Generation State
  const [aiGameType, setAiGameType] = useState<GameType>('QUICK_FIRE');
  const [aiCategoryId, setAiCategoryId] = useState('');
  const [aiLanguages, setAiLanguages] = useState<LanguageKey[]>([
    'ENGLISH',
    'AFAN_OROMO',
    'AMHARIC',
  ]);
  const [aiCount, setAiCount] = useState('4');
  const [aiFocusTopic, setAiFocusTopic] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiPreviewQuestions, setAiPreviewQuestions] = useState<GameQuestionDto[]>([]);
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([]);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterGameType) params.set('gameType', filterGameType);
      if (filterCategoryId) params.set('categoryId', filterCategoryId);
      if (filterStatus) params.set('moderationStatus', filterStatus);
      if (filterSource) params.set('source', filterSource);
      if (filterCompleteness) params.set('languageCompleteness', filterCompleteness);
      if (search.trim()) params.set('search', search.trim());

      const qs = params.toString() ? `?${params.toString()}` : '';
      const [ovRes, catRes, qRes] = await Promise.all([
        apiRequest<{ overview: GameOverviewDto }>('/api/v1/games/overview'),
        apiRequest<{ categories: GameCategoryDto[] }>('/api/v1/games/categories'),
        apiRequest<{ questions: GameQuestionDto[] }>(`/api/v1/games/questions${qs}`),
      ]);

      setOverview(ovRes.overview);
      const cats = Array.isArray(catRes?.categories) ? catRes.categories : [];
      setCategories(cats);
      if (!newCategoryId && cats[0]) setNewCategoryId(cats[0].id);
      if (!aiCategoryId && cats[0]) setAiCategoryId(cats[0].id);
      setQuestions(Array.isArray(qRes?.questions) ? qRes.questions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Game Content');
    } finally {
      setLoading(false);
    }
  }, [
    aiCategoryId,
    filterCategoryId,
    filterCompleteness,
    filterGameType,
    filterSource,
    filterStatus,
    newCategoryId,
    search,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const inspectQuestionDetails = async (id: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ question: GameQuestionDto }>(
        `/api/v1/games/questions/${id}`,
      );
      setSelectedQuestion(res.question);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load details');
    }
  };

  const handleCreateManualQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      const translations = [
        ...(newTextEn.trim() ? [{ language: 'ENGLISH', text: newTextEn.trim() }] : []),
        ...(newTextOm.trim() ? [{ language: 'AFAN_OROMO', text: newTextOm.trim() }] : []),
        ...(newTextAm.trim() ? [{ language: 'AMHARIC', text: newTextAm.trim() }] : []),
      ];

      const choices =
        newGameType === 'WOULD_YOU_RATHER'
          ? [
              {
                choiceKey: 'CHOICE_A',
                displayOrder: 1,
                translations: [
                  ...(choiceAEn.trim() ? [{ language: 'ENGLISH', label: choiceAEn.trim() }] : []),
                  ...(choiceAOm.trim() ? [{ language: 'AFAN_OROMO', label: choiceAOm.trim() }] : []),
                  ...(choiceAAm.trim() ? [{ language: 'AMHARIC', label: choiceAAm.trim() }] : []),
                ],
              },
              {
                choiceKey: 'CHOICE_B',
                displayOrder: 2,
                translations: [
                  ...(choiceBEn.trim() ? [{ language: 'ENGLISH', label: choiceBEn.trim() }] : []),
                  ...(choiceBOm.trim() ? [{ language: 'AFAN_OROMO', label: choiceBOm.trim() }] : []),
                  ...(choiceBAm.trim() ? [{ language: 'AMHARIC', label: choiceBAm.trim() }] : []),
                ],
              },
            ]
          : [];

      await apiRequest('/api/v1/games/questions', {
        method: 'POST',
        body: {
          gameType: newGameType,
          categoryId: newCategoryId,
          tone: newTone,
          difficulty: newDifficulty,
          tags: newTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          submitForReview: submitForReviewOnCreate,
          translations,
          choices,
        },
      });

      setFeedback('Game question saved.');
      setNewTextEn('');
      setNewTextOm('');
      setNewTextAm('');
      setChoiceAEn('');
      setChoiceAOm('');
      setChoiceAAm('');
      setChoiceBEn('');
      setChoiceBOm('');
      setChoiceBAm('');
      setShowCreateForm(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create question');
    }
  };

  const openEditor = (q: GameQuestionDto) => {
    setEditing(q);
    setEditCategoryId(q.categoryId);
    setEditTone(q.tone);
    setEditDifficulty(q.difficulty);
    setEditTags(q.tags.join(', '));
    setEditEn(getTranslationText(q, 'ENGLISH'));
    setEditOm(getTranslationText(q, 'AFAN_OROMO'));
    setEditAm(getTranslationText(q, 'AMHARIC'));
    setEditChoiceAEn(getChoiceLabel(q, 'CHOICE_A', 'ENGLISH'));
    setEditChoiceAOm(getChoiceLabel(q, 'CHOICE_A', 'AFAN_OROMO'));
    setEditChoiceAAm(getChoiceLabel(q, 'CHOICE_A', 'AMHARIC'));
    setEditChoiceBEn(getChoiceLabel(q, 'CHOICE_B', 'ENGLISH'));
    setEditChoiceBOm(getChoiceLabel(q, 'CHOICE_B', 'AFAN_OROMO'));
    setEditChoiceBAm(getChoiceLabel(q, 'CHOICE_B', 'AMHARIC'));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFeedback(null);
    setError(null);
    try {
      const translations = [
        ...(editEn.trim() ? [{ language: 'ENGLISH', text: editEn.trim() }] : []),
        ...(editOm.trim() ? [{ language: 'AFAN_OROMO', text: editOm.trim() }] : []),
        ...(editAm.trim() ? [{ language: 'AMHARIC', text: editAm.trim() }] : []),
      ];
      const choices =
        editing.gameType === 'WOULD_YOU_RATHER'
          ? [
              {
                choiceKey: 'CHOICE_A',
                displayOrder: 1,
                translations: [
                  ...(editChoiceAEn.trim() ? [{ language: 'ENGLISH', label: editChoiceAEn.trim() }] : []),
                  ...(editChoiceAOm.trim() ? [{ language: 'AFAN_OROMO', label: editChoiceAOm.trim() }] : []),
                  ...(editChoiceAAm.trim() ? [{ language: 'AMHARIC', label: editChoiceAAm.trim() }] : []),
                ],
              },
              {
                choiceKey: 'CHOICE_B',
                displayOrder: 2,
                translations: [
                  ...(editChoiceBEn.trim() ? [{ language: 'ENGLISH', label: editChoiceBEn.trim() }] : []),
                  ...(editChoiceBOm.trim() ? [{ language: 'AFAN_OROMO', label: editChoiceBOm.trim() }] : []),
                  ...(editChoiceBAm.trim() ? [{ language: 'AMHARIC', label: editChoiceBAm.trim() }] : []),
                ],
              },
            ]
          : undefined;

      await apiRequest(`/api/v1/games/questions/${editing.id}`, {
        method: 'PATCH',
        body: {
          categoryId: editCategoryId,
          tone: editTone,
          difficulty: editDifficulty,
          tags: editTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          translations,
          ...(choices ? { choices } : {}),
        },
      });
      setEditing(null);
      setFeedback('Game question updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleLifecycleAction = async (
    q: GameQuestionDto,
    action: 'approve' | 'reject' | 'archive' | 'submit-review' | 'toggle-active',
  ) => {
    setFeedback(null);
    setError(null);
    try {
      if (action === 'toggle-active') {
        await apiRequest(`/api/v1/games/questions/${q.id}/active`, {
          method: 'PATCH',
          body: { isActive: !q.isActive },
        });
        setFeedback(`Question ${q.isActive ? 'deactivated' : 'activated'}.`);
      } else if (action === 'reject') {
        await apiRequest(`/api/v1/games/questions/${q.id}/reject`, {
          method: 'POST',
          body: {
            reason:
              rejectReasons[q.id]?.trim() || 'Rejected during game content moderation',
          },
        });
        setFeedback('Game question rejected.');
      } else if (action === 'approve') {
        await apiRequest(`/api/v1/games/questions/${q.id}/approve`, {
          method: 'POST',
          body: {},
        });
        setFeedback('Game question approved and published to library.');
      } else if (action === 'archive') {
        await apiRequest(`/api/v1/games/questions/${q.id}/archive`, {
          method: 'POST',
          body: {},
        });
        setFeedback('Game question archived.');
      } else {
        await apiRequest(`/api/v1/games/questions/${q.id}/submit-review`, {
          method: 'POST',
          body: {},
        });
        setFeedback('Submitted for moderation review.');
      }
      await loadData();
      if (selectedQuestion?.id === q.id) {
        await inspectQuestionDetails(q.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation action failed');
    }
  };

  const handleGenerateAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    setAiGenerating(true);
    try {
      const res = await apiRequest<{
        batch: { model: string; generatedCount: number };
        questions: GameQuestionDto[];
        qualitySummary: { playfulCount: number; thoughtfulCount: number };
      }>('/api/v1/games/ai/generate', {
        method: 'POST',
        body: {
          gameType: aiGameType,
          categoryId: aiCategoryId,
          targetLanguages: aiLanguages,
          count: Number(aiCount) || 4,
          ...(aiFocusTopic.trim() ? { focusTopic: aiFocusTopic.trim() } : {}),
        },
      });
      setAiPreviewQuestions(Array.isArray(res.questions) ? res.questions : []);
      setSelectedBulkIds(
        (res.questions ?? [])
          .filter((q) => !q.hasProhibitedTermMatch && !(q.duplicateConflicts?.length))
          .map((q) => q.id),
      );
      setFeedback(
        `Generated ${res.batch.generatedCount} ${GAME_TYPE_LABELS[aiGameType]} question(s) via ${res.batch.model} (${res.qualitySummary.playfulCount} playful / ${res.qualitySummary.thoughtfulCount} thoughtful) into PENDING_REVIEW.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Game AI generation failed');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleBulkApprove = async () => {
    if (selectedBulkIds.length === 0) return;
    setFeedback(null);
    setError(null);
    try {
      const res = await apiRequest<{
        approvedIds: string[];
        failed: Array<{ id: string; error: string }>;
      }>('/api/v1/games/questions/bulk-approve', {
        method: 'POST',
        body: { questionIds: selectedBulkIds },
      });
      setFeedback(
        `Bulk approved ${res.approvedIds.length} question(s)${
          res.failed.length > 0 ? ` (${res.failed.length} skipped)` : ''
        }.`,
      );
      setSelectedBulkIds([]);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk approve failed');
    }
  };

  const toggleAiLang = (lang: LanguageKey) => {
    setAiLanguages((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((l) => l !== lang)
          : prev
        : [...prev, lang],
    );
  };

  const pendingQuestions = questions.filter(
    (q) => q.moderationStatus === 'PENDING_REVIEW',
  );

  return (
    <DashboardShell
      title="Game Content Management"
      subtitle="Manage Pairly entertainment-first games (Quick Fire, Would You Rather, Who Is More Likely, Daily Question & Challenges)"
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

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {(
            [
              ['OVERVIEW', 'Overview'],
              ['LIBRARY', 'Question Library'],
              ['AI', 'AI Generation'],
              ['MODERATION', `Moderation (${pendingQuestions.length})`],
            ] as Array<[ActiveTab, string]>
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                activeTab === tabKey
                  ? 'bg-teal-700 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* 1. OVERVIEW TAB */}
        {activeTab === 'OVERVIEW' && overview && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs text-slate-500">Total Questions</div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {overview.totalQuestions}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
                <div className="text-xs text-emerald-700">Approved</div>
                <div className="mt-1 text-2xl font-bold text-emerald-900">
                  {overview.approvedQuestions}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs text-slate-500">Draft</div>
                <div className="mt-1 text-2xl font-bold text-slate-800">
                  {overview.draftQuestions}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
                <div className="text-xs text-amber-800">Pending Review</div>
                <div className="mt-1 text-2xl font-bold text-amber-900">
                  {overview.pendingReviewQuestions}
                </div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 shadow-sm">
                <div className="text-xs text-rose-700">Rejected</div>
                <div className="mt-1 text-2xl font-bold text-rose-900">
                  {overview.rejectedQuestions}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
                <div className="text-xs text-slate-500">Archived</div>
                <div className="mt-1 text-2xl font-bold text-slate-700">
                  {overview.archivedQuestions}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">By Game Type</h3>
                <ul className="mt-3 space-y-1.5 text-xs">
                  {(Object.keys(overview.byGameType) as GameType[]).map((gt) => (
                    <li key={gt} className="flex justify-between text-slate-700">
                      <span>{GAME_TYPE_LABELS[gt]}</span>
                      <span className="font-semibold">{overview.byGameType[gt]}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">By Language</h3>
                <ul className="mt-3 space-y-1.5 text-xs">
                  <li className="flex justify-between text-slate-700">
                    <span>English</span>
                    <span className="font-semibold">{overview.byLanguage.ENGLISH}</span>
                  </li>
                  <li className="flex justify-between text-slate-700">
                    <span>Afan Oromo</span>
                    <span className="font-semibold">{overview.byLanguage.AFAN_OROMO}</span>
                  </li>
                  <li className="flex justify-between text-slate-700">
                    <span>Amharic</span>
                    <span className="font-semibold">{overview.byLanguage.AMHARIC}</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">
                  Entertainment Target Mix (75% / 25%)
                </h3>
                <div className="mt-3 space-y-1.5 text-xs text-slate-700">
                  <div className="flex justify-between">
                    <span>Funny & Playful ({overview.byTone.FUNNY_PLAYFUL})</span>
                    <span className="font-semibold text-teal-800">
                      {overview.funnyPlayfulPercent}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Thoughtful & Casual ({overview.byTone.THOUGHTFUL})</span>
                    <span className="font-semibold text-slate-700">
                      {overview.thoughtfulPercent}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. QUESTION LIBRARY TAB */}
        {activeTab === 'LIBRARY' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-6">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search questions or tags..."
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <select
                  aria-label="Filter game type"
                  value={filterGameType}
                  onChange={(e) => setFilterGameType(e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="">All Game Types</option>
                  {(Object.keys(GAME_TYPE_LABELS) as GameType[]).map((gt) => (
                    <option key={gt} value={gt}>
                      {GAME_TYPE_LABELS[gt]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter category"
                  value={filterCategoryId}
                  onChange={(e) => setFilterCategoryId(e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter moderation status"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="PENDING_REVIEW">PENDING_REVIEW</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="REJECTED">REJECTED</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
                <select
                  aria-label="Filter source"
                  value={filterSource}
                  onChange={(e) => setFilterSource(e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="">All Sources</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="AI">AI</option>
                  <option value="USER">USER</option>
                </select>
                <select
                  aria-label="Filter language completeness"
                  value={filterCompleteness}
                  onChange={(e) => setFilterCompleteness(e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="">All Languages</option>
                  <option value="COMPLETE_TRILINGUAL">Complete Trilingual</option>
                  <option value="PARTIAL">Partial Translations</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                {showCreateForm ? 'Close Form' : '+ Create Game Question'}
              </button>
            </div>

            {showCreateForm && (
              <form
                onSubmit={handleCreateManualQuestion}
                className="space-y-3 rounded-xl border border-teal-200 bg-white p-5 shadow-sm"
              >
                <h3 className="text-sm font-semibold text-slate-900">
                  Create Game Question Manually
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <select
                    aria-label="New game type"
                    value={newGameType}
                    onChange={(e) => setNewGameType(e.target.value as GameType)}
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    {(Object.keys(GAME_TYPE_LABELS) as GameType[]).map((gt) => (
                      <option key={gt} value={gt}>
                        {GAME_TYPE_LABELS[gt]}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="New category"
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameEn}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Tone"
                    value={newTone}
                    onChange={(e) => setNewTone(e.target.value as GameTone)}
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="FUNNY_PLAYFUL">Funny & Playful (75%)</option>
                    <option value="THOUGHTFUL">Thoughtful & Meaningful (25%)</option>
                  </select>
                  <select
                    aria-label="Difficulty"
                    value={newDifficulty}
                    onChange={(e) => setNewDifficulty(e.target.value as GameDifficulty)}
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="EASY">EASY</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HARD">HARD</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <textarea
                    rows={2}
                    placeholder="English question"
                    value={newTextEn}
                    onChange={(e) => setNewTextEn(e.target.value)}
                    className="rounded border border-slate-300 p-2 text-xs"
                  />
                  <textarea
                    rows={2}
                    placeholder="Afan Oromo question"
                    value={newTextOm}
                    onChange={(e) => setNewTextOm(e.target.value)}
                    className="rounded border border-slate-300 p-2 text-xs"
                  />
                  <textarea
                    rows={2}
                    placeholder="Amharic question (አማርኛ)"
                    value={newTextAm}
                    onChange={(e) => setNewTextAm(e.target.value)}
                    className="rounded border border-slate-300 p-2 text-xs"
                  />
                </div>

                {newGameType === 'WOULD_YOU_RATHER' && (
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="text-xs font-semibold text-slate-700">
                      Would You Rather — Two Choices (Choice A & Choice B)
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        placeholder="Choice A (English)"
                        value={choiceAEn}
                        onChange={(e) => setChoiceAEn(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      <input
                        placeholder="Choice A (Afan Oromo)"
                        value={choiceAOm}
                        onChange={(e) => setChoiceAOm(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      <input
                        placeholder="Choice A (Amharic)"
                        value={choiceAAm}
                        onChange={(e) => setChoiceAAm(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      <input
                        placeholder="Choice B (English)"
                        value={choiceBEn}
                        onChange={(e) => setChoiceBEn(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      <input
                        placeholder="Choice B (Afan Oromo)"
                        value={choiceBOm}
                        onChange={(e) => setChoiceBOm(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      <input
                        placeholder="Choice B (Amharic)"
                        value={choiceBAm}
                        onChange={(e) => setChoiceBAm(e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <input
                    type="text"
                    placeholder="Comma-separated tags (e.g. food, chaos, travel)"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    className="w-full max-w-sm rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={submitForReviewOnCreate}
                      onChange={(e) => setSubmitForReviewOnCreate(e.target.checked)}
                    />
                    Submit directly to Pending Review
                  </label>
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    Save Game Question
                  </button>
                </div>
              </form>
            )}

            {/* Edit Modal/Panel */}
            {editing && (
              <form
                onSubmit={handleSaveEdit}
                className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Edit Question ({GAME_TYPE_LABELS[editing.gameType]})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="text-xs text-slate-600 hover:underline"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameEn}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editTone}
                    onChange={(e) => setEditTone(e.target.value as GameTone)}
                    className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="FUNNY_PLAYFUL">Funny & Playful</option>
                    <option value="THOUGHTFUL">Thoughtful</option>
                  </select>
                  <select
                    value={editDifficulty}
                    onChange={(e) => setEditDifficulty(e.target.value as GameDifficulty)}
                    className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="EASY">EASY</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HARD">HARD</option>
                  </select>
                  <input
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="Tags"
                    className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <textarea
                    rows={2}
                    value={editEn}
                    onChange={(e) => setEditEn(e.target.value)}
                    placeholder="English"
                    className="rounded border border-slate-300 bg-white p-2 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={editOm}
                    onChange={(e) => setEditOm(e.target.value)}
                    placeholder="Afan Oromo"
                    className="rounded border border-slate-300 bg-white p-2 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={editAm}
                    onChange={(e) => setEditAm(e.target.value)}
                    placeholder="Amharic"
                    className="rounded border border-slate-300 bg-white p-2 text-xs"
                  />
                </div>
                {editing.gameType === 'WOULD_YOU_RATHER' && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      value={editChoiceAEn}
                      onChange={(e) => setEditChoiceAEn(e.target.value)}
                      placeholder="Choice A EN"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <input
                      value={editChoiceAOm}
                      onChange={(e) => setEditChoiceAOm(e.target.value)}
                      placeholder="Choice A OM"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <input
                      value={editChoiceAAm}
                      onChange={(e) => setEditChoiceAAm(e.target.value)}
                      placeholder="Choice A AM"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <input
                      value={editChoiceBEn}
                      onChange={(e) => setEditChoiceBEn(e.target.value)}
                      placeholder="Choice B EN"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <input
                      value={editChoiceBOm}
                      onChange={(e) => setEditChoiceBOm(e.target.value)}
                      placeholder="Choice B OM"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <input
                      value={editChoiceBAm}
                      onChange={(e) => setEditChoiceBAm(e.target.value)}
                      placeholder="Choice B AM"
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  className="rounded bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  Save Changes
                </button>
              </form>
            )}

            {/* Question Table */}
            <div className="space-y-2">
              {loading ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                  Loading game library...
                </div>
              ) : questions.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                  No game questions match the current filters.
                </div>
              ) : (
                questions.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">
                            {GAME_TYPE_LABELS[q.gameType]}
                          </span>
                          <span className="rounded bg-teal-50 px-2 py-0.5 text-teal-800">
                            {q.categoryNameEn ?? q.categoryCode}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                            {q.moderationStatus}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                            {q.source}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                            {q.languageCompleteness === 'COMPLETE_TRILINGUAL'
                              ? 'EN / OM / AM'
                              : q.availableLanguages.join(', ')}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 ${
                              q.isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {q.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-900">
                          {getTranslationText(q, 'ENGLISH') ||
                            getTranslationText(q, 'AFAN_OROMO') ||
                            getTranslationText(q, 'AMHARIC')}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => void inspectQuestionDetails(q.id)}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditor(q)}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLifecycleAction(q, 'toggle-active')}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                        >
                          {q.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        {q.moderationStatus === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleLifecycleAction(q, 'submit-review')
                            }
                            className="rounded bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white"
                          >
                            Submit Review
                          </button>
                        )}
                        {q.moderationStatus !== 'ARCHIVED' && (
                          <button
                            type="button"
                            onClick={() => void handleLifecycleAction(q, 'archive')}
                            className="rounded border border-rose-300 px-2 py-1 text-[11px] text-rose-700"
                          >
                            Archive
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 3. AI GENERATION TAB */}
        {activeTab === 'AI' && (
          <div className="space-y-4">
            <form
              onSubmit={handleGenerateAi}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Generate Entertainment-First Game Content (via Shared OpenRouter Pool)
              </h2>
              <p className="text-xs text-slate-500">
                Uses Pairly&apos;s configured OpenRouter models &amp; fallback switching (~75%
                funny/playful, ~25% thoughtful). Generated items always enter Pending Review
                and never modify assessment questions.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <select
                  aria-label="AI game type"
                  value={aiGameType}
                  onChange={(e) => setAiGameType(e.target.value as GameType)}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="QUICK_FIRE">Quick Fire</option>
                  <option value="WOULD_YOU_RATHER">Would You Rather?</option>
                  <option value="WHO_IS_MORE_LIKELY">Who Is More Likely To...?</option>
                  <option value="DAILY_QUESTION">Daily Question</option>
                  <option value="DAILY_CHALLENGE">Daily Challenge Item</option>
                </select>
                <select
                  aria-label="AI category"
                  value={aiCategoryId}
                  onChange={(e) => setAiCategoryId(e.target.value)}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={aiCount}
                  onChange={(e) => setAiCount(e.target.value)}
                  placeholder="Batch size (1–12)"
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={aiFocusTopic}
                  onChange={(e) => setAiFocusTopic(e.target.value)}
                  placeholder="Optional focus topic (e.g. food, road trips)"
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs text-slate-700">
                  <span className="font-medium">Language Coverage:</span>
                  {(['ENGLISH', 'AFAN_OROMO', 'AMHARIC'] as LanguageKey[]).map((lang) => (
                    <label key={lang} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={aiLanguages.includes(lang)}
                        onChange={() => toggleAiLang(lang)}
                      />
                      {lang}
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={aiGenerating}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {aiGenerating ? 'Generating Batch...' : 'Generate Game Questions'}
                </button>
              </div>
            </form>

            {aiPreviewQuestions.length > 0 && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Generated Preview ({aiPreviewQuestions.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleBulkApprove()}
                    disabled={selectedBulkIds.length === 0}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
                  >
                    Approve Selected ({selectedBulkIds.length})
                  </button>
                </div>

                {aiPreviewQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={selectedBulkIds.includes(q.id)}
                          onChange={(e) =>
                            setSelectedBulkIds((prev) =>
                              e.target.checked
                                ? [...prev, q.id]
                                : prev.filter((id) => id !== q.id),
                            )
                          }
                        />
                        <div className="space-y-1">
                          <div className="font-semibold text-slate-900">
                            {getTranslationText(q, 'ENGLISH') ||
                              getTranslationText(q, 'AFAN_OROMO') ||
                              getTranslationText(q, 'AMHARIC')}
                          </div>
                          {getTranslationText(q, 'AFAN_OROMO') && (
                            <div className="text-slate-600">
                              OM: {getTranslationText(q, 'AFAN_OROMO')}
                            </div>
                          )}
                          {getTranslationText(q, 'AMHARIC') && (
                            <div className="text-slate-600">
                              AM: {getTranslationText(q, 'AMHARIC')}
                            </div>
                          )}
                          {q.duplicateConflicts && q.duplicateConflicts.length > 0 && (
                            <div className="rounded bg-amber-100 px-2 py-0.5 text-amber-900">
                              Duplicate conflict ({Math.round((q.duplicateConflicts[0]?.similarity ?? 0) * 100)}% similar to existing question)
                            </div>
                          )}
                        </div>
                      </label>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => openEditor(q)}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLifecycleAction(q, 'approve')}
                          className="rounded bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLifecycleAction(q, 'reject')}
                          className="rounded bg-rose-700 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. MODERATION TAB */}
        {activeTab === 'MODERATION' && (
          <div className="space-y-3">
            {pendingQuestions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                No game questions pending moderation review.
              </div>
            ) : (
              pendingQuestions.map((q) => (
                <div
                  key={q.id}
                  className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                        PENDING_REVIEW
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                        {GAME_TYPE_LABELS[q.gameType]}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                        {q.categoryNameEn ?? q.categoryCode}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                        {q.source}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void inspectQuestionDetails(q.id)}
                      className="text-xs text-teal-700 hover:underline"
                    >
                      View Moderation History
                    </button>
                  </div>

                  <div className="space-y-1 text-xs">
                    {q.translations.map((t) => (
                      <div key={t.id}>
                        <strong className="text-slate-600">{t.language}:</strong> {t.text}
                      </div>
                    ))}
                  </div>

                  {q.hasProhibitedTermMatch && (
                    <div className="rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800">
                      Flagged by prohibited-term screening — edit before approving.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleLifecycleAction(q, 'approve')}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Approve
                    </button>
                    <input
                      type="text"
                      placeholder="Rejection reason..."
                      value={rejectReasons[q.id] ?? ''}
                      onChange={(e) =>
                        setRejectReasons((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                      className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleLifecycleAction(q, 'reject')}
                      className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Question Details & Moderation History Panel */}
        {selectedQuestion && (
          <section className="space-y-3 rounded-xl border border-slate-300 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Question Details &amp; Moderation History
              </h3>
              <button
                type="button"
                onClick={() => setSelectedQuestion(null)}
                className="text-xs text-slate-600 hover:underline"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              <div>
                <strong>ID:</strong> <span className="font-mono">{selectedQuestion.id}</span>
              </div>
              <div>
                <strong>Status:</strong> {selectedQuestion.moderationStatus} (
                {selectedQuestion.isActive ? 'Active' : 'Inactive'})
              </div>
              <div>
                <strong>Game Type:</strong> {GAME_TYPE_LABELS[selectedQuestion.gameType]} (
                {selectedQuestion.answerType})
              </div>
              <div>
                <strong>Tone / Difficulty:</strong> {selectedQuestion.tone} /{' '}
                {selectedQuestion.difficulty}
              </div>
            </div>
            {selectedQuestion.choices.length > 0 && (
              <div className="rounded bg-slate-50 p-3 text-xs">
                <div className="font-semibold text-slate-700">Choices:</div>
                {selectedQuestion.choices.map((c) => (
                  <div key={c.id} className="mt-1">
                    <strong>{c.choiceKey}:</strong>{' '}
                    {c.translations.map((t) => `${t.language}=${t.label}`).join(' | ')}
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-slate-700">Moderation History:</div>
              {selectedQuestion.moderationRecords &&
              selectedQuestion.moderationRecords.length > 0 ? (
                selectedQuestion.moderationRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex flex-wrap justify-between rounded border border-slate-100 bg-slate-50 px-3 py-1.5"
                  >
                    <span>
                      {rec.fromStatus} &rarr; <strong>{rec.toStatus}</strong>
                      {rec.reason ? ` — ${rec.reason}` : ''}
                    </span>
                    <span className="text-slate-500">
                      {rec.moderatorName ?? rec.moderatorAdminId.slice(0, 8)} •{' '}
                      {new Date(rec.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-slate-500">No moderation history entries yet.</div>
              )}
            </div>
          </section>
        )}
      </div>
    </DashboardShell>
  );
}
