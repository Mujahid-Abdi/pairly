'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';
import { useAdminAuth } from '@/lib/auth-context';

type LanguageKey = 'ENGLISH' | 'AFAN_OROMO' | 'AMHARIC';

interface AiModelHealthDto {
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  lastFailureCategory: string | null;
  cooldownUntil: string | null;
  avgLatencyMs: number | null;
  lastVerifiedAt: string | null;
  lastVerifiedOk: boolean | null;
}

interface AiModelStatusDto {
  id: string;
  name: string;
  contextLength: number | null;
  supportsResponseFormat: boolean;
  isCurated: boolean;
  isFree: boolean;
  isRouter: boolean;
  priorityOrder: number;
  enabled: boolean;
  inCooldown: boolean;
  health: AiModelHealthDto;
}

interface AiGenerationStatsDto {
  totalAttempts: number;
  totalSuccesses: number;
  totalFailures: number;
  fallbackSwitches: number;
  lastSuccessfulModel: string | null;
  lastRunAt: string | null;
  recentFailureCategories: Record<string, number>;
}

interface AiConfigDto {
  enabled: boolean;
  model: string;
  preferredModels?: string[];
  disabledModels?: string[];
  autoFallback?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
  systemInstructions: string;
  restrictions: string;
  defaultOptionsCount: number;
  hasApiKey: boolean;
  apiKeyPreview: string | null;
  usingEnvFallback: boolean;
  updatedAt: string | null;
  lastCatalogueRefreshAt?: string | null;
  models?: AiModelStatusDto[];
  stats?: AiGenerationStatsDto;
}

interface AiOptionItem {
  optionKey: string;
  displayOrder: number;
  translations: Record<LanguageKey, { label: string }>;
}

interface QuestionCategoryDto {
  id: string;
  code: string;
  nameEn: string;
  isActive: boolean;
}

interface PersonalizedQuestionDto {
  id: string;
  assessmentId: string;
  categoryId: string | null;
  categoryCode: string | null;
  assessmentType: 'PARTNERS' | 'GIRLFRIEND_BOYFRIEND' | 'GETTING_TO_KNOW_EACH_OTHER';
  religionCombinationCode: string | null;
  moderationStatus: string;
  translationsJson: Record<LanguageKey, { text: string; helpText?: string | null }>;
  options: Array<{
    id: string;
    optionKey: string;
    displayOrder: number;
    translationsJson: Record<LanguageKey, { label: string }>;
  }>;
  rationale: string | null;
  promotedQuestionId: string | null;
  promotedAt: string | null;
  createdAt: string;
}

interface AiGeneratedQuestionDto {
  id: string;
  batchId: string;
  assessmentId: string | null;
  categoryId?: string | null;
  target: 'STANDARD_BANK' | 'ASSESSMENT_TAILORED';
  assessmentType: 'PARTNERS' | 'GIRLFRIEND_BOYFRIEND' | 'GETTING_TO_KNOW_EACH_OTHER';
  reviewStatus: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  translationsJson: Record<LanguageKey, { text: string; helpText?: string | null }>;
  optionsJson: AiOptionItem[];
  rationale: string | null;
  hasProhibitedTermMatch: boolean;
  prohibitedTermMatches: unknown;
  reviewNotes: string | null;
  approvedQuestionId: string | null;
  createdAt: string;
}

export default function AiGenerationPage() {
  const { admin } = useAdminAuth();
  const isSuperAdmin = admin?.role === 'SUPER_ADMIN';
  const canManageScoring =
    isSuperAdmin || Boolean(admin?.permissions?.includes('scoring:manage'));

  const [config, setConfig] = useState<AiConfigDto | null>(null);
  const [questions, setQuestions] = useState<AiGeneratedQuestionDto[]>([]);
  const [categories, setCategories] = useState<QuestionCategoryDto[]>([]);
  const [personalizedQuestions, setPersonalizedQuestions] = useState<
    PersonalizedQuestionDto[]
  >([]);
  const [statusFilter, setStatusFilter] = useState<string>('PENDING_REVIEW');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Admin OpenRouter configuration form
  const [enabled, setEnabled] = useState(false);
  const [model, setModel] = useState('particle-ai/particle-1:free');
  const [preferredModels, setPreferredModels] = useState<string[]>([]);
  const [disabledModels, setDisabledModels] = useState<string[]>([]);
  const [autoFallback, setAutoFallback] = useState(true);
  const [timeoutMs, setTimeoutMs] = useState('35000');
  const [maxRetries, setMaxRetries] = useState('4');
  const [models, setModels] = useState<AiModelStatusDto[]>([]);
  const [stats, setStats] = useState<AiGenerationStatsDto | null>(null);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [testingModelId, setTestingModelId] = useState<string | null>(null);
  const [modelTestResult, setModelTestResult] = useState<{
    model: string;
    ok: boolean;
    durationMs: number;
    failureCategory?: string;
    errorMessage?: string;
    sampleQuestionEn?: string;
  } | null>(null);
  const [systemInstructions, setSystemInstructions] = useState('');
  const [restrictions, setRestrictions] = useState('');
  const [defaultOptionsCount, setDefaultOptionsCount] = useState('4');
  const [openRouterApiKey, setOpenRouterApiKey] = useState('');

  // Batch generation form
  const [genTarget, setGenTarget] = useState<'STANDARD_BANK' | 'ASSESSMENT_TAILORED'>(
    'STANDARD_BANK',
  );
  const [genCategoryId, setGenCategoryId] = useState('');
  const [genAssessmentType, setGenAssessmentType] = useState<
    'PARTNERS' | 'GIRLFRIEND_BOYFRIEND' | 'GETTING_TO_KNOW_EACH_OTHER'
  >('PARTNERS');
  const [genReligionCode, setGenReligionCode] = useState<string>('');
  const [genAssessmentId, setGenAssessmentId] = useState('');
  const [genCount, setGenCount] = useState('3');
  const [genTopic, setGenTopic] = useState('');
  const [generating, setGenerating] = useState(false);

  // Edit-before-approval modal/panel state
  const [editing, setEditing] = useState<AiGeneratedQuestionDto | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editOm, setEditOm] = useState('');
  const [editAm, setEditAm] = useState('');
  const [editOptionsText, setEditOptionsText] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  // Explicit promotion state for assessment-scoped PersonalizedQuestions
  const [promoting, setPromoting] = useState<PersonalizedQuestionDto | null>(null);
  const [promoEn, setPromoEn] = useState('');
  const [promoOm, setPromoOm] = useState('');
  const [promoAm, setPromoAm] = useState('');
  const [promoOptionsText, setPromoOptionsText] = useState('');
  const [promoCategoryId, setPromoCategoryId] = useState('');
  const [promoType, setPromoType] = useState<string>('');
  const [promoReligions, setPromoReligions] = useState<string[]>([
    'MUSLIM_MUSLIM',
    'CHRISTIAN_CHRISTIAN',
    'MUSLIM_CHRISTIAN',
  ]);
  const [promoNoPersonalData, setPromoNoPersonalData] = useState(false);
  const [promoAssignScoring, setPromoAssignScoring] = useState(false);
  const [promoNotes, setPromoNotes] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = statusFilter ? `?reviewStatus=${statusFilter}` : '';
      const [cfgRes, qRes, catRes, pqRes] = await Promise.all([
        apiRequest<{ config: AiConfigDto }>('/api/v1/ai/config'),
        apiRequest<{ questions: AiGeneratedQuestionDto[] }>(
          `/api/v1/ai/questions${query}`,
        ),
        apiRequest<{ categories: QuestionCategoryDto[] }>(
          '/api/v1/questions/categories',
        ).catch(() => ({ categories: [] as QuestionCategoryDto[] })),
        apiRequest<{ questions: PersonalizedQuestionDto[] }>(
          '/api/v1/ai/personalized-questions',
        ).catch(() => ({ questions: [] as PersonalizedQuestionDto[] })),
      ]);
      setConfig(cfgRes.config);
      setEnabled(cfgRes.config.enabled);
      setModel(cfgRes.config.model);
      setPreferredModels(
        Array.isArray(cfgRes.config.preferredModels)
          ? cfgRes.config.preferredModels
          : [cfgRes.config.model],
      );
      setDisabledModels(
        Array.isArray(cfgRes.config.disabledModels)
          ? cfgRes.config.disabledModels
          : [],
      );
      setAutoFallback(cfgRes.config.autoFallback ?? true);
      setTimeoutMs(String(cfgRes.config.timeoutMs ?? 25000));
      setMaxRetries(String(cfgRes.config.maxRetries ?? 4));
      setModels(Array.isArray(cfgRes.config.models) ? cfgRes.config.models : []);
      setStats(cfgRes.config.stats ?? null);
      setSystemInstructions(cfgRes.config.systemInstructions);
      setRestrictions(cfgRes.config.restrictions);
      setDefaultOptionsCount(String(cfgRes.config.defaultOptionsCount));
      setQuestions(Array.isArray(qRes?.questions) ? qRes.questions : []);
      setCategories(Array.isArray(catRes?.categories) ? catRes.categories : []);
      setPersonalizedQuestions(
        Array.isArray(pqRes?.questions) ? pqRes.questions : [],
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load AI console');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      const nextPreferred =
        preferredModels.length > 0 ? preferredModels : [model.trim()];
      const res = await apiRequest<{ config: AiConfigDto }>('/api/v1/ai/config', {
        method: 'PUT',
        body: {
          enabled,
          model: model.trim(),
          preferredModels: nextPreferred,
          disabledModels,
          autoFallback,
          timeoutMs: Number(timeoutMs) || 25000,
          maxRetries: Number(maxRetries) || 4,
          systemInstructions: systemInstructions.trim(),
          restrictions: restrictions.trim(),
          defaultOptionsCount: Number(defaultOptionsCount) || 4,
          ...(openRouterApiKey.trim()
            ? { openRouterApiKey: openRouterApiKey.trim() }
            : {}),
        },
      });
      setConfig(res.config);
      setOpenRouterApiKey('');
      setFeedback('OpenRouter AI configuration updated securely.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save AI configuration');
    }
  };

  const handleRefreshCatalogue = async () => {
    setFeedback(null);
    setError(null);
    setRefreshingModels(true);
    try {
      const res = await apiRequest<{
        discoveredCount: number;
        models: AiModelStatusDto[];
      }>('/api/v1/ai/models/refresh', {
        method: 'POST',
      });
      setModels(Array.isArray(res.models) ? res.models : []);
      setFeedback(
        `Refreshed OpenRouter catalogue (${res.discoveredCount} eligible free text-generation models discovered).`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Model catalogue refresh failed');
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleTestModel = async (targetModelId: string) => {
    setFeedback(null);
    setError(null);
    setTestingModelId(targetModelId);
    setModelTestResult(null);
    try {
      const res = await apiRequest<{
        result: {
          model: string;
          ok: boolean;
          durationMs: number;
          failureCategory?: string;
          errorMessage?: string;
          sampleQuestionEn?: string;
        };
      }>('/api/v1/ai/models/test', {
        method: 'POST',
        body: { model: targetModelId },
      });
      setModelTestResult(res.result);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Model test failed');
    } finally {
      setTestingModelId(null);
    }
  };

  const handleSaveModelPreferences = async (
    nextPreferred: string[],
    nextDisabled: string[],
  ) => {
    if (!isSuperAdmin) return;
    setFeedback(null);
    setError(null);
    try {
      const nextPrimary = nextPreferred.find((m) => !nextDisabled.includes(m)) ?? nextPreferred[0] ?? model;
      const res = await apiRequest<{ config: AiConfigDto }>('/api/v1/ai/config', {
        method: 'PUT',
        body: {
          model: nextPrimary,
          preferredModels: nextPreferred,
          disabledModels: nextDisabled,
        },
      });
      setConfig(res.config);
      setModel(res.config.model);
      setPreferredModels(res.config.preferredModels ?? nextPreferred);
      setDisabledModels(res.config.disabledModels ?? nextDisabled);
      setModels(Array.isArray(res.config.models) ? res.config.models : []);
      setFeedback('Preferred OpenRouter model order and availability updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update model preferences');
    }
  };

  const movePreferredModel = (modelId: string, direction: -1 | 1) => {
    const base =
      preferredModels.length > 0
        ? [...preferredModels]
        : models.map((m) => m.id);
    if (!base.includes(modelId)) {
      base.push(modelId);
    }
    const idx = base.indexOf(modelId);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= base.length) return;
    const temp = base[swapIdx]!;
    base[swapIdx] = base[idx]!;
    base[idx] = temp;
    void handleSaveModelPreferences(base, disabledModels);
  };

  const toggleModelEnabled = (modelId: string) => {
    const isCurrentlyDisabled = disabledModels.includes(modelId);
    const nextDisabled = isCurrentlyDisabled
      ? disabledModels.filter((m) => m !== modelId)
      : [...disabledModels, modelId];
    const base =
      preferredModels.length > 0
        ? [...preferredModels]
        : models.map((m) => m.id);
    if (!base.includes(modelId)) {
      base.push(modelId);
    }
    void handleSaveModelPreferences(base, nextDisabled);
  };

  const handleClearApiKey = async () => {
    setFeedback(null);
    setError(null);
    try {
      const res = await apiRequest<{ config: AiConfigDto }>('/api/v1/ai/config', {
        method: 'PUT',
        body: { clearApiKey: true },
      });
      setConfig(res.config);
      setFeedback('Stored OpenRouter API key cleared.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear API key');
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    setGenerating(true);
    try {
      const res = await apiRequest<{
        batch: { id: string; questions: AiGeneratedQuestionDto[] };
      }>('/api/v1/ai/generate', {
        method: 'POST',
        body: {
          target: genTarget,
          assessmentType: genAssessmentType,
          ...(genCategoryId ? { categoryId: genCategoryId } : {}),
          ...(genReligionCode ? { religionCombinationCode: genReligionCode } : {}),
          ...(genTarget === 'ASSESSMENT_TAILORED' && genAssessmentId.trim()
            ? { assessmentId: genAssessmentId.trim() }
            : {}),
          count: Number(genCount) || 3,
          ...(genTopic.trim() ? { focusTopic: genTopic.trim() } : {}),
        },
      });
      setFeedback(
        `Generated ${res.batch.questions.length} trilingual question(s) into PENDING_REVIEW queue.`,
      );
      setStatusFilter('PENDING_REVIEW');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const openEditor = (q: AiGeneratedQuestionDto) => {
    setEditing(q);
    setEditEn(q.translationsJson.ENGLISH?.text ?? '');
    setEditOm(q.translationsJson.AFAN_OROMO?.text ?? '');
    setEditAm(q.translationsJson.AMHARIC?.text ?? '');
    setEditOptionsText(
      [...q.optionsJson]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map(
          (o) =>
            `${o.translations.ENGLISH?.label ?? ''}|${o.translations.AFAN_OROMO?.label ?? ''}|${o.translations.AMHARIC?.label ?? ''}`,
        )
        .join('\n'),
    );
    setEditNotes(q.reviewNotes ?? '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFeedback(null);
    setError(null);
    try {
      const parsedOptions = editOptionsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, idx) => {
          const [en, om, am] = line.split('|').map((s) => s.trim());
          return {
            optionKey: `OPT_${idx + 1}`,
            displayOrder: idx + 1,
            translations: {
              ENGLISH: { label: en || `Option ${idx + 1}` },
              AFAN_OROMO: { label: om || en || `Filannoo ${idx + 1}` },
              AMHARIC: { label: am || en || `ምርጫ ${idx + 1}` },
            },
          };
        });

      await apiRequest(`/api/v1/ai/questions/${editing.id}`, {
        method: 'PATCH',
        body: {
          translationsJson: {
            ENGLISH: { text: editEn.trim() },
            AFAN_OROMO: { text: editOm.trim() },
            AMHARIC: { text: editAm.trim() },
          },
          optionsJson: parsedOptions,
          reviewNotes: editNotes.trim() || undefined,
        },
      });
      setEditing(null);
      setFeedback('AI generated question & translations updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update AI question');
    }
  };

  const handleApprove = async (q: AiGeneratedQuestionDto) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/ai/questions/${q.id}/approve`, {
        method: 'POST',
        body: {
          applicableAssessmentType: q.assessmentType,
        },
      });
      setFeedback(
        'AI question approved & added (scoring weights remain admin-controlled in Scoring tab).',
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    }
  };

  const handleReject = async (q: AiGeneratedQuestionDto) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/ai/questions/${q.id}/reject`, {
        method: 'POST',
        body: {
          reviewNotes:
            rejectNotes[q.id]?.trim() || 'Rejected during administrator review',
        },
      });
      setFeedback('AI question marked REJECTED.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed');
    }
  };

  const openPromotionPanel = (pq: PersonalizedQuestionDto) => {
    setPromoting(pq);
    setPromoEn(pq.translationsJson.ENGLISH?.text ?? '');
    setPromoOm(pq.translationsJson.AFAN_OROMO?.text ?? '');
    setPromoAm(pq.translationsJson.AMHARIC?.text ?? '');
    setPromoOptionsText(
      [...pq.options]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map(
          (o) =>
            `${o.translationsJson.ENGLISH?.label ?? ''}|${o.translationsJson.AFAN_OROMO?.label ?? ''}|${o.translationsJson.AMHARIC?.label ?? ''}`,
        )
        .join('\n'),
    );
    setPromoCategoryId(pq.categoryId ?? categories[0]?.id ?? '');
    setPromoType(pq.assessmentType);
    setPromoReligions(
      pq.religionCombinationCode
        ? [pq.religionCombinationCode]
        : ['MUSLIM_MUSLIM', 'CHRISTIAN_CHRISTIAN', 'MUSLIM_CHRISTIAN'],
    );
    setPromoNoPersonalData(false);
    setPromoAssignScoring(canManageScoring);
    setPromoNotes('');
  };

  const handlePromotePersonalized = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoting) return;
    setFeedback(null);
    setError(null);
    try {
      const parsedOptions = promoOptionsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, idx) => {
          const [en, om, am] = line.split('|').map((s) => s.trim());
          return {
            optionKey: `OPT_${idx + 1}`,
            displayOrder: idx + 1,
            translations: {
              ENGLISH: { label: en || `Option ${idx + 1}` },
              AFAN_OROMO: { label: om || en || `Filannoo ${idx + 1}` },
              AMHARIC: { label: am || en || `ምርጫ ${idx + 1}` },
            },
          };
        });

      const res = await apiRequest<{ promotedQuestionId: string }>(
        `/api/v1/ai/personalized-questions/${promoting.id}/promote`,
        {
          method: 'POST',
          body: {
            confirmNoPersonalData: promoNoPersonalData,
            categoryId: promoCategoryId,
            religionCombinationCodes: promoReligions,
            applicableAssessmentType: promoType || null,
            translationsJson: {
              ENGLISH: { text: promoEn.trim() },
              AFAN_OROMO: { text: promoOm.trim() },
              AMHARIC: { text: promoAm.trim() },
            },
            optionsJson: parsedOptions,
            assignAdminCustomScoringRules: promoAssignScoring,
            reviewNotes: promoNotes.trim() || undefined,
          },
        },
      );
      setPromoting(null);
      setFeedback(
        `Promoted sanitized question into a separate reusable shared-bank Question (${res.promotedQuestionId.slice(0, 8)}). Original personalized question and assessment snapshots remain untouched.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promotion failed');
    }
  };

  return (
    <DashboardShell
      title="AI Question Generation & Review"
      subtitle="Configure OpenRouter, generate EN/OM/AM questions, edit translations, and review before entering the bank"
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

        {/* OpenRouter Settings (SUPER_ADMIN writes; Question Admins inspect read-only summary) */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                OpenRouter Settings & Rules
              </h2>
              <p className="text-xs text-slate-500">
                API Key Status:{' '}
                <strong>
                  {config?.hasApiKey
                    ? `Configured (${config.apiKeyPreview ?? 'masked'}${config.usingEnvFallback ? ' via env' : ' encrypted'})`
                    : 'Not configured'}
                </strong>
              </p>
            </div>
            {isSuperAdmin && config?.hasApiKey && !config.usingEnvFallback && (
              <button
                type="button"
                onClick={() => void handleClearApiKey()}
                className="rounded border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700"
              >
                Clear Stored API Key
              </button>
            )}
          </div>

          <form onSubmit={handleSaveConfig} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={enabled}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                Enable AI Generation
              </label>
              <div>
                <label className="block text-xs text-slate-600">
                  OpenRouter Model ID
                </label>
                <input
                  type="text"
                  value={model}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setModel(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600">
                  Default Options Count (2–6)
                </label>
                <input
                  type="number"
                  min={2}
                  max={6}
                  value={defaultOptionsCount}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setDefaultOptionsCount(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            {isSuperAdmin && (
              <div>
                <label className="block text-xs text-slate-600">
                  New OpenRouter API Key (write-only, encrypted at rest)
                </label>
                <input
                  type="password"
                  value={openRouterApiKey}
                  onChange={(e) => setOpenRouterApiKey(e.target.value)}
                  placeholder="sk-or-v1-... (leave blank to keep existing key)"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-600">
                Generation Instructions
              </label>
              <textarea
                rows={2}
                value={systemInstructions}
                disabled={!isSuperAdmin}
                onChange={(e) => setSystemInstructions(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600">
                Restrictions & Safety Rules
              </label>
              <textarea
                rows={2}
                value={restrictions}
                disabled={!isSuperAdmin}
                onChange={(e) => setRestrictions(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>

            {isSuperAdmin && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={autoFallback}
                    onChange={(e) => setAutoFallback(e.target.checked)}
                  />
                  Auto Fallback Across Free Models
                </label>
                <div>
                  <label className="block text-xs text-slate-600">
                    Request Timeout (ms)
                  </label>
                  <input
                    type="number"
                    min={3000}
                    max={90000}
                    step={1000}
                    value={timeoutMs}
                    onChange={(e) => setTimeoutMs(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600">
                    Max Fallback Retries (1–10)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxRetries}
                    onChange={(e) => setMaxRetries(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
            )}

            {isSuperAdmin && (
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Save AI Configuration
              </button>
            )}
          </form>
        </section>

        {/* Multi-Model Free Pool, Health, Fallback Order & Telemetry */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                OpenRouter Free Text Models & Health Telemetry
              </h2>
              <p className="text-xs text-slate-500">
                Automatic fallback switches through enabled models on rate limits,
                timeouts, provider errors, invalid JSON, or formal-tone rejections.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshCatalogue()}
              disabled={refreshingModels}
              className="rounded-lg border border-teal-700 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50"
            >
              {refreshingModels ? 'Refreshing...' : 'Refresh Free Model Catalogue'}
            </button>
          </div>

          {stats && (
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-5">
              <div>
                <div className="text-slate-500">Total Attempts</div>
                <div className="font-semibold">{stats.totalAttempts}</div>
              </div>
              <div>
                <div className="text-slate-500">Successes</div>
                <div className="font-semibold text-emerald-700">{stats.totalSuccesses}</div>
              </div>
              <div>
                <div className="text-slate-500">Failures</div>
                <div className="font-semibold text-rose-700">{stats.totalFailures}</div>
              </div>
              <div>
                <div className="text-slate-500">Auto-Fallbacks</div>
                <div className="font-semibold text-amber-700">{stats.fallbackSwitches}</div>
              </div>
              <div>
                <div className="text-slate-500">Last Working Model</div>
                <div className="truncate font-mono text-[11px]">
                  {stats.lastSuccessfulModel ?? '—'}
                </div>
              </div>
            </div>
          )}

          {modelTestResult && (
            <div
              className={`mt-3 rounded-lg border p-3 text-xs ${
                modelTestResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="font-semibold">
                Model Probe ({modelTestResult.model}):{' '}
                {modelTestResult.ok ? 'PASSED' : `FAILED (${modelTestResult.failureCategory ?? 'ERROR'})`} —{' '}
                {modelTestResult.durationMs}ms
              </div>
              {modelTestResult.sampleQuestionEn && (
                <div className="mt-1">
                  Sample EN: {modelTestResult.sampleQuestionEn}
                </div>
              )}
              {modelTestResult.errorMessage && (
                <div className="mt-1">{modelTestResult.errorMessage}</div>
              )}
            </div>
          )}

          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Stats (OK/Fail)</th>
                  <th className="py-2 pr-3">Last Failure</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {models.map((item, index) => (
                  <tr key={item.id}>
                    <td className="py-2 pr-3 font-medium text-slate-600">
                      {index + 1}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-mono font-medium text-slate-900">
                        {item.id}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.name}
                        {item.isFree ? ' • Free' : ''}
                        {item.isRouter ? ' • Dynamic Router' : ''}
                        {item.contextLength ? ` • ${Math.round(item.contextLength / 1000)}k ctx` : ''}
                      </div>
                    </td>
                    <td className="py-2 pr-3">
                      {!item.enabled ? (
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700">
                          Disabled
                        </span>
                      ) : item.inCooldown ? (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">
                          Cooldown
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800">
                          Ready
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-slate-700">
                      {item.health.successCount} / {item.health.failureCount}
                      {item.health.avgLatencyMs !== null
                        ? ` (${item.health.avgLatencyMs}ms)`
                        : ''}
                    </td>
                    <td className="max-w-[200px] truncate py-2 pr-3 text-slate-500">
                      {item.health.lastFailureCategory
                        ? `${item.health.lastFailureCategory}: ${item.health.lastError ?? ''}`
                        : '—'}
                    </td>
                    <td className="space-x-1 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleTestModel(item.id)}
                        disabled={testingModelId === item.id}
                        className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {testingModelId === item.id ? 'Testing...' : 'Test'}
                      </button>
                      {isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => movePreferredModel(item.id, -1)}
                            disabled={index === 0}
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            onClick={() => movePreferredModel(item.id, 1)}
                            disabled={index === models.length - 1}
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleModelEnabled(item.id)}
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                          >
                            {item.enabled ? 'Disable' : 'Enable'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {models.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-3 text-center text-slate-500">
                      No model telemetry loaded yet. Click Refresh Free Model Catalogue.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Generate Batch */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Generate Trilingual Question Batch (EN / OM / AM)
          </h2>
          <form onSubmit={handleGenerate} className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <select
                aria-label="Generation target"
                value={genTarget}
                onChange={(e) =>
                  setGenTarget(e.target.value as typeof genTarget)
                }
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="STANDARD_BANK">Standard Bank Candidate</option>
                <option value="ASSESSMENT_TAILORED">Assessment Tailored</option>
              </select>
              <select
                aria-label="Assessment type"
                value={genAssessmentType}
                onChange={(e) =>
                  setGenAssessmentType(e.target.value as typeof genAssessmentType)
                }
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="PARTNERS">Partners</option>
                <option value="GIRLFRIEND_BOYFRIEND">Girlfriend & Boyfriend</option>
                <option value="GETTING_TO_KNOW_EACH_OTHER">
                  Getting to Know Each Other
                </option>
              </select>
              <select
                aria-label="Religion pairing"
                value={genReligionCode}
                onChange={(e) => setGenReligionCode(e.target.value)}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="">All Religion Combinations</option>
                <option value="MUSLIM_MUSLIM">MUSLIM_MUSLIM</option>
                <option value="CHRISTIAN_CHRISTIAN">CHRISTIAN_CHRISTIAN</option>
                <option value="MUSLIM_CHRISTIAN">MUSLIM_CHRISTIAN</option>
              </select>
              <input
                type="number"
                min={1}
                max={10}
                value={genCount}
                onChange={(e) => setGenCount(e.target.value)}
                placeholder="Count (1–10)"
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                aria-label="Generation category"
                value={genCategoryId}
                onChange={(e) => setGenCategoryId(e.target.value)}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="">All / Optional Category</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.nameEn} ({cat.code})
                  </option>
                ))}
              </select>
              {genTarget === 'ASSESSMENT_TAILORED' && (
                <input
                  type="text"
                  required
                  value={genAssessmentId}
                  onChange={(e) => setGenAssessmentId(e.target.value)}
                  placeholder="Target Draft Assessment UUID"
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs"
                />
              )}
              <input
                type="text"
                value={genTopic}
                onChange={(e) => setGenTopic(e.target.value)}
                placeholder="Optional topic focus (e.g. communication, financial habits)"
                className="rounded border border-slate-300 px-3 py-1.5 text-xs sm:col-span-1"
              />
            </div>

            <button
              type="submit"
              disabled={generating}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {generating ? 'Generating via OpenRouter...' : 'Generate Candidates'}
            </button>
          </form>
        </section>

        {/* Edit Panel */}
        {editing && (
          <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Edit AI Question & Translations Before Approval
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-xs text-slate-600"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-3 space-y-2.5">
              <input
                type="text"
                required
                value={editEn}
                onChange={(e) => setEditEn(e.target.value)}
                placeholder="English text"
                className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                required
                value={editOm}
                onChange={(e) => setEditOm(e.target.value)}
                placeholder="Afan Oromo text"
                className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                required
                value={editAm}
                onChange={(e) => setEditAm(e.target.value)}
                placeholder="Amharic text"
                className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <textarea
                rows={4}
                value={editOptionsText}
                onChange={(e) => setEditOptionsText(e.target.value)}
                placeholder="Options (one per line: EN|OM|AM)"
                className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
              />
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Review notes (optional)"
                className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Save Edited Translations
              </button>
            </form>
          </section>
        )}

        {/* AI Review Queue */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              AI Question Review Queue ({questions.length})
            </h2>
            <select
              aria-label="Filter AI queue status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs"
            >
              <option value="PENDING_REVIEW">PENDING_REVIEW</option>
              <option value="APPROVED">APPROVED</option>
              <option value="REJECTED">REJECTED</option>
              <option value="">All Statuses</option>
            </select>
          </div>

          {loading ? (
            <p className="mt-3 text-sm text-slate-500">Loading AI review queue...</p>
          ) : questions.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No AI-generated questions match this filter.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {questions.map((q) => (
                <div
                  key={q.id}
                  className="rounded-lg border border-slate-200 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">
                        {q.reviewStatus}
                      </span>
                      <span className="rounded bg-teal-50 px-2 py-0.5 text-teal-800">
                        {q.assessmentType}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5">
                        {q.target}
                      </span>
                      {q.hasProhibitedTermMatch && (
                        <span className="rounded bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
                          Prohibited Term Match
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-slate-400">
                      {q.id.slice(0, 8)}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1">
                    <p>
                      <strong>EN:</strong> {q.translationsJson.ENGLISH?.text}
                    </p>
                    <p>
                      <strong>OM:</strong> {q.translationsJson.AFAN_OROMO?.text}
                    </p>
                    <p>
                      <strong>AM:</strong> {q.translationsJson.AMHARIC?.text}
                    </p>
                    <p className="text-slate-600">
                      <strong>Options ({q.optionsJson.length}):</strong>{' '}
                      {q.optionsJson
                        .map(
                          (o) =>
                            `${o.displayOrder}. ${o.translations.ENGLISH?.label ?? ''}`,
                        )
                        .join(' · ')}
                    </p>
                  </div>

                  {q.reviewStatus === 'PENDING_REVIEW' && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditor(q)}
                        className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700"
                      >
                        Edit Translations
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApprove(q)}
                        className="rounded bg-emerald-600 px-3 py-1 font-semibold text-white"
                      >
                        Approve
                      </button>
                      <input
                        type="text"
                        value={rejectNotes[q.id] ?? ''}
                        onChange={(e) =>
                          setRejectNotes((prev) => ({
                            ...prev,
                            [q.id]: e.target.value,
                          }))
                        }
                        placeholder="Rejection note..."
                        className="rounded border border-slate-300 px-2 py-1"
                      />
                      <button
                        type="button"
                        onClick={() => void handleReject(q)}
                        className="rounded bg-rose-600 px-3 py-1 font-semibold text-white"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Explicit Promotion of Sanitized Personalized AI Questions (Section 6) */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Personalized AI Questions (Explicit Promotion Queue) (
                {personalizedQuestions.length})
              </h2>
              <p className="text-xs text-slate-500">
                Personalized questions belong strictly to their original assessment and never enter the shared bank automatically. Promoting creates a sanitized, separate Question record.
              </p>
            </div>
          </div>

          {promoting && (
            <form
              onSubmit={handlePromotePersonalized}
              className="mt-4 space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">
                  Sanitize & Promote to Shared Question Bank ({promoting.id.slice(0, 8)})
                </h3>
                <button
                  type="button"
                  onClick={() => setPromoting(null)}
                  className="text-slate-600"
                >
                  Cancel
                </button>
              </div>
              <input
                type="text"
                required
                value={promoEn}
                onChange={(e) => setPromoEn(e.target.value)}
                placeholder="Sanitized English Question"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <input
                type="text"
                required
                value={promoOm}
                onChange={(e) => setPromoOm(e.target.value)}
                placeholder="Sanitized Afan Oromo Question"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <input
                type="text"
                required
                value={promoAm}
                onChange={(e) => setPromoAm(e.target.value)}
                placeholder="Sanitized Amharic Question"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <textarea
                rows={3}
                value={promoOptionsText}
                onChange={(e) => setPromoOptionsText(e.target.value)}
                placeholder="Options (one per line: EN|OM|AM)"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  aria-label="Target bank category"
                  required
                  value={promoCategoryId}
                  onChange={(e) => setPromoCategoryId(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  <option value="">Select Category</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.nameEn} ({cat.code})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Target assessment type"
                  value={promoType}
                  onChange={(e) => setPromoType(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  <option value="">All Assessment Types</option>
                  <option value="PARTNERS">PARTNERS</option>
                  <option value="GIRLFRIEND_BOYFRIEND">GIRLFRIEND_BOYFRIEND</option>
                  <option value="GETTING_TO_KNOW_EACH_OTHER">
                    GETTING_TO_KNOW_EACH_OTHER
                  </option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-slate-700">Religions:</span>
                {['MUSLIM_MUSLIM', 'CHRISTIAN_CHRISTIAN', 'MUSLIM_CHRISTIAN'].map(
                  (code) => (
                    <label key={code} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={promoReligions.includes(code)}
                        onChange={(e) =>
                          setPromoReligions((prev) =>
                            e.target.checked
                              ? Array.from(new Set([...prev, code]))
                              : prev.filter((item) => item !== code),
                          )
                        }
                      />
                      {code}
                    </label>
                  ),
                )}
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={promoNoPersonalData}
                  onChange={(e) => setPromoNoPersonalData(e.target.checked)}
                />
                I confirm all private profile data and personal identifying details have been removed.
              </label>
              {canManageScoring && (
                <label className="flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={promoAssignScoring}
                    onChange={(e) => setPromoAssignScoring(e.target.checked)}
                  />
                  Assign default admin-controlled scoring rules on promotion
                </label>
              )}
              <input
                type="text"
                value={promoNotes}
                onChange={(e) => setPromoNotes(e.target.value)}
                placeholder="Promotion review notes (optional)"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <button
                type="submit"
                disabled={!promoNoPersonalData || !promoCategoryId}
                className="rounded bg-indigo-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                Confirm & Promote Separate Question
              </button>
            </form>
          )}

          {personalizedQuestions.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No assessment-specific personalized AI questions recorded yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {personalizedQuestions.map((pq) => (
                <div
                  key={pq.id}
                  className="rounded-lg border border-slate-200 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                        Assessment-Scoped (Isolated)
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5">
                        {pq.assessmentType}
                      </span>
                      {pq.categoryCode && (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-indigo-800">
                          {pq.categoryCode}
                        </span>
                      )}
                      {pq.promotedQuestionId && (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                          Promoted -&gt; {pq.promotedQuestionId.slice(0, 8)}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-slate-400">
                      Asmt: {pq.assessmentId.slice(0, 8)}
                    </span>
                  </div>
                  <p className="mt-2">
                    <strong>EN:</strong> {pq.translationsJson.ENGLISH?.text}
                  </p>
                  <p>
                    <strong>OM:</strong> {pq.translationsJson.AFAN_OROMO?.text}
                  </p>
                  <p>
                    <strong>AM:</strong> {pq.translationsJson.AMHARIC?.text}
                  </p>
                  {!pq.promotedQuestionId && (
                    <button
                      type="button"
                      onClick={() => openPromotionPanel(pq)}
                      className="mt-2 rounded bg-indigo-700 px-3 py-1 font-semibold text-white"
                    >
                      Sanitize & Promote to Shared Bank
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
